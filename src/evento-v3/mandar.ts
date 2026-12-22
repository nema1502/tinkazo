import { Account, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { bytesToHex } from "@noble/hashes/utils.js";
import { decompressG1 } from "../protocol/drand";
import { enviarYConfirmar, type RespuestaEnvio } from "../stellar/envio";
import { operacionV3, type Llamada } from "../stellar/v3/argumentos";
import { noSirveElRpc, pedirRpc, type RedV3 } from "../stellar/v3/contrato";
import { errorV3, type ErrorV3 } from "../stellar/v3/errores";
import type { EventoV3 as EventoLeido, Mirada } from "../stellar/v3/lecturas";
import { crearRpcRed } from "../stellar/rpc-red";
import type { Cuaderno } from "./cuaderno";
import { conPedido, loQueDiceLaRed, numeroDelEvento, seCerro, seEstaMandando, seGrabo, seLeyoLaApertura, sinPedido, tandaSellada, ultimaTanda, type EventoV3, type PedidoEnCurso, type Transaccion } from "./estado";
import { filaDeEnvios, type Fila, type Turno } from "./fila";
import type { Firmante } from "./firmantes";
import { HORA_LIMITE_S, PLAZO_DEL_EVENTO_S, planDeApertura, planDeEsteEvento, planDelCierre, type PlanDeLaTanda } from "./plan";
import { Vista, leerSobre, quienLoHizo, relojDelAparato, resolver, yaEsta, type Bloque, type PedidoFirmado, type Reloj, type Resolucion } from "./resolver";

/**
 * Mandar una tanda sin duplicarla y sin quedar trabada (docs/protocolo-v3.md §9.7).
 *
 * El camino de un pedido:
 *
 * 1. Se mira la red. Si el evento no está como lo tiene este aparato, no se manda nada.
 * 2. Se arma, se prueba y se firma, con la hora límite contada desde la hora del último bloque.
 * 3. Se guarda firmado. Recién entonces se manda: si la página se cierra, lo guardado dice qué averiguar.
 * 4. Se reenvía ese mismo hasta saber cómo terminó o hasta su hora límite.
 *
 * **Otro pedido se arma solo cuando el anterior ya no puede entrar**, con los mismos argumentos y la misma hora límite. Va siempre
 * con el número de secuencia que sigue, leído en un bloque donde la tanda no está, no más viejo que el del pedido anterior: aun si
 * aquel estuviera dando vueltas, de los dos entra uno solo.
 *
 * Si no se sabe cómo terminó, el pedido queda guardado y se sigue después con `seguirPedido`. Nunca se anuncia un sello que la red
 * no mostró.
 */

/** Cuánto vale una grabación: poco, porque la repite el sello siguiente o cualquier otra cuenta. */
const VIDA_DE_LA_GRABACION_S = 60;
/**
 * Lo más que un sello espera a una grabación que ya se mandó, conteste la red o no. Es lo que tarda un bloque: si salió bien entra en
 * ese, y si se mandara el sello sin esperarlo los dos llevarían el mismo número y habría que firmar otra vez.
 */
const ESPERA_DEL_CORTE_MS = 7_000;
/** Con menos que esto hasta la hora límite no se arma otro, no se pide la firma ni se manda lo que se acaba de firmar. */
const MINIMO_PARA_ENTRAR_S = 12;
/** Cuántas veces se manda un mismo pedido armado de nuevo. A quien aprueba a mano se le pide una sola: otra lleva su propio toque. */
const VECES = 6;
/** Cuánto se espera una firma. Una ventana que se cerró sin contestar no puede dejar la cuenta trabada. */
const ESPERA_DE_LA_FIRMA_MS = 120_000;
/** Si la firma tardó más que esto, se mira otra vez la hora de la red antes de mandar. */
const FIRMA_LENTA_MS = 3_000;
/** Cuánto se insiste antes de pedir que aprueben a mano: después, la ventana aparecería cuando ya nadie la espera. */
const ESPERA_ANTES_DE_APROBAR_MS = 20_000;
/** Cuántas veces seguidas tiene que decir lo mismo el contrato para creerle, cuando puede ser un nodo atrasado. */
const VECES_QUE_CONVENCE = 3;
/** Hasta cuándo se arma otro igual cuando venció uno que no tiene hora límite: el que ya salió vale lo suyo, y hay lugar para otro. */
const TOPE_SIN_HORA_MS = 2 * HORA_LIMITE_S * 1_000;
/** Lo que se ofrece por entrar al bloque, en stroops: un tope de 0,001 XLM. La red cobra lo que hace falta y no más. */
const COMISION = 10_000;
/** Lo más que se llega a ofrecer si la red pide más: 0,1 XLM. */
const COMISION_MAXIMA = COMISION * 100;
/**
 * Los eventos en que la red le pidió más a quien aprueba a mano. No se le abre otra ventana sola: se le dice, y en el toque siguiente ya
 * se ofrece lo más. Vale mientras la página esté abierta y hasta que algo entre.
 */
const pidioMas = new WeakSet<Cuaderno>();
/** Después de la hora límite, cuánto más se espera a que cierre el bloque que lo confirma. */
const COLA_MS = 20_000;

/**
 * `en-fila`: se pidió el turno, y puede haber que esperar a otra pestaña. `soltando`: se está terminando de guardar lo que salió antes, y
 * en unos segundos sigue. `sin-red`: la red no contesta y se sigue probando. Al volver se dice otra vez el paso en que se está.
 */
export type Paso = "en-fila" | "soltando" | "armando" | "firmando" | "mandando" | "confirmando" | "sin-red";

export interface Medios {
  readonly red: RedV3;
  readonly quien: Firmante;
  readonly fila?: Fila;
  readonly reloj?: Reloj;
  readonly alPaso?: (paso: Paso) => void;
}
export type MediosParaSeguir = Omit<Medios, "quien">;

/**
 * Por qué no entró. En todos se puede volver a sortear: no quedó nada dando vueltas.
 * - `vencida`: pasó la hora límite sin que la red lo tomara.
 * - `sin-red`: no se pudo hablar con la red, y no se llegó a mandar.
 * - `no-salio`: la página se cerró antes de que se firmara. No es que falte internet: hay que tocar de nuevo.
 * - `red-llena`: la red pide más comisión que la que se aprobó. La próxima ventana ofrece más, y conviene avisarlo antes del toque.
 * - `sin-firma`: la persona dijo que no, la billetera falló o no contestó a tiempo.
 * - `pide-aprobar`: es una grabación, la billetera pide aprobar y no la pidió la persona con un toque.
 * - `sin-guardar`: este navegador no dejó guardar el pedido, y sin eso no se manda.
 * - `sin-cuenta`, `sin-permiso`: la cuenta no existe en la red, o no es de este evento.
 * - `cambio`: el plan ya no es el de este evento.
 * - `otra-red`: el evento es de otra red o de otro contrato.
 * - `rechazado`: la red o el contrato dijeron que no. En `error` va qué contestó.
 */
export type MotivoDeNoEntrar = "vencida" | "sin-red" | "no-salio" | "red-llena" | "sin-firma" | "pide-aprobar" | "sin-guardar" | "sin-cuenta" | "sin-permiso" | "cambio" | "otra-red" | "rechazado";

type Entro = { readonly estado: "entro"; readonly mirada: Mirada; readonly transaccion: Transaccion | null; readonly guardado: boolean };
type NoTermino =
  | { readonly estado: "no-entro"; readonly motivo: MotivoDeNoEntrar; readonly error?: unknown }
  /** La tanda ya está, y es de otro aparato: hay que volver a leer el evento. */
  | { readonly estado: "otro-aparato" }
  /** El evento de la red no es el que tiene este aparato. No se muestra nada hasta volver a leerlo. */
  | { readonly estado: "no-cuadra"; readonly sellada: boolean }
  /** No hay red, o no alcanza lo que contesta. El pedido queda guardado y se sigue con `seguirPedido`. */
  | { readonly estado: "no-se-sabe"; readonly error: unknown };
type Cortada = { readonly estado: "cortada" };
type Fin = Entro | NoTermino | Cortada;

/** Todo lo que se devuelve trae el evento como quedó. */
type ConEvento<T> = T & { readonly evento: EventoV3 };

export interface TandaQueEntro {
  readonly estado: "entro";
  readonly tanda: number;
  /** El número de sala, si se sabe. */
  readonly sala: bigint | undefined;
  readonly ronda: bigint;
  /** El hash, el sobre, el bloque y la hora de la transacción que entró. */
  readonly transaccion: Transaccion;
  /** Quedó guardado en este navegador. Si no, al recargar se pierde lo anotado. */
  readonly guardado: boolean;
}
export type FinDelSello = ConEvento<TandaQueEntro | NoTermino>;
export type FinDeLaGrabacion = ConEvento<{ readonly estado: "entro"; readonly elegidas: readonly number[]; readonly transaccion: Transaccion | null; readonly guardado: boolean } | NoTermino | Cortada>;
export type FinDelCierre = ConEvento<{ readonly estado: "entro"; readonly transaccion: Transaccion; readonly guardado: boolean } | NoTermino>;

interface Camino {
  readonly cuaderno: Cuaderno;
  readonly vista: Vista;
  readonly reloj: Reloj;
  readonly turno: Turno;
  readonly id: string;
  readonly alPaso: (paso: Paso) => void;
}

/* ------------------------------------------------------------- lo que se pide */

/** La llamada al contrato de un pedido. La misma siempre que se vuelva a armar. */
function llamadaDe(e: EventoV3, p: PedidoEnCurso, quien: string): Llamada {
  const id = numeroDelEvento(e);
  if (p.tipo === "cerrar") return { metodo: "close", id, args: { by: quien, openedAt: BigInt(e.apertura?.abiertoA ?? 0), batches: p.tanda, absent: p.ausencias ?? [] } };
  if (p.tipo === "grabar") return { metodo: "draw", id, args: { batch: p.tanda, signature: decompressG1(e.tandas[p.tanda - 1]?.firma ?? "") } };
  const { sello } = p.plan as PlanDeLaTanda;
  const validUntil = BigInt(p.horaLimite);
  if (p.tipo === "abrir") {
    return { metodo: "open", args: { ...planDeApertura(e, 0), endsAt: BigInt(p.terminaA ?? 0), validUntil, first: sello } };
  }
  // La firma de la tanda anterior va siempre: si ya está grabada, el contrato no la mira.
  const firma = ultimaTanda(e)?.firma;
  return { metodo: "seal", id, args: { ...sello, by: quien, batch: p.tanda, validUntil, prevSignature: firma === undefined ? null : decompressG1(firma) } };
}

/** Lo que tiene que decir la red del evento para mandar esto, o de un evento que acaba de sellar. */
function cuadra(e: EventoV3, leido: EventoLeido): boolean {
  const dice = loQueDiceLaRed(e);
  if (dice === null) return leido.batches === 0;
  const mismas = (a: readonly number[] | undefined, b: readonly number[]): boolean => a !== undefined && a.join() === b.join();
  return leido.batches === dice.tandas && leido.count === dice.cantidad && leido.commitment === dice.huella && mismas(leido.won, dice.ganaron) && mismas(leido.retired, dice.retiradas);
}

/**
 * El mismo pedido, con la misma firma o los dos sin firmar. El que se arma de nuevo lleva los mismos argumentos y la misma hora límite, y
 * es otra transacción: lo que se supo de una no dice nada de la otra, que quizás mandó otra pestaña.
 */
const esElMismo = (a: PedidoEnCurso | null, b: PedidoEnCurso): boolean => a !== null && a.tipo === b.tipo && a.tanda === b.tanda && a.horaLimite === b.horaLimite && a.hash === b.hash;

const soltar = (c: Camino, p: PedidoEnCurso): Promise<boolean> => c.cuaderno.anotar((e) => (esElMismo(e.pedido, p) ? sinPedido(e) : e));

/** Este no entró, pero si otra pestaña tiene uno en camino no se puede decir que no quedó nada dando vueltas. */
const siNoHayOtro = (c: Camino, tipo: PedidoEnCurso["tipo"], fin: Fin): Fin =>
  fin.estado === "no-entro" && tipo !== "grabar" && seEstaMandando(c.cuaderno.evento) ? { estado: "no-se-sabe", error: new Error("sin-confirmar: lo está mandando otra pestaña") } : fin;

/* ------------------------------------------------------------------- mandar */

/** El código de un rechazo al recibirlo (`txBadSeq`), del resultado que lo acompaña. */
function codigoDe(resultado: unknown): string {
  try {
    return typeof resultado === "string" ? xdr.TransactionResult.fromXDR(resultado, "base64").result.type : "ERROR";
  } catch {
    return "ERROR";
  }
}

/**
 * Manda un pedido a un solo nodo. Si no contesta se cambia de nodo para la próxima vez, y no se le pregunta al otro en el acto: un no
 * del segundo haría creer que no lo tiene nadie, cuando el primero quizás lo tomó.
 */
async function entregar(red: RedV3, sobre: string): Promise<RespuestaEnvio> {
  try {
    const r = await pedirRpc({ ...red, rpc: crearRpcRed(red.red, [red.rpc.actual()]) }, "sendTransaction", { transaction: sobre });
    const status = String(r.status);
    return status === "ERROR" ? { status, codigo: codigoDe(r.errorResultXdr) } : { status };
  } catch (e) {
    red.rpc.fallo(e);
    throw e;
  }
}

/** Los rechazos que también da una transacción que ya entró, o que otro nodo todavía tiene. Uno que no se entiende cuenta como estos. */
const NO_PRUEBA_NADA: ReadonlySet<string> = new Set(["txBadSeq", "txTooLate", "ERROR"]);

/**
 * Averigua algo de una grabación con un tope desde que llega un sello, conteste la red o no: un pedido colgado no puede tener esperando
 * a quien tocó Sortear. Devuelve null si se cortó y no se supo a tiempo. Lo que quedó andando ya no manda ni avisa nada.
 */
function hastaElCorte(c: Camino, hacer: (c: Camino) => Promise<Resolucion | null>): Promise<Resolucion | null> {
  let suelto = false;
  const tope = c.turno.alCortar.then(() => c.reloj.dormir(ESPERA_DEL_CORTE_MS)).then(() => ((suelto = true), null));
  return Promise.race([hacer({ ...c, alPaso: (paso) => void (suelto || c.alPaso(paso)) }), tope]);
}

/**
 * Lo reenvía hasta saber cómo terminó. `retomado`: es de antes de recargar la página, así que un no de la red ya no prueba que nadie lo
 * tenga. Devuelve null si es una grabación que se cortó y no terminó a tiempo.
 */
async function reenviarYEsperar(c: Camino, p: PedidoEnCurso, firmado: PedidoFirmado, desde: Bloque, retomado: boolean): Promise<Resolucion | null> {
  const { vista, turno } = c;
  const { ahora, dormir } = c.reloj;
  const topeMs = Math.max(0, firmado.venceEn - desde.cierre) * 1_000 + COLA_MS;
  let salio = false;
  let hayRed = true;
  /** Lo que contesta la red dice también si hay red. */
  const conRed = async <T>(que: Promise<T>): Promise<T> => {
    try {
      const r = await que;
      hayRed = true;
      return r;
    } catch (error) {
      if (noSirveElRpc(error)) hayRed = false;
      throw error;
    }
  };
  let cortadaA: number | null = null;
  const seCorto = (): boolean => {
    if (turno.cortado) cortadaA ??= ahora();
    return cortadaA !== null;
  };
  /** Cuántas veces seguidas contestó la red el mismo no a uno retomado. */
  let noes = 0;
  let ultimoNo = "";
  const deUnoRetomado = (r: RespuestaEnvio): RespuestaEnvio => {
    if (!retomado) return r;
    if (r.status !== "ERROR") {
      ultimoNo = "";
      return r;
    }
    const codigo = r.codigo ?? "ERROR";
    if (NO_PRUEBA_NADA.has(codigo)) return { status: "PENDING" };
    // Sin saldo, por ejemplo: no va a cambiar solo. Se prueba unas veces más, y si sigue igual no se esperan los cuatro minutos.
    noes = codigo === ultimoNo ? noes + 1 : 1;
    ultimoNo = codigo;
    return noes >= VECES_QUE_CONVENCE ? { ...r, definitivo: true } : { status: "TRY_AGAIN_LATER" };
  };
  c.alPaso("mandando");
  const fin = await enviarYConfirmar({
    enviar: async () => {
      // Si llegó un sello, la grabación ya no se insiste: se mira apenas cómo terminó la que salió.
      if (seCorto()) return { status: "PENDING" };
      salio = true;
      return deUnoRetomado(await conRed(entregar(vista.red, firmado.sobre)));
    },
    consultar: async () => {
      const t = await conRed(vista.transaccion(firmado.hash));
      if (t.estado !== "NOT_FOUND") return { status: t.estado, cierre: t.cierre };
      // Se deja de esperar apenas se ve que ya no puede entrar, o que el evento ya lo tiene. Qué pasó lo dice `resolver`.
      const m = await conRed(vista.mirar(c.id, p.tanda, firmado.cuenta));
      const listo = yaEsta(p, m) || (m.secuencia !== null && m.secuencia >= firmado.secuencia);
      const basta = listo || (seCorto() && (!salio || ahora() - (cortadaA ?? 0) >= ESPERA_DEL_CORTE_MS));
      return { status: basta ? "FAILED" : "NOT_FOUND", cierre: t.cierre };
    },
    venceEn: firmado.venceEn,
    sinRedMs: topeMs,
    topeTotalMs: topeMs,
    topePedidoMs: 15_000,
    ahora,
    dormir: (ms) => (turno.cortado ? dormir(Math.min(ms, 1_000)) : Promise.race([dormir(ms), turno.alCortar])),
    alEsperar: () => c.alPaso(hayRed ? "confirmando" : "sin-red"),
  });
  const corta = cortadaA !== null;
  const r = await resolver(vista, c.id, p, firmado, { ...(fin.estado === "rechazada" ? { rechazo: fin.codigo } : {}), ...(corta ? { topeMs: 0 } : {}) });
  return corta && r.estado === "no-se-sabe" ? null : r;
}

type Preparado =
  | { readonly listo: true; readonly tx: ReturnType<TransactionBuilder["build"]> }
  | { readonly listo: false; readonly fin: Fin }
  /**
   * Se espera y se vuelve a mirar. Con `insiste`, si lo dice varias veces seguidas es que no, por ese motivo. Con `estaHecho`, el evento
   * ya lo tiene y falta saber de quién es: si no se llega a saber, no se dice que no entró. Con `espera`, falta que cierre un bloque.
   */
  | { readonly listo: null; readonly error: unknown; readonly insiste?: MotivoDeNoEntrar; readonly estaHecho?: true; readonly espera?: true };

/** Los rechazos de la red que se arreglan con otro número de secuencia o con más comisión. */
const SE_ARREGLA_FIRMANDO_OTRO: ReadonlySet<string> = new Set(["txBadSeq", "txInsufficientFee"]);
/** Los errores del contrato que se arreglan esperando un bloque. */
const PASAJEROS: ReadonlySet<ErrorV3 | null> = new Set<ErrorV3>(["PreviousRoundPending", "RoundNotReady"]);

/** Con lo que se vio de la red, comprueba que se puede mandar, lo prueba y lo arma, sin firmar. */
async function preparar(c: Camino, p: PedidoEnCurso, quien: Firmante, llamada: Llamada, m: Mirada, venceEn: number, comision: number): Promise<Preparado> {
  const { vista, cuaderno, id } = c;
  if (yaEsta(p, m)) {
    const r = await quienLoHizo(vista, id, p, quien.cuenta, m).catch(() => null);
    return r === null ? { listo: null, error: new Error("sin-confirmar"), estaHecho: true } : { listo: false, fin: await terminar(c, p, r) };
  }
  if (m.secuencia === null) return { listo: null, error: new Error("account not found"), insiste: "sin-cuenta" };
  if (p.tipo !== "abrir" && m.evento === null) return { listo: null, error: new Error("v3-evento: la red no muestra el evento"), insiste: "rechazado" };
  if (p.tipo !== "grabar" && m.evento !== null && !cuadra(cuaderno.evento, m.evento)) return { listo: false, fin: { estado: "no-cuadra", sellada: false } };
  const cruda = new TransactionBuilder(new Account(quien.cuenta, String(m.secuencia)), {
    fee: String(comision),
    networkPassphrase: vista.red.passphrase,
    timebounds: { minTime: 0, maxTime: venceEn },
  })
    .addOperation(operacionV3(vista.red.contractId, llamada))
    .build();
  const s = (await pedirRpc(vista.red, "simulateTransaction", { transaction: cruda.toXDR() })) as unknown as rpc.Api.RawSimulateTransactionResponse;
  if (typeof s.error === "string") {
    const error = new Error(s.error);
    const cual = errorV3(error);
    if (cual === "RequestExpired") return { listo: null, error, insiste: "vencida" };
    // Pudo contestar un nodo más atrasado que el que se miró, o cambiar algo en el medio.
    const viejo = Number(s.latestLedger) < m.bloque;
    if (viejo) vista.atrasado();
    const espera = PASAJEROS.has(cual);
    return { listo: null, error, ...(espera && !viejo ? { espera: true as const } : {}), ...(!espera && !viejo ? { insiste: "rechazado" as const } : {}) };
  }
  return { listo: true, tx: rpc.assembleTransaction(cruda, s).build() };
}

/** Anota en el evento lo que se supo de la red. */
async function terminar(c: Camino, p: PedidoEnCurso, r: Exclude<Resolucion, { estado: "no-entro" }>): Promise<Fin> {
  const { cuaderno } = c;
  if (r.estado === "no-se-sabe") return r;
  if (r.estado === "lo-hizo-otro") {
    await soltar(c, p);
    return { estado: "otro-aparato" };
  }
  if (r.estado === "sin-aviso") {
    await soltar(c, p);
    return { estado: "no-cuadra", sellada: false };
  }
  const { mirada, tx } = r;
  const leido = mirada.evento as EventoLeido;
  const t = mirada.tandas.find((x) => x.batch === p.tanda);
  const deLaApertura = {
    ...(leido.room === undefined ? {} : { sala: leido.room }),
    ...(leido.openedAt === undefined ? {} : { abiertoA: leido.openedAt }),
  };
  if (p.tipo === "grabar") {
    const guardado = await cuaderno.anotar((e) => (e.tandas[p.tanda - 1]?.grabada && e.pedido?.tipo !== "grabar" ? e : seGrabo(e, p.tanda, tx ?? undefined)));
    return { estado: "entro", mirada, transaccion: tx, guardado };
  }
  if (tx === null) return { estado: "no-se-sabe", error: new Error("sin-confirmar") };
  if (p.tipo === "cerrar") {
    const guardado = await cuaderno.anotar((e) => seCerro(e, p.ausencias ?? [], tx));
    return { estado: "entro", mirada, transaccion: tx, guardado };
  }
  const ronda = t?.round;
  if (ronda === undefined) return { estado: "no-se-sabe", error: new Error("v3-ilegible: la tanda no dice su ronda") };
  const plan = p.plan as PlanDeLaTanda;
  const terminaA = leido.endsAt === undefined ? {} : { terminaA: Number(leido.endsAt) };
  const guardado = await cuaderno.anotar((e) => seLeyoLaApertura(tandaSellada(e, plan, { ...tx, ronda, ...deLaApertura, ...terminaA }), deLaApertura));
  // Otro aparato pudo seguir la noche entre el sello y esta lectura: ahí se compara la tanda sola.
  const bien = leido.batches === p.tanda && cuaderno.evento.tandas.length === p.tanda ? cuadra(cuaderno.evento, leido) : t?.count === plan.cantidad && t.commitment === plan.huella;
  return bien ? { estado: "entro", mirada, transaccion: tx, guardado } : { estado: "no-cuadra", sellada: true };
}

/**
 * Pide la firma. No se queda esperando para siempre, y una grabación la suelta apenas llega un sello: una ventana abierta no puede frenar
 * a quien toca Sortear. Lo que se firme después no se usa. Devuelve null si se cortó.
 */
async function pedirFirma(c: Camino, quien: Firmante, sobre: string): Promise<{ readonly sobre: string } | { readonly error: unknown } | null> {
  const firmar = async (): Promise<{ readonly sobre: string } | { readonly error: unknown }> => {
    try {
      return { sobre: await quien.firmar(sobre, c.vista.red.passphrase) };
    } catch (error) {
      return { error };
    }
  };
  const tope = c.reloj.dormir(ESPERA_DE_LA_FIRMA_MS).then(() => ({ error: new Error("v3-firma: la billetera no contestó") }));
  return Promise.race([firmar(), tope, c.turno.alCortar.then(() => null)]);
}

const errorDe = (r: Extract<Resolucion, { estado: "no-entro" }>): Error => new Error(r.codigo === undefined ? `tx-${r.por}` : `tx-REJECTED ${r.codigo}`);

/** Lo que hay que llevar hasta el final. */
interface Encargo {
  readonly tanda: number;
  /** El pedido, con la hora de cierre del último bloque. */
  readonly armar: (cierre: number) => PedidoEnCurso;
  /** ¿Sigue valiendo para el evento como está ahora? */
  readonly vale: (e: EventoV3) => boolean;
  /** Nadie lo pidió con un toque: si la billetera pide aprobar, no se le pide. */
  readonly solo?: boolean;
}

async function llevar(c: Camino, quien: Firmante, { tanda, armar, vale, solo = false }: Encargo): Promise<Fin> {
  const { cuaderno, vista, turno } = c;
  const { ahora, dormir } = c.reloj;
  const inicio = ahora();
  /** Mientras no se manda nada, una grabación suelta el turno en el acto, aunque la red no conteste. */
  const siNoSeCorta = <T>(que: Promise<T>): Promise<T> =>
    Promise.race([
      que,
      turno.alCortar.then((): never => {
        throw new Error("v3-cortada: llegó un sello");
      }),
    ]);
  const seHizoTarde = (): boolean => ahora() - inicio >= (quien.aMano && firmado === null ? ESPERA_ANTES_DE_APROBAR_MS : veces > 0 && p?.horaLimite === 0 ? TOPE_SIN_HORA_MS : HORA_LIMITE_S * 1_000);
  let p: PedidoEnCurso | null = null;
  let llamada: Llamada | null = null;
  // El bloque del que se sabe que ya pasó todo lo anterior: con uno más viejo no se decide nada.
  let minimo = ultimaTanda(cuaderno.evento)?.sello.bloque ?? 0;
  let veces = 0;
  let firmado: PedidoFirmado | null = null;
  let porQueNo: unknown = null;
  let comision = pidioMas.has(cuaderno) ? COMISION_MAXIMA : COMISION;
  let paso: Paso = "armando";
  let insiste = 0;
  let esperando = 0;
  let espera = 1_000;
  let estaHecho = false;
  const salir = async (fin: Fin): Promise<Fin> => {
    if (p === null || fin.estado === "no-se-sabe") return fin;
    await soltar(c, p);
    return siNoHayOtro(c, p.tipo, fin);
  };
  for (;;) {
    if (turno.cortado) return salir({ estado: "cortada" });
    c.alPaso(paso);
    let listo: Preparado;
    let hora: Bloque = { bloque: 0, cierre: 0 };
    let bloque = 0;
    let venceEn = 0;
    let atrasado = false;
    try {
      const conocido = vista.conocido;
      const [ultimo, m] = await siNoSeCorta(Promise.all([vista.ultimoBloque(), vista.mirar(c.id, tanda, quien.cuenta)]));
      hora = ultimo;
      bloque = m.bloque;
      if (paso === "sin-red") c.alPaso((paso = "armando"));
      // Las dos lecturas salen juntas: un bloque que cierra en el medio no quiere decir que el nodo esté atrasado.
      if (bloque < Math.max(minimo, conocido, ultimo.bloque - 1)) {
        vista.atrasado();
        atrasado = true;
        throw new Error("rpc-sin-respuesta: el nodo está atrasado");
      }
      if (p === null) {
        // Queda anotado qué se va a mandar, sin firmar: desde acá el evento no cambia abajo del plan.
        const nuevo = armar(hora.cierre);
        const g = await cuaderno.cambiar((e) => (seEstaMandando(e) || !vale(e) ? null : conPedido(e, nuevo)));
        if (!g.ok) return siNoHayOtro(c, nuevo.tipo, { estado: "no-entro", motivo: g.motivo === "no-va" ? "cambio" : "sin-guardar" });
        p = nuevo;
      }
      try {
        llamada ??= llamadaDe(cuaderno.evento, p, quien.cuenta);
      } catch (error) {
        return await salir({ estado: "no-entro", motivo: "rechazado", error });
      }
      venceEn = p.horaLimite > 0 ? p.horaLimite : hora.cierre + (p.tipo === "grabar" && !quien.aMano ? VIDA_DE_LA_GRABACION_S : HORA_LIMITE_S);
      listo = await siNoSeCorta(preparar(c, p, quien, llamada, m, venceEn, comision));
    } catch (error) {
      if (turno.cortado) return salir({ estado: "cortada" });
      paso = !atrasado && noSirveElRpc(error) ? "sin-red" : "armando";
      // Que el evento no se entienda no se arregla esperando: es otro contrato.
      listo = { listo: null, error, ...(/^v3-ilegible/.test(error instanceof Error ? error.message : "") ? { insiste: "rechazado" as const } : {}) };
    }
    if (listo.listo === false) return salir(listo.fin);
    if (listo.listo === null) {
      insiste = listo.insiste === undefined ? 0 : insiste + 1;
      if (listo.insiste !== undefined && insiste >= VECES_QUE_CONVENCE) return salir({ estado: "no-entro", motivo: listo.insiste, error: listo.error });
      estaHecho ||= listo.estaHecho === true;
      if (seHizoTarde() && estaHecho) return salir({ estado: "no-cuadra", sellada: false });
      if (seHizoTarde()) {
        // Lo que contestó el contrato por un nodo atrasado no es el motivo: el motivo es que no se llegó.
        const error = noSirveElRpc(listo.error) ? listo.error : new Error("rpc-sin-respuesta: la red no llegó a tiempo", { cause: listo.error });
        return salir({ estado: "no-entro", motivo: veces > 0 ? "vencida" : "sin-red", error });
      }
      // El número ya salió, así que alcanza con un bloque o dos. Si se demora más, este nodo está atrasado.
      esperando = listo.espera === true ? esperando + 1 : 0;
      if (esperando % VECES_QUE_CONVENCE === 0 && esperando > 0) vista.atrasado();
      if (paso === "sin-red") c.alPaso(paso);
      await Promise.race([dormir(espera), turno.alCortar]);
      espera = Math.min(espera * 1.5, 4_000);
      continue;
    }
    insiste = 0;
    espera = 1_000;
    const pedido: PedidoEnCurso = p as PedidoEnCurso;

    // La firma. Hasta que se manda no hay nada en el aire.
    const hash = bytesToHex(listo.tx.hash());
    // Si salió igual a la que ya se firmó, sirve esa firma: no se pide otra.
    if (firmado?.hash !== hash) {
      if (quien.aMano && solo) return salir({ estado: "no-entro", motivo: "pide-aprobar" });
      // Otra ventana de la billetera que nadie pidió, no: se dice que no entró, y se vuelve a pedir con otro toque.
      if (quien.aMano && firmado !== null) return salir({ estado: "no-entro", motivo: "rechazado", error: porQueNo });
      if (quien.aMano && seHizoTarde()) return salir({ estado: "no-entro", motivo: "sin-red", error: new Error("rpc-sin-respuesta: la red tardó demasiado") });
      if (venceEn - hora.cierre < MINIMO_PARA_ENTRAR_S) return salir({ estado: "no-entro", motivo: "vencida" });
      c.alPaso("firmando");
      const desde = ahora();
      const firma = await pedirFirma(c, quien, listo.tx.toXDR());
      if (firma === null) return salir({ estado: "cortada" });
      try {
        if ("error" in firma) throw firma.error;
        firmado = leerSobre(firma.sobre, vista.red.passphrase);
        if (firmado.hash !== hash) throw new Error("v3-firma: la billetera firmó otra cosa");
      } catch (error) {
        return salir({ estado: "no-entro", motivo: "sin-firma", error });
      }
      if (ahora() - desde > FIRMA_LENTA_MS) {
        // Sin respuesta, o de un nodo más atrasado, vale la hora que ya se tenía.
        const ahoraEs = await siNoSeCorta(vista.ultimoBloque()).catch(() => hora);
        if (ahoraEs.cierre > hora.cierre) hora = ahoraEs;
      }
    }
    veces++;
    if (turno.cortado) return salir({ estado: "cortada" });
    if (firmado.venceEn - hora.cierre < MINIMO_PARA_ENTRAR_S) {
      // La firma llegó tarde y no salió nada. Lo que no tiene hora límite se arma con otra.
      if (pedido.horaLimite > 0 || quien.aMano || veces >= VECES) return salir({ estado: "no-entro", motivo: "vencida" });
      continue;
    }
    const guardar: PedidoEnCurso = { ...pedido, hash: firmado.hash, sobre: firmado.sobre, secuencia: String(firmado.secuencia), desdeBloque: bloque };
    // Otra pestaña pudo averiguar cómo terminó el anterior y soltarlo: si no puso otro y el plan sigue valiendo, se anota este.
    const g = await cuaderno.cambiar((e) => (esElMismo(e.pedido, pedido) || (!seEstaMandando(e) && vale(e)) ? conPedido(e, guardar) : null));
    if (!g.ok) return salir({ estado: "no-entro", motivo: g.motivo === "no-va" ? "cambio" : "sin-guardar" });
    p = guardar;
    minimo = Math.max(minimo, bloque);

    const mandado = firmado;
    const r = await hastaElCorte(c, (con) => reenviarYEsperar(con, guardar, mandado, hora, false));
    if (r === null) return salir({ estado: "cortada" });
    if (r.estado !== "no-entro") {
      if (r.estado === "entro") pidioMas.delete(cuaderno);
      return terminar(c, guardar, r);
    }

    // No entró ni puede entrar. Se arma otro igual, si queda tiempo y sirve de algo.
    const error = errorDe(r);
    porQueNo = error;
    // Una grabación y un cierre no tienen hora límite propia: si venció su transacción, la que se arma lleva otra.
    const vencio = r.por === "vencida" || r.codigo === "txTooLate";
    const conHora = pedido.horaLimite > 0;
    const tarde = conHora ? vencio || pedido.horaLimite - r.hora.cierre < MINIMO_PARA_ENTRAR_S : vencio && (quien.aMano || veces >= VECES || ahora() - inicio >= TOPE_SIN_HORA_MS);
    if (tarde) return salir({ estado: "no-entro", motivo: "vencida", error });
    const seArregla = r.codigo === undefined || vencio || SE_ARREGLA_FIRMANDO_OTRO.has(r.codigo);
    const noAlcanza = r.codigo === "txInsufficientFee" && comision >= COMISION_MAXIMA;
    if (r.codigo === "txInsufficientFee" && quien.aMano && !noAlcanza) {
      pidioMas.add(cuaderno);
      return salir({ estado: "no-entro", motivo: "red-llena", error });
    }
    if (!seArregla || noAlcanza || veces >= VECES) return salir({ estado: "no-entro", motivo: "rechazado", error });
    if (r.codigo === "txInsufficientFee") comision *= 10;
    if (r.codigo === "txBadSeq" || r.codigo === "txTooLate") {
      // Uno de los dos nodos está atrasado, el que dio el número o la hora, o el que lo rechazó.
      vista.atrasado();
      await dormir(espera);
    }
  }
}

/**
 * Averigua cómo terminó el pedido que quedó guardado, y mientras pueda entrar reenvía el mismo. No arma ni firma otro. Null si no
 * había ninguno.
 */
async function seguir(c: Camino): Promise<{ readonly p: PedidoEnCurso; readonly fin: Fin } | null> {
  const p = c.cuaderno.evento.pedido;
  if (p === null) return null;
  const { vista } = c;
  // Se guarda firmado antes de mandarlo: sin firma, no salió nunca.
  if (p.hash === undefined || p.sobre === undefined) {
    await soltar(c, p);
    return { p, fin: siNoHayOtro(c, p.tipo, { estado: "no-entro", motivo: "no-salio" }) };
  }
  const firmado = leerSobre(p.sobre, vista.red.passphrase);
  const r = await hastaElCorte(c, async (con) => {
    const ya = await resolver(vista, c.id, p, firmado, { topeMs: 0 });
    if (ya.estado !== "no-se-sabe") return ya;
    const hora = await vista.ultimoBloque().catch(() => null);
    return hora === null || hora.cierre > firmado.venceEn ? resolver(vista, c.id, p, firmado) : reenviarYEsperar(con, p, firmado, hora, true);
  });
  if (r === null) {
    await soltar(c, p);
    return { p, fin: { estado: "cortada" } };
  }
  if (r.estado !== "no-entro") return { p, fin: await terminar(c, p, r) };
  await soltar(c, p);
  return { p, fin: siNoHayOtro(c, p.tipo, { estado: "no-entro", motivo: r.por === "vencida" ? "vencida" : "rechazado", error: errorDe(r) }) };
}

/* ------------------------------------------------------------- lo que se usa */

/** Hace algo en la fila de una cuenta, con todo lo que el camino necesita. */
function enCamino<T>(cuaderno: Cuaderno, m: MediosParaSeguir, cuenta: string, cede: boolean, hacer: (c: Camino) => Promise<T>): Promise<T> {
  const reloj = m.reloj ?? relojDelAparato;
  const id = numeroDelEvento(cuaderno.evento);
  m.alPaso?.("en-fila");
  return (m.fila ?? filaDeEnvios).pasar(
    `${m.red.red}.${cuenta}`,
    cede,
    (turno) => hacer({ cuaderno, vista: new Vista(m.red, reloj), reloj, turno, id, alPaso: m.alPaso ?? (() => undefined) }),
    () => m.alPaso?.("soltando"),
  );
}

/**
 * El evento es de otra red o de otro contrato que los que se pasaron: ahí no se manda nada, y tampoco se averigua, porque que no aparezca
 * no diría nada. Si quedó un pedido guardado, sigue sin saberse cómo terminó. Null si es el que corresponde.
 */
function deOtraRed({ evento: e }: Cuaderno, { red }: MediosParaSeguir, pendiente = seEstaMandando(e)): NoTermino | null {
  if (e.red === red.red && e.contrato === red.contractId) return null;
  return pendiente ? { estado: "no-se-sabe", error: new Error("v3-red: el evento es de otra red") } : { estado: "no-entro", motivo: "otra-red" };
}

const sinCorte = (fin: Fin): Entro | NoTermino => (fin.estado === "cortada" ? { estado: "no-se-sabe", error: new Error("sin-confirmar") } : fin);

/** Lo que se devuelve de una tanda que entró. */
function laTanda(e: EventoV3, tanda: number, fin: Entro | NoTermino): FinDelSello {
  if (fin.estado !== "entro") return { ...fin, evento: e };
  const sala = e.apertura?.sala;
  const t = e.tandas[tanda - 1] as EventoV3["tandas"][number];
  return { estado: "entro", evento: e, tanda, sala: sala === undefined ? undefined : BigInt(sala), ronda: BigInt(t.ronda), transaccion: t.sello, guardado: fin.guardado };
}

/**
 * Sella la tanda del plan. Con la primera abre el evento en la misma llamada. Si había un sello sin confirmar, primero averigua ese: si
 * entró, es ese el que devuelve y no manda otro.
 */
export async function sellarTanda(cuaderno: Cuaderno, plan: PlanDeLaTanda, m: Medios): Promise<FinDelSello> {
  const { quien } = m;
  const ajeno = deOtraRed(cuaderno, m);
  if (ajeno) return { ...ajeno, evento: cuaderno.evento };
  return enCamino(cuaderno, m, quien.cuenta, false, async (c) => {
    const e = cuaderno.evento;
    const abre = plan.tanda === 1;
    if (quien.cuenta !== e.cuenta && (abre || !e.aparatos.includes(quien.cuenta))) return { estado: "no-entro", motivo: "sin-permiso", evento: e };
    if (seEstaMandando(e)) {
      const antes = await seguir(c);
      const fin = antes && sinCorte(antes.fin);
      if (fin && fin.estado !== "no-entro" && antes.p.tipo !== "cerrar") return laTanda(cuaderno.evento, antes.p.tanda, fin);
      if (fin && fin.estado !== "no-entro" && fin.estado !== "entro") return { ...fin, evento: cuaderno.evento };
    }
    const { tanda } = plan;
    const armar = (cierre: number): PedidoEnCurso => ({
      tipo: abre ? "abrir" : "sellar",
      tanda,
      horaLimite: cierre + HORA_LIMITE_S,
      plan,
      ...(abre ? { terminaA: cierre + PLAZO_DEL_EVENTO_S } : {}),
    });
    const fin = sinCorte(await llevar(c, quien, { tanda, armar, vale: (x) => x.cierre === null && planDeEsteEvento(x, plan) }));
    return laTanda(cuaderno.evento, plan.tanda, fin);
  });
}

/**
 * Graba lo que salió en una tanda, con la firma de su número, que ya tiene que estar en el evento. Puede grabar cualquier cuenta. Si
 * mientras tanto se toca Sortear, se corta y suelta el turno: el sello siguiente también la graba.
 *
 * Con una billetera que pide aprobar cada vez, la ventana saltaría en medio del show. Por eso ahí se graba solo `conToque`: cuando la
 * persona lo pidió. Si no, contesta `pide-aprobar`, y la graban el sello siguiente o cualquier otra cuenta.
 */
export async function grabarTanda(cuaderno: Cuaderno, tanda: number, m: Medios, { conToque = false }: { readonly conToque?: boolean } = {}): Promise<FinDeLaGrabacion> {
  const ajeno = deOtraRed(cuaderno, m);
  if (ajeno) return { ...ajeno, evento: cuaderno.evento };
  return enCamino(cuaderno, m, m.quien.cuenta, true, async (c): Promise<FinDeLaGrabacion> => {
    const fin = await llevarGrabacion(c, tanda, m.quien, !conToque);
    const evento = cuaderno.evento;
    if (fin.estado !== "entro") return { ...fin, evento };
    const elegidas = fin.mirada.tandas.find((t) => t.batch === tanda)?.selected ?? [];
    return { estado: "entro", evento, elegidas, transaccion: fin.transaccion, guardado: fin.guardado };
  });
}

const llevarGrabacion = (c: Camino, tanda: number, quien: Firmante, solo: boolean): Promise<Fin> =>
  llevar(c, quien, { tanda, solo, armar: () => ({ tipo: "grabar", tanda, horaLimite: 0 }), vale: (e) => e.tandas[tanda - 1]?.firma !== undefined });

/**
 * Cierra el evento, con las ausencias de la última tanda. Después no se sortea más. Si hay ausencias y esa tanda no está grabada, la
 * graba primero, porque el contrato no las acepta de otra forma.
 */
export async function cerrarEvento(cuaderno: Cuaderno, m: Medios): Promise<FinDelCierre> {
  const { quien } = m;
  const ajeno = deOtraRed(cuaderno, m);
  if (ajeno) return { ...ajeno, evento: cuaderno.evento };
  return enCamino(cuaderno, m, quien.cuenta, false, async (c): Promise<FinDelCierre> => {
    const con = (fin: Fin): FinDelCierre => {
      const f = sinCorte(fin);
      if (f.estado !== "entro") return { ...f, evento: cuaderno.evento };
      return { estado: "entro", transaccion: cuaderno.evento.cierre as Transaccion, guardado: f.guardado, evento: cuaderno.evento };
    };
    if (quien.cuenta !== cuaderno.evento.cuenta && !cuaderno.evento.aparatos.includes(quien.cuenta)) return con({ estado: "no-entro", motivo: "sin-permiso" });
    if (seEstaMandando(cuaderno.evento)) {
      const antes = await seguir(c);
      if (antes && (antes.fin.estado !== "entro" || antes.p.tipo === "cerrar") && antes.fin.estado !== "no-entro") return con(antes.fin);
    }
    let plan = planDelCierre(cuaderno.evento);
    if (!plan.ok && plan.freno === "falta-la-hora") {
      const leido = await c.vista.mirar(c.id, 0, quien.cuenta).catch((error: unknown) => ({ error }));
      if ("error" in leido) return con({ estado: "no-entro", motivo: "sin-red", error: leido.error });
      const { openedAt, room } = leido.evento ?? {};
      await cuaderno.anotar((e) => seLeyoLaApertura(e, { ...(room === undefined ? {} : { sala: room }), ...(openedAt === undefined ? {} : { abiertoA: openedAt }) }));
      plan = planDelCierre(cuaderno.evento);
    }
    if (!plan.ok) return con({ estado: "no-entro", motivo: "cambio" });
    const { absent, batches } = plan.cierre;
    if (absent.length > 0 && !ultimaTanda(cuaderno.evento)?.grabada) {
      const g = await llevarGrabacion(c, batches, quien, false);
      if (g.estado !== "entro") return con(g);
    }
    const vale = (e: EventoV3): boolean => {
      const ahora = planDelCierre(e);
      return ahora.ok && ahora.cierre.batches === batches && ahora.cierre.absent.join() === absent.join();
    };
    return con(await llevar(c, quien, { tanda: batches, armar: () => ({ tipo: "cerrar", tanda: batches, horaLimite: 0, ausencias: absent }), vale }));
  });
}

export type FinDeSeguir = FinDelSello | FinDeLaGrabacion | FinDelCierre;

/**
 * Sigue el pedido que quedó guardado sin saberse cómo terminó: después de un corte largo, o de recargar la página. Reenvía el mismo
 * mientras pueda entrar, y nunca firma nada. Null si no había ninguno. Si contesta `no-se-sabe`, se vuelve a llamar.
 */
export async function seguirPedido(cuaderno: Cuaderno, m: MediosParaSeguir): Promise<{ readonly tipo: PedidoEnCurso["tipo"]; readonly fin: FinDeSeguir } | null> {
  const p = cuaderno.evento.pedido;
  if (p === null) return null;
  const ajeno = deOtraRed(cuaderno, m, true);
  if (ajeno) return { tipo: p.tipo, fin: { ...ajeno, evento: cuaderno.evento } };
  const cuenta = p.sobre === undefined ? cuaderno.evento.cuenta : leerSobre(p.sobre, m.red.passphrase).cuenta;
  return enCamino(cuaderno, m, cuenta, p.tipo === "grabar", async (c) => {
    const r = await seguir(c);
    if (r === null) return null;
    const evento = cuaderno.evento;
    const { tipo, tanda } = r.p;
    if (tipo === "abrir" || tipo === "sellar") return { tipo, fin: laTanda(evento, tanda, sinCorte(r.fin)) };
    const { fin } = r;
    if (fin.estado !== "entro") return { tipo, fin: { ...fin, evento } };
    if (tipo === "cerrar") return { tipo, fin: { estado: "entro", transaccion: evento.cierre as Transaccion, guardado: fin.guardado, evento } };
    return { tipo, fin: { estado: "entro", elegidas: fin.mirada.tandas.find((t) => t.batch === tanda)?.selected ?? [], transaccion: fin.transaccion, guardado: fin.guardado, evento } };
  });
}
