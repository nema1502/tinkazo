import { network } from "../stellar/config";
import type { Desenlace, IntentoDeSello, Resolucion, RespuestaConsulta, RespuestaEnvio } from "../stellar/envio";
import type { OnStep } from "./anchor";

/**
 * Cómo se habla con el SDK de Stellar al mandar una transacción: firmarla una
 * vez y mandarla hasta saber cómo terminó (Freighter, la cuenta de prueba),
 * entregársela a Pollar y preguntar por su hash, armarla sin disfrazar los
 * cortes de red, y averiguar si un sello cortado entró.
 *
 * Vive aparte de `anchor.ts`, que carga la página de entrada: esto se baja
 * recién cuando alguien sella o sortea, junto con el SDK.
 */

const toHex = (b: ArrayLike<number>): string => [...Array.from(b)].map((n) => n.toString(16).padStart(2, "0")).join("");

/** Los métodos que devuelven `Result` traen un envoltorio con `unwrap`. */
function unwrap<T>(value: unknown): T {
  if (value && typeof value === "object" && "unwrap" in value) {
    return (value as { unwrap(): T }).unwrap();
  }
  return value as T;
}

/** Lo que se usa de una transacción que armó el SDK (`AssembledTransaction`). */
export interface TxArmada {
  toXDR(): string;
  readonly simulationData: unknown;
  readonly built?: { fee?: string | number; hash(): ArrayLike<number>; timeBounds?: { maxTime?: string | number } };
  readonly signed?: { hash(): ArrayLike<number>; timeBounds?: { maxTime?: string | number } };
  /** Con qué se armó: la cuenta que tiene que firmarla. */
  readonly options?: { publicKey?: string | undefined };
  sign(opts?: unknown): Promise<void>;
}

/**
 * Hasta cuándo vale una transacción ya armada, en la hora de la red. El SDK cuenta el vencimiento con el reloj del aparato
 * y no acepta uno que para ese reloj ya pasó: con la hora adelantada, la transacción quedaba valiendo esos minutos u
 * horas de más, y el portero no toma una que valga más de cinco minutos (`hora-de-la-red.ts`). Cambia solo eso: la
 * comisión, los datos y la operación quedan como estaban. Con una billetera que firma acá, el SDK lo vuelve a poner al
 * firmar, con el reloj del aparato: vale de más, y el contrato sigue sin aceptarla tarde.
 */
export async function ponerVencimiento(tx: TxArmada, hastaS: number): Promise<void> {
  if (!tx.built) return;
  const { TransactionBuilder } = await import("@stellar/stellar-sdk");
  const armada = tx as unknown as { built: Parameters<typeof TransactionBuilder.cloneFrom>[0] };
  // Los recursos del contrato van aparte: `cloneFrom` no los copia, y sin ellos la red la rechaza por malformada.
  const sobre = armada.built.toEnvelope();
  const extra = sobre.type === "envelopeTypeTx" ? sobre.value.tx.ext : null;
  armada.built = TransactionBuilder.cloneFrom(armada.built, {
    timebounds: { minTime: 0, maxTime: Math.round(hastaS) },
    ...(extra?.type === "sorobanData" ? { sorobanData: extra.value } : {}),
  }).build();
}

/**
 * Un desenlace que dice que la transacción no dejó nada, como error que
 * `errorKey` y `selloSinGrabar` entienden:
 *
 * - `tx-FAILED`: entró a un ledger y falló. Con el sello casi siempre es la ronda
 *   que quedó a menos de 30 s mientras la red andaba lenta (el SDK, en cambio,
 *   reventaba con `TypeError: Cannot read properties of undefined (reading
 *   'type')` al leer el resultado: 6 de 16 sellos con la cuenta de prueba el 20 de
 *   octubre de 2026).
 * - `tx-EXPIRED`: no entró y la red ya pasó su vencimiento.
 * - `tx-REJECTED <código>`: la red no la aceptó al recibirla (`tx_bad_seq`,
 *   `tx_insufficient_balance`…).
 */
export function errorDelDesenlace(d: Exclude<Desenlace, { estado: "entro" } | { estado: "sin-respuesta" }>): Error {
  if (d.estado === "fallo") return anotarEntrega(new Error("tx-FAILED"), true);
  if (d.estado === "vencida") return anotarEntrega(new Error("tx-EXPIRED"), true);
  return anotarEntrega(new Error(`tx-REJECTED ${d.codigo}`), false);
}

/**
 * Anota en un error si la transacción firmada pudo llegar a la red (`entregado`). Es `true` cuando el portero o la red la
 * tomaron, o cuando no se sabe (un corte, un tope de tiempo, una respuesta perdida, un incierto). Es `false` cuando no salió
 * nada: se cortó antes de firmar o de entregarla, la persona canceló, falló la billetera, o el portero o la red contestaron
 * un no al recibirla. Un `true` pisa a un `false` y nunca al revés: ante la duda, pudo llegar. Quien lee el error sin el
 * dato lo toma como entregado (`grabar-sorteo.ts`). El campo no se enumera: no cambia cómo se compara ni cómo se muestra.
 */
export function anotarEntrega<E>(e: E, entregado: boolean): E {
  if (!e || typeof e !== "object") return e;
  const previo = (e as { entregado?: unknown }).entregado;
  if (previo === true || (previo === false && !entregado)) return e;
  try {
    Object.defineProperty(e, "entregado", { value: entregado, configurable: true, writable: true, enumerable: false });
  } catch {
    /* un error que no se deja anotar queda sin el dato, y sin el dato cuenta como entregado */
  }
  return e;
}

/** Una co-firma de Pollar que no se sabe cómo terminó (`pollar-pending`): es un incierto, así que cuenta como entregada. */
async function esPendiente(e: unknown): Promise<boolean> {
  return /pollar-pending/.test((await import("../stellar/errores")).textoDelError(e));
}

/** Lo que pudo llegar a la red en una entrega (`submitElsewhere`). Las dos marcas solo suben: nada las vuelve a bajar. */
interface Entrega {
  /**
   * Algún envío a la red o al portero pudo quedar: lo tomaron (`PENDING`, `DUPLICATE`), contestó que lo intente más tarde
   * (`TRY_AGAIN_LATER`, que también puede querer decir que ya entró), contestó algo que no se conoce, se cortó o no volvió
   * en su tope de tiempo. Solo un `ERROR` al recibirlo dice que ese envío no quedó en ningún lado, y no le quita nada a otro.
   */
  algunoPudoQuedar: boolean;
  /** Pollar la firmó y la mandó de una vez. */
  porPollar: boolean;
}

/** El tope de cada envío cuando no se dice otro: el mismo que usa `enviarYConfirmar`. */
const TOPE_DEL_ENVIO_MS = 10_000;

/**
 * Un envío a la red o al portero que anota en `entrega` si pudo quedar. `topeMs` es el que le da `enviarYConfirmar`: si no
 * vuelve antes, se lo da por cortado y pudo quedar, conteste lo que conteste después.
 */
function contarEnvio(entrega: Entrega, enviar: () => Promise<RespuestaEnvio>, topeMs: number): () => Promise<RespuestaEnvio> {
  return async () => {
    const reloj = setTimeout(() => {
      entrega.algunoPudoQuedar = true;
    }, topeMs);
    try {
      const r = await enviar();
      if (r.status !== "ERROR") entrega.algunoPudoQuedar = true;
      return r;
    } catch (e) {
      entrega.algunoPudoQuedar = true;
      throw e;
    } finally {
      clearTimeout(reloj);
    }
  };
}

/** Pasa el valor que devolvió el contrato (un `ScVal`) a JavaScript. */
export async function valorNativo(valor: unknown): Promise<unknown> {
  if (valor === undefined || valor === null) throw new Error("tx-FAILED");
  const { scValToNative } = await import("@stellar/stellar-sdk");
  return scValToNative(valor as Parameters<typeof scValToNative>[0]);
}

/** El código del rechazo de `sendTransaction` (`tx_bad_seq`…), del `TransactionResult` que trae. */
function codigoDelRechazo(errorResult: unknown): string | undefined {
  if (!errorResult) return undefined;
  try {
    const r = (JSON.parse(JSON.stringify(errorResult)) as { result?: unknown }).result;
    if (typeof r === "string") return r;
    if (r && typeof r === "object") return Object.keys(r)[0];
  } catch {
    /* sin código legible: queda "ERROR" */
  }
  return undefined;
}

/** Lo que importa de la respuesta de `sendTransaction` del SDK. */
function leerEnvio(r: { status: string; errorResult?: unknown }): RespuestaEnvio {
  const codigo = codigoDelRechazo(r.errorResult);
  return { status: r.status, ...(codigo ? { codigo } : {}) };
}

/** Lo que importa de la respuesta de `getTransaction` del SDK. */
export function leerConsulta(c: { status: string; latestLedgerCloseTime?: number | string; returnValue?: unknown }): RespuestaConsulta {
  return { status: c.status, cierre: Number(c.latestLedgerCloseTime), ...(c.returnValue !== undefined ? { valor: c.returnValue } : {}) };
}

/** La red devolvió `TRY_AGAIN_LATER`: se anota para que el chequeo de la red avise que anda saturada. */
const avisarSaturacion = (): void => void import("../stellar/registro-red").then((m) => m.anotarSaturacion());

/**
 * Firma acá (Freighter o la cuenta de prueba) y manda esa misma transacción
 * hasta saber cómo terminó (`enviarYConfirmar`). Antes era `signAndSend` del SDK:
 * un corte de red a mitad dejaba un error que nadie entendía y, al volver a
 * apretar, se armaba y se firmaba otra (otra ventana de Freighter, y con el
 * sello, quizás un segundo sello). Ahora un corte se arregla mandando la misma,
 * que la red aplica una sola vez.
 */
export async function firmarYConfirmar(
  tx: TxArmada,
  onStep: OnStep,
  sinRedMs: number,
  revisar?: () => void,
  justoAntesDeAbrir?: () => void,
): Promise<{ hash: string; desenlace: Desenlace }> {
  try {
    if (justoAntesDeAbrir) {
      // La billetera propia firma por el kit (el SDK llama a `signTransaction`): se le pasa el gancho dentro de sus
      // esperas, justo antes de abrir la ventana. Si ya aprobó con su ventana abierta, no se vuelve a frenar acá.
      const { activeWallet } = await import("../stellar/wallet");
      const wallet = activeWallet();
      const cuenta = tx.options?.publicKey;
      if (wallet && (cuenta === undefined || wallet.address === cuenta)) {
        await tx.sign({
          signTransaction: (xdr: string, opts?: { networkPassphrase?: string; address?: string }) =>
            wallet.signTransaction(xdr, { ...opts, justoAntesDeAbrir }),
        });
      } else {
        // La cuenta cambió después de armarla: firma la que la armó, como siempre, y el momento se mira acá, que es lo último que se puede.
        justoAntesDeAbrir();
        await tx.sign();
      }
    } else {
      await tx.sign();
    }
    revisar?.();
  } catch (e) {
    // La persona canceló, la billetera falló o la ronda ya no alcanza: no se mandó nada.
    throw anotarEntrega(e, false);
  }
  const firmada = tx.signed;
  if (!firmada) throw anotarEntrega(new Error("tx-sin-firma"), false);
  return mandarYConfirmar(firmada, onStep, sinRedMs);
}

/** Manda esa transacción firmada (la misma, las veces que haga falta) hasta saber cómo terminó. */
async function mandarYConfirmar(firmada: NonNullable<TxArmada["signed"]>, onStep: OnStep, sinRedMs: number): Promise<{ hash: string; desenlace: Desenlace }> {
  const hash = toHex(firmada.hash());
  const venceEn = Number(firmada.timeBounds?.maxTime) || Math.floor(Date.now() / 1000) + 300;
  onStep("sending", hash);
  const { server } = await import("../stellar/contract");
  const { enviarYConfirmar } = await import("../stellar/envio");
  const desenlace = await enviarYConfirmar({
    enviar: async () => leerEnvio(await server.sendTransaction(firmada as Parameters<typeof server.sendTransaction>[0])),
    consultar: async () => leerConsulta(await server.getTransaction(hash)),
    venceEn,
    sinRedMs,
    alSaturada: avisarSaturacion,
  });
  return { hash, desenlace };
}

/** La billetera que firma sin patrocinio, y si vota a mano lo que armó la página (issue 180). */
interface BilleteraQueFirma {
  signUnsponsored?: (xdr: string, justoAntesDeAbrir?: () => void) => Promise<string>;
  votaPorContenido?: () => boolean;
}

/**
 * Pollar firma la transacción SIN patrocinio (la comisión la paga la cuenta de la persona)
 * y devuelve la firmada; el envío lo hace esta capa, como con Freighter. Es "Sellar pagando
 * con mi cuenta" cuando el sello cuesta más de lo que el patrocinador cubre.
 *
 * Con el voto por contenido hay una segunda mirada, acá, donde lo firmado sale hacia el portero: sin la armada no se pide
 * la firma (no hay con qué comparar), y lo firmado tiene que tener el hash de la armada. Si no lo tiene, ya se votó, así
 * que es incierto (`pollar-pending`) y nunca "no se hizo nada".
 */
type Firmada = NonNullable<TxArmada["signed"]> & { timeBounds?: { maxTime?: string | number }; toXDR(): string };

async function firmarSinPatrocinio(tx: TxArmada, wallet: BilleteraQueFirma, justoAntesDeAbrir?: () => void): Promise<Firmada> {
  if (!wallet.signUnsponsored) throw new Error("pollar-sin-pago-propio");
  const conLaRegla = wallet.votaPorContenido?.() === true;
  if (conLaRegla && !tx.built) {
    console.warn("[tinkazo] co-firma no votada: sin-armada");
    throw new Error((await import("../stellar/cofirma-regla")).COFIRMA_DISTINTA);
  }
  // `justoAntesDeAbrir` corre dentro de la billetera, después de sus esperas (`signUnsponsored`).
  const firmado = await (justoAntesDeAbrir ? wallet.signUnsponsored(tx.toXDR(), justoAntesDeAbrir) : wallet.signUnsponsored(tx.toXDR()));
  const { TransactionBuilder } = await import("@stellar/stellar-sdk");
  const leida = TransactionBuilder.fromXDR(firmado, network.networkPassphrase);
  // Un fee-bump quiere decir que Pollar patrocinó igual: no es lo que se pidió.
  if ("innerTransaction" in leida) throw new Error("pollar-patrocino-no-se-quito");
  if (conLaRegla && (!tx.built || toHex(leida.hash()) !== toHex(tx.built.hash()))) {
    console.warn("[tinkazo] co-firma incierta: firmada distinta");
    throw new Error("pollar-pending");
  }
  return leida;
}

/**
 * Arma (cliente, simulación) sin mandar nada todavía. Dos errores de esta etapa
 * se disfrazaban:
 *
 * - "Account not found": el SDK lo dice también cuando la consulta no llegó (un
 *   corte de red). Con Freighter o la cuenta de prueba, que caían en "tu cuenta no
 *   tiene saldo", se le pregunta a la red de verdad (`accountOnRpc`, que ante un
 *   corte lanza): si la cuenta existe, fue un corte pasajero y se arma de nuevo;
 *   si la red no contesta, es un corte. Con Pollar lo resuelve `conCuentaLista`.
 * - Una respuesta que no se entiende (un portal cautivo que devuelve su página,
 *   un error de JSON-RPC sin código conocido): el SDK revienta con un `TypeError`.
 *   Acá todavía no se mandó nada, así que es la red que no contestó bien.
 */
export async function armar<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    const errores = await import("../stellar/errores");
    if (errores.esCuentaInexistente(e)) {
      const [{ activeWallet }, { submitsItself }, { accountOnRpc }] = await Promise.all([
        import("../stellar/wallet-lite"),
        import("../stellar/wallet-pollar"),
        import("../stellar/contract"),
      ]);
      const w = activeWallet();
      if (w?.address && !submitsItself(w)) {
        let existe: boolean;
        try {
          existe = await accountOnRpc(w.address);
        } catch (corte) {
          throw new Error("rpc-sin-respuesta: no se pudo preguntar por la cuenta", { cause: corte });
        }
        if (existe) return await f();
      }
      throw e;
    }
    const raro = e instanceof TypeError || e instanceof SyntaxError || (e !== null && typeof e === "object" && !(e instanceof Error));
    if (raro && errores.errorKey(e) === "unknown") throw new Error(`rpc-sin-respuesta: ${errores.codigoTecnico(e)}`, { cause: e });
    throw e;
  }
}

/**
 * Lo que devolvió Pollar cuando no pudo, y no se sabe si mandó: un corte, su tope
 * de tiempo, un error que no se entiende, `TRY_AGAIN_LATER` (que la red también
 * contesta cuando la transacción ya entró) y `RATE_LIMITED` (demasiados pedidos: puede
 * llegar al preguntar por una transacción que ya se mandó). Lo demás (sin saldo, la
 * secuencia, un código de resultado de la red, una co-firma que no se aprobó) es la
 * respuesta de que no se tomó.
 */
async function pollarNoSabe(e: unknown): Promise<boolean> {
  const { errorKey, esDeRed, textoDelError } = await import("../stellar/errores");
  const clave = errorKey(e);
  return esDeRed(e) || clave === "unknown" || clave === "unconfirmed" || /TRY_AGAIN_LATER|DUPLICATE|RATE_LIMITED/.test(textoDelError(e));
}

/**
 * Algunas wallets firman y envían de una sola vez contra su propio servidor.
 * Ahí no se puede firmar y mandar acá, porque la transacción saldría dos veces:
 * se les entrega el XDR y el resultado se lee de la red, por su hash.
 *
 * Devuelve `null` si la wallet activa no es de ese tipo, y sigue el camino
 * normal de firmar acá y enviar nosotros.
 *
 * Con `intento` (un sello), lo que no se sabe si entró sale como `SelloIncierto`,
 * con el hash de la transacción que se entregó: Pollar la envuelve para pagar la
 * comisión, y el RPC la encuentra igual por ese hash (medido el 21 de octubre de
 * 2026 con el sello patrocinado 93a2c960…).
 *
 * `antesDeMandar` corre con la transacción recién firmada por Pollar y antes de entregársela al portero. Si lanza, no se
 * le entrega nada y sale ese error: es lo que usa el sello para no mandar una ronda que ya no alcanza (`anchor.ts`).
 *
 * `antesDeFirmar` es lo mismo para el camino en que paga Pollar y firma y manda de una vez: corre dentro de la billetera, tras
 * la puerta del premio y antes de firmar, porque la lectura de la red de esa puerta gasta margen de la ronda.
 *
 * `antesDePedirLaFirma` corre justo antes de cada pedido de firma de este camino, después de todas sus esperas de la red (el
 * acceso, quién paga), y otra vez dentro de la billetera, después de las esperas propias de ella (armar su cliente, la puerta
 * del premio, lo permitido). Si lanza, no se pide nada y sale ese error, sin nada en el aire. Lo usa el sorteo que se guarda
 * desde el aviso del sorteo de antes (`draw.ts`): si en ese rato arrancó otro sorteo, nada se abre encima (docs/ux.md,
 * principio 9).
 *
 * Todo error que sale de acá dice si la transacción firmada pudo llegar a la red (`anotarEntrega`): con eso la grabación del
 * sorteo sabe si un envío puede seguir vivo, y no lo infiere de los pasos de la pantalla.
 */
export async function submitElsewhere(tx: TxArmada, onStep: OnStep, sinRedMs: number, intento?: IntentoDeSello, opciones: OpcionesDeEntrega = {}): Promise<{ hash: string; value: unknown } | null> {
  const entrega: Entrega = { algunoPudoQuedar: false, porPollar: false };
  try {
    return await entregar(tx, onStep, sinRedMs, intento, opciones, entrega);
  } catch (e) {
    throw anotarEntrega(e, entrega.algunoPudoQuedar || entrega.porPollar);
  }
}

interface OpcionesDeEntrega {
  pagarConMiCuenta?: boolean;
  yaVolvioAPreguntar?: boolean;
  antesDeMandar?: () => void;
  antesDeFirmar?: () => void;
  antesDePedirLaFirma?: () => void;
  /** Justo antes de que Pollar firme y mande de una vez: un gancho, no un paso de pantalla (lo usa la ficha del sorteo). */
  alMandar?: () => void;
}

/**
 * `antesDePedirLaFirma`, con la marca de si frenó: lo que frenó antes de pedir la firma no mandó nada, aunque la billetera lo
 * devuelva como un error que no conoce (`pollarNoSabe`) o como una co-firma que no se sabe cómo terminó.
 */
function elFrenoDeLaFirma(o: OpcionesDeEntrega): { justoAntes?: () => void; frenado: () => boolean } {
  const antes = o.antesDePedirLaFirma;
  let freno = false;
  if (!antes) return { frenado: () => false };
  return {
    justoAntes: () => {
      try {
        antes();
      } catch (e) {
        freno = true;
        throw e;
      }
    },
    frenado: () => freno,
  };
}

async function entregar(tx: TxArmada, onStep: OnStep, sinRedMs: number, intento: IntentoDeSello | undefined, opciones: OpcionesDeEntrega, entrega: Entrega): Promise<{ hash: string; value: unknown } | null> {
  const [{ activeWallet }, { submitsItself }] = await Promise.all([
    import("../stellar/wallet"),
    import("../stellar/wallet-pollar"),
  ]);
  const wallet = activeWallet();
  if (!submitsItself(wallet)) return null;
  const cobro = await import("../stellar/cobro-oficial");
  // En la red principal con una cuenta de Google o de correo, con o sin banderas (`cobro-oficial.ts`), "pagar con mi
  // cuenta" no existe: Pollar firmaría sin el portero y esa firma le cuesta a Tinkazo sin que nadie la cuente. Se corta
  // acá, antes de pedir ninguna firma.
  if (opciones.pagarConMiCuenta && cobro.redPrincipalConPollar({ billetera: wallet })) throw new (await import("../stellar/patrocinador")).ErrorPortero("cerrado", 0, { detalle: "pago-propio" });
  // Ahí, además, ninguna firma sin el acceso confirmado por el portero: el sello, con sorteos oficiales que alcancen; el
  // sorteo, con el acceso. Vale con o sin el cobro por uso prendido en el build: con él la pantalla ya lo miró antes
  // (`sin-sorteos.ts`) y esto es el candado por si se llega por otro camino; sin él, es lo único entre el botón y la firma.
  // Sin respuesta o sin lo oficial, cerrado. Lanza el no del portero.
  if (cobro.redPrincipalConPollar({ billetera: wallet })) await (await import("../stellar/acceso-oficial")).exigirAcceso(wallet.address, intento ? "sello" : "sorteo", intento?.numWinners);
  // El SDK mira la simulación antes de firmar y lanza si el contrato dijo que no
  // ("Transaction simulation failed: Error(Contract, #5)": la ronda quedó
  // demasiado cerca). Esta wallet recibe el XDR sin pasar por ahí, y
  // `client.seal()` no lanza cuando la simulación falla: devuelve la transacción
  // sin armar, con la comisión base y sin datos de Soroban, que la red rechaza
  // como malformada (`txMALFORMED`, que Pollar cuenta como `txFailed`). Se vio el
  // 19 de octubre de 2026, y es lo que pasaba con una ronda cerca. Leer la
  // simulación acá lanza el error de verdad, igual que con las otras wallets, y
  // `freeze.ts` reintenta con otra ronda.
  void tx.simulationData;
  const propio = tx.built ? toHex(tx.built.hash()) : undefined;
  let venceEn = Number(tx.built?.timeBounds?.maxTime) || Math.floor(Date.now() / 1000) + 300;
  const { server } = await import("../stellar/contract");
  let hash: string;
  let enviar: (() => Promise<RespuestaEnvio>) | undefined;
  /** El no del portero, si lo hubo antes de que nada quedara en el aire: es lo que se le dice a la persona. */
  let rechazoDelPortero: unknown;
  /** El portero dijo 503 y, al volver a preguntar, ahora rige Pollar. */
  let cambioDeDueno = false;
  let topeEnvioMs: number | undefined;
  const freno = elFrenoDeLaFirma(opciones);
  if (opciones.pagarConMiCuenta) {
    // Pollar solo firma (sin patrocinio) y la manda esta capa: la misma transacción las veces que haga
    // falta, con el mismo hash. Un fallo al firmar es antes de mandar nada: no hay nada en el aire.
    let firmada: Firmada;
    freno.justoAntes?.();
    try {
      firmada = await firmarSinPatrocinio(tx, wallet, freno.justoAntes);
    } catch (e) {
      throw anotarEntrega(e, !freno.frenado() && (await esPendiente(e)));
    }
    hash = toHex(firmada.hash());
    venceEn = Number(firmada.timeBounds?.maxTime) || venceEn;
    topeEnvioMs = TOPE_DEL_ENVIO_MS;
    enviar = contarEnvio(entrega, async () => leerEnvio(await server.sendTransaction(firmada as unknown as Parameters<typeof server.sendTransaction>[0])), topeEnvioMs);
  } else {
    // Quién paga lo dice el portero (`patrocinador.ts`). Sin portero configurado, Pollar, como siempre. Con él
    // y sin respuesta, esto lanza antes de pedirle a la persona que firme nada: cerrado ante la duda.
    const patrocinador = await (await import("../stellar/patrocinador")).elegirPatrocinador(wallet.address ?? "", wallet);
    if (patrocinador.firmaAntes) {
      // El portero: Pollar firma sin patrocinio y la transacción firmada va al portero, que la envuelve y paga.
      // Es la misma transacción las veces que haga falta (un reintento no cuenta dos veces: el portero
      // contesta lo mismo para el mismo hash).
      const conVoto = wallet.votaPorContenido?.() === true;
      let firmada: Firmada;
      freno.justoAntes?.();
      try {
        firmada = await firmarSinPatrocinio(tx, wallet, freno.justoAntes);
      } catch (e) {
        if (freno.frenado()) throw anotarEntrega(e, false);
        // Con el voto por contenido, un voto que no se sabe cómo terminó es un sello incierto: antes de armar otro se
        // averigua en la red, con el hash de la armada. Sin el voto a mano, como siempre.
        const pendiente = await esPendiente(e);
        if (intento && conVoto && pendiente) {
          throw anotarEntrega(new (await import("../stellar/envio")).SelloIncierto({ ...intento, ...(propio ? { hash: propio } : {}) }, e), true);
        }
        throw anotarEntrega(e, pendiente);
      }
      // La firma puede haber tardado (el 13 de noviembre de 2026, medio minuto): quien llama mira si todavía vale mandarla.
      // Lo firmado no sale de acá: si no se le entrega al portero, no llega a la red.
      opciones.antesDeMandar?.();
      let propia = toHex(firmada.hash());
      const xdrFirmado = firmada.toXDR();
      venceEn = Number(firmada.timeBounds?.maxTime) || venceEn;
      hash = propia;
      const topeDelPago = (await import("../stellar/patrocinador")).TOPE_PAGO_MS + 5_000;
      topeEnvioMs = topeDelPago;
      const { esErrorDelPortero, AVISO_DE_ESPERA_MS } = await import("../stellar/patrocinador");
      let hablo = false;
      enviar = contarEnvio(entrega, async () => {
        // Si el portero tarda, la persona lo sabe: "Estamos cubriendo la comisión por vos…", en el lugar de los avisos de la red.
        let aviso: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
          aviso = undefined;
          onStep("covering");
          hablo = true;
        }, AVISO_DE_ESPERA_MS);
        try {
          const r = await patrocinador.mandar(xdrFirmado);
          clearTimeout(aviso);
          if (hablo) onStep("sending", r.hash);
          hablo = false;
          // El hash que devuelve es el de la transacción interna: el que se consulta. Si alguna vez difiriera, manda el suyo.
          if (r.hash !== propia) propia = r.hash;
          hash = propia;
          return { status: r.status };
        } catch (e) {
          clearTimeout(aviso);
          if (hablo) onStep("sending", hash);
          hablo = false;
          // Un no del portero (sin cupo, sin fondo, no permitida…) no es un corte: nada quedó en el aire,
          // y repetir el pedido no lo cambia. Se corta acá y se le dice a la persona por qué.
          if (esErrorDelPortero(e) && !e.reintentable) {
            rechazoDelPortero = e;
            // Un 503 puede ser que ya no rija el portero (lo devolvieron a Pollar): antes de decir "no podemos pagar"
            // se vuelve a preguntar, sin la caché. Si ahora rige Pollar, se repite desde la firma, una sola vez.
            if (e.estado === 503 && !opciones.yaVolvioAPreguntar) {
              const p = await import("../stellar/patrocinador");
              p.olvidarElEstado();
              cambioDeDueno = (await p.estadoDelPatrocinio(wallet.address ?? "", { forzar: true })).rige === "pollar";
            }
            // Un 429 o un 503 se dicen antes de mandar nada a la red: son definitivos aunque un envío anterior se haya cortado.
            // Un `recursos` también: el portero contesta así solo si no la mandó, y busca el envío cortado antes de simular.
            return { status: "ERROR", codigo: e.message, ...(e.estado === 429 || e.estado === 503 || e.motivo === "recursos" ? { definitivo: true } : {}) };
          }
          throw e;
        }
      }, topeDelPago);
    } else {
      // Pollar firma y manda en una sola llamada y no emite ningún paso mientras corre: quien marca el sorteo
      // (`grabar-sorteo.ts`) pone su ficha con este gancho, que no es un paso de pantalla, antes de que la transacción pueda estar
      // en la red. Si no salió nada, el error lo dice (`entregado` en `false`) y esa ficha se quita.
      freno.justoAntes?.();
      opciones.alMandar?.();
      try {
        hash = (await (freno.justoAntes ? patrocinador.mandar(tx.toXDR(), opciones.antesDeFirmar, freno.justoAntes) : patrocinador.mandar(tx.toXDR(), opciones.antesDeFirmar))).hash;
      } catch (e) {
        if (freno.frenado()) throw anotarEntrega(e, false);
        // Pollar firma y manda de una vez: si no sabe si la mandó, pudo llegar. Lo demás (la puerta del premio, una firma que
        // no se aprobó, sin saldo, la secuencia) es la respuesta de que no salió.
        const noSabe = await pollarNoSabe(e);
        if (intento && noSabe) throw anotarEntrega(new (await import("../stellar/envio")).SelloIncierto({ ...intento, ...(propio ? { hash: propio } : {}) }, e), true);
        throw anotarEntrega(e, noSabe);
      }
      entrega.porPollar = true;
    }
  }
  onStep("sending", hash);
  // Con Pollar patrocinando, ya la mandó (y a veces ya la vio entrar): solo se pregunta, mientras siga viva.
  const { enviarYConfirmar, SelloIncierto } = await import("../stellar/envio");
  const d = await enviarYConfirmar({ ...(enviar ? { enviar } : {}), ...(topeEnvioMs ? { topeEnvioMs } : {}), consultar: async () => leerConsulta(await server.getTransaction(hash)), venceEn, sinRedMs, alSaturada: avisarSaturacion });
  if (d.estado === "rechazada" && rechazoDelPortero) {
    // Cambió quien rige entre la consulta y el envío: se elige de nuevo y se firma con el patrocinio de Pollar.
    if (cambioDeDueno) return submitElsewhere(tx, onStep, sinRedMs, intento, { ...opciones, yaVolvioAPreguntar: true });
    throw rechazoDelPortero;
  }
  if (d.estado === "entro") {
    let value: unknown;
    try {
      value = await valorNativo(d.valor);
    } catch (sinValor) {
      // Entró y no se pudo leer lo que devolvió: con un sello, nunca "otra ronda" (serían dos).
      if (intento) throw anotarEntrega(new SelloIncierto({ ...intento, hash }, sinValor), true);
      throw anotarEntrega(sinValor, true);
    }
    onStep("confirmed", hash);
    return { hash, value };
  }
  if (d.estado === "sin-respuesta") {
    // Sin respuesta no se sabe nada: pudo llegar, como en `anchor.ts`.
    if (intento) throw anotarEntrega(new SelloIncierto({ ...intento, hash }, d.error), true);
    throw anotarEntrega(Object.assign(new Error("sin-confirmar", { cause: d.error }), { txHash: hash }), true);
  }
  // Con el hash de este intento: si entró y falló, el portero dice con él si el sorteo de ESE intento volvió.
  throw Object.assign(errorDelDesenlace(d), { txHash: hash });
}

/**
 * Averigua si un sello que se cortó entró (`resolverSello`), con la red de
 * testigo: la hora de cierre del último ledger, el contrato y, si se sabe, el
 * hash de su transacción.
 */
export async function resolverSelloEnLaRed(intento: IntentoDeSello, onStep?: OnStep): Promise<Resolucion> {
  const contractId = network.contractId;
  if (!contractId) return { estado: "no-se-sabe", error: new Error("no-contract-on-network") };
  onStep?.("verifying");
  const [{ ultimoLedger, selloDelIntento, sorteoPorNumero }, { server }, { resolverSello, esElDelIntento }, { rpcActual }] = await Promise.all([import("../stellar/seals"), import("../stellar/contract"), import("../stellar/envio"), import("../stellar/rpc-red")]);
  return resolverSello(intento, {
    // El RPC vigente en cada vuelta: si el que se usaba se cae mientras se averigua, la próxima pregunta sale por el otro.
    ultimoLedger: () => ultimoLedger(rpcActual()),
    buscarSello: (i) => selloDelIntento(i, contractId, rpcActual()),
    esDelIntento: async (id, i) => {
      const r = await sorteoPorNumero(id, contractId, rpcActual());
      if (r === null) throw new Error("rpc-sin-respuesta: el sorteo todavía no se ve");
      return esElDelIntento(r, i);
    },
    consultarHash: async (hash) => {
      const c = await server.getTransaction(hash);
      if (c.status !== "SUCCESS") return { status: c.status };
      try {
        return { status: c.status, raffleId: String(unwrap<bigint>(await valorNativo(c.returnValue))) };
      } catch {
        return { status: c.status };
      }
    },
  });
}
