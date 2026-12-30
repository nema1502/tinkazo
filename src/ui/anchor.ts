import { getLang, t } from "../i18n";
import { roundTime } from "../protocol/quicknet";
import { modeNameKey, network, txUrl } from "../stellar/config";
import type { IntentoDeSello, Resolucion } from "../stellar/envio";
import { ahoraEnLaRed, correccionDelReloj, seSabeLaHora } from "../stellar/hora-de-la-red";
import type { TxArmada } from "./envio-sdk";
import { grifoApagado, grifoDisponible, hayAyudaDeFondos } from "../stellar/grifo";
import { conAyudaDeFondos, conCuentaLista, conTope, dormirCancelable, esperarCuenta, esperarHasta } from "./reintento";
import { sinGrabar } from "../ensayo-modo";
import { avisarError } from "../errores/aviso";
import { ElSorteoEsDeUnEvento, esLaTandaDeLaPantalla } from "../sorteo-clave";

export type { IntentoDeSello, Resolucion } from "../stellar/envio";

/** Lo que manda y averigua (`envio.ts`): se baja junto con el SDK, no con la página. */
const envio = (): Promise<typeof import("../stellar/envio")> => import("../stellar/envio");
/** Cómo se habla con el SDK al mandar (`envio-sdk.ts`): igual, recién cuando alguien sella o sortea. */
const sdk = (): Promise<typeof import("./envio-sdk")> => import("./envio-sdk");

/**
 * Sellar y sortear contra el contrato.
 *
 * Cada paso avisa por `onStep` para que la interfaz cuente qué está pasando:
 * una transacción que tarda sin decir nada parece una que se colgó.
 *
 * El SDK vive en un fragmento aparte, así que estas funciones lo cargan con
 * `import()` la primera vez que alguien sella de verdad.
 *
 * Cómo se manda (desde el 21 de octubre de 2026, ver `envio.ts` y la decisión
 * D-17 de docs/architecture.md): con Freighter o la cuenta de prueba se firma una
 * vez y se manda esa misma transacción hasta saber cómo terminó, sin otra ventana
 * de la billetera; con Pollar se le entrega la transacción y se pregunta por su
 * hash. Un sello del que no se sabe si entró sale como `SelloIncierto`, y
 * `freeze.ts` no manda otro sin averiguarlo.
 */

/**
 * Los pasos `preparing` y `funding` solo los ve una cuenta de Pollar (ver
 * `conFondos`): `preparing` es la espera a que la red abra la cuenta, que Pollar
 * crea de fondo después de entrar y tarda unos segundos; `funding`, la carga con
 * el grifo de testnet cuando la comisión no la paga la app. `verifying` es la
 * pregunta de si un sello que se cortó llegó a entrar; `retrying`, la espera
 * antes de volver a probar cuando la red no contestó; `laterRound`, que el sello
 * no quedó grabado y se prueba con una ronda más lejana. `starting` es lo que dice
 * el botón apenas se aprieta, antes que nada ("Preparando el sello…", ver
 * `clienteListo`).
 */
export type AnchorStep = "starting" | "simulating" | "signing" | "sending" | "confirmed" | "funding" | "preparing" | "verifying" | "retrying" | "laterRound" | "covering";

/**
 * `detail` lleva el costo estimado en el paso de firma y el hash de la
 * transacción al confirmar. Antes de firmar, quien paga la comisión tiene que
 * ver cuánto le va a salir. Con una cuenta de Pollar no hay costo que mostrar:
 * quizá la paga la app, y si no, la persona lo sabrá por la ayuda de fondos.
 */
export type OnStep = (step: AnchorStep, detail?: string) => void;

/** Fee de la transacción ya simulada, en XLM, para mostrarlo antes de firmar. */
function feeInXlm(tx: { built?: { fee?: string | number } }): string | undefined {
  const raw = tx.built?.fee;
  if (raw === undefined) return undefined;
  const stroops = Number(raw);
  if (!Number.isFinite(stroops)) return undefined;
  // Es el tope que se firma, no lo que se cobra: la red devuelve lo que no usa.
  return (stroops / 1e7).toLocaleString(getLang() === "en" ? "en-US" : "es-BO", { maximumFractionDigits: 2 }) + " XLM";
}

export interface SealArgs {
  organizer: string;
  listHash: Uint8Array;
  count: number;
  numWinners: number;
  round: number;
  meta: string;
}

export interface SealResult {
  raffleId: bigint;
  txHash: string;
}

export interface DrawResult {
  winners: number[];
  randomness: string;
  txHash: string;
}

const toHex = (b: Uint8Array | ArrayLike<number>): string =>
  [...Array.from(b as ArrayLike<number>)].map((n) => n.toString(16).padStart(2, "0")).join("");

/**
 * El error con que la cadena se niega a grabar en la demo o en el ensayo. No
 * debería verse nunca: `freeze.ts` y `draw.ts` ya no llaman a la cadena ahí.
 * Es la segunda llave, por si algún camino nuevo se olvida de mirar.
 */
export const SIN_GRABAR = "ensayo-sin-grabar";

/** Cómo se sella esta vez. */
export interface OpcionesDeSello {
  /**
   * La comisión la paga la cuenta de la persona, sin el patrocinador (Pollar). Es la salida
   * cuando el sello cuesta más de lo que el patrocinador cubre (`red.ts`). Con Freighter o
   * la cuenta de prueba no cambia nada: ya pagan ellas.
   */
  pagarConMiCuenta?: boolean;
  /**
   * Justo antes de que Pollar firme y mande en una sola llamada, que no emite ningún paso mientras corre. No es un paso de
   * pantalla: lo usa quien marca el sorteo (`marca-del-camino.ts`) para tener su ficha puesta antes de que la transacción
   * pueda estar en la red.
   */
  alMandar?: () => void;
  /**
   * Solo el sorteo: lo último antes de pedir la firma, con la transacción ya armada. Si lanza, no se pide la firma ni se
   * manda nada, y sale ese error. Lo usa el aviso del sorteo de antes (`draw.ts`, por `grabar-sorteo.ts`): si mientras se
   * armaba arrancó otro sorteo, la billetera no se abre encima (docs/ux.md, principio 9).
   */
  antesDeFirmar?: () => void;
}

/**
 * La última firma salió pagando la persona con su cuenta ("sellar con mi cuenta", `red.ts`) y no el patrocinador. Sirve
 * para que, si falta saldo, el mensaje sea el de siempre (cargale XLM) y no "no es por tu cuenta" (`cuentaPatrocinada`).
 */
let pagaLaPersona = false;

/** Registra el sello en el contrato. Exige la firma del organizador. Nunca en la demo ni en el ensayo. */
export function sealOnChain(args: SealArgs, onStep: OnStep, opciones: OpcionesDeSello = {}): Promise<SealResult> {
  if (sinGrabar()) return Promise.reject(new Error(SIN_GRABAR));
  // Un sorteo, un contrato (issue 763): la lista de una tanda de la v3 nunca se sella también en la v2.
  if (esLaTandaDeLaPantalla({ huella: toHex(args.listHash) })) return Promise.reject(new ElSorteoEsDeUnEvento());
  pagaLaPersona = !!opciones.pagarConMiCuenta;
  return conFondos(() => sellar(args, onStep, opciones), onStep);
}

/* ------------------------------------------ lo que el sello necesita antes */

/**
 * Antes de "Armando la transacción…" hay que armar el cliente del contrato
 * (`getClient`), que baja la interfaz del contrato de la red: dos consultas al
 * RPC, una detrás de la otra, y la primera vez la consulta previa de CORS. Medido
 * el 21 de octubre de 2026 en la testnet con la cuenta de prueba, del clic a
 * "Armando la transacción…": de 0,6 a 1,1 s en cinco de ocho sellos, y 5,1, 14,2
 * y 14,2 s en los otros tres, casi todo en una de esas consultas, con el botón
 * apagado y diciendo todavía "Sellar en Stellar". No lo agregó la protección contra sellos
 * duplicados (sin un intento pendiente no consulta nada): la versión de antes de
 * esa protección midió lo mismo.
 *
 * Desde ese día el botón dice "Preparando el sello…" apenas se aprieta
 * (`starting`), el cliente se arma de antemano al abrir la sesión
 * (`precalentarSello`), y `freeze.ts` elige la ronda con el cliente ya armado:
 * con 14 s de espera la ronda quedaba cerca y se pedía otra.
 *
 * Lo que se espera al cliente antes de elegir la ronda. Es `CLIENTE_VIEJO_MS` de
 * contract.ts (no se importa: traería el SDK con la página): pasado ese tiempo,
 * `sellar` pide un cliente nuevo en vez de esperar uno que quedó colgado.
 */
const ESPERA_DEL_CLIENTE_MS = 10_000;

/** Espera a que el cliente del contrato esté armado, hasta `hastaMs`. Nunca tira: si falla, `sellar` lo vuelve a pedir y su error se cuenta como siempre. */
export function clienteListo(hastaMs = ESPERA_DEL_CLIENTE_MS): Promise<void> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<void>((r) => {
    reloj = setTimeout(r, hastaMs);
  });
  const listo = import("../stellar/contract")
    .then((m) => m.getClient())
    .then(
      () => undefined,
      () => undefined,
    );
  return Promise.race([listo, tope]).finally(() => clearTimeout(reloj));
}

/**
 * Con una sesión abierta lo próximo es sellar: el cliente del contrato y lo que
 * usa el sello se bajan antes, con la página quieta (lo llama `wallet-ui.ts`). Así
 * el botón pasa enseguida a "Armando la transacción…". Nunca tira.
 */
export function precalentarSello(): void {
  void clienteListo();
  for (const m of [import("./sello-seguro"), sdk(), envio(), import("../stellar/errores")]) m.catch(() => undefined);
}

/* ------------------------------------------------- cuánto vive cada envío */

/**
 * Segundos de más para la ronda cuando hay que aprobar a mano en una billetera.
 *
 * El contrato no acepta un sello cuya ronda nazca a menos de 30 segundos del
 * ledger. Con 45 de margen y la cuenta que firma sola (Pollar, la de prueba)
 * sobra; con Freighter, entre que aparece la ventana y la persona la aprueba
 * pasan diez, veinte segundos, y el sello entraba tarde y fallaba, con la
 * comisión cobrada y otra ventana para aprobar. Con 45 más, la persona tiene
 * casi un minuto para leer y aprobar.
 */
export const MARGEN_PARA_APROBAR_S = 45;

/** La billetera activa pide aprobar cada operación a mano (Freighter): Pollar y la cuenta de prueba firman solas. */
async function apruebaAMano(): Promise<boolean> {
  const [{ activeWallet }, { submitsItself }] = await Promise.all([import("../stellar/wallet-lite"), import("../stellar/wallet-pollar")]);
  const w = activeWallet();
  return !!w && w.kind === "external" && !submitsItself(w);
}

/** Lo que se suma al margen de la ronda al sellar: 45 s con Freighter, nada con las demás. */
export async function margenParaAprobar(): Promise<number> {
  return (await apruebaAMano()) ? MARGEN_PARA_APROBAR_S : 0;
}

/**
 * La comisión de este sello la va a pagar el portero del patrocinio (`workers/patrocinio`): la cuenta
 * manda sola (Pollar), la persona no eligió pagar con su cuenta y el portero dice que rige él. Es lo
 * mismo que decide `submitElsewhere` al mandar (`elegirPatrocinador`), preguntado antes de elegir la
 * ronda: ese camino tarda más y la ronda nace con más margen (`MARGEN_CON_PORTERO_S`). Se decide
 * con quién regía la última vez que contestó `/cupo` para esta cuenta (`ultimoQueRigio`), que el
 * chequeo de la red pregunta con la página quieta: el toque no le pregunta nunca (#576). No importa
 * hace cuánto se supo: quien paga de verdad lo vuelve a decidir `elegirPatrocinador` al mandar, y
 * esto mueve solo el margen. Si cambió en el medio, una ronda que quede cerca se reintenta más lejos
 * (`sello-seguro.ts`). Si todavía no se le preguntó nunca por esta cuenta (un toque muy rápido, o un
 * chequeo que no pudo correr) y hay portero, el margen largo: de más son unos segundos de espera, y de
 * menos, un sello que entra tarde y falla. Ante un error, no: queda el margen de siempre.
 */
export async function pagaElPortero(
  opciones: OpcionesDeSello = {},
  saber: (g: string) => Promise<{ rige: string } | null> = async (g) => {
    const p = await import("../stellar/patrocinador");
    return p.ultimoQueRigio(g) ?? (p.urlDelPortero() ? { rige: "portero" } : null);
  },
): Promise<boolean> {
  if (opciones.pagarConMiCuenta) return false;
  try {
    const [{ activeWallet }, { submitsItself }] = await Promise.all([import("../stellar/wallet-lite"), import("../stellar/wallet-pollar")]);
    const w = activeWallet();
    if (!w || !submitsItself(w) || !w.address) return false;
    return (await saber(w.address))?.rige === "portero";
  } catch {
    return false;
  }
}

/**
 * Cuánto vale el sello (`timeoutInSeconds`): hasta 15 segundos después de que el
 * contrato ya no lo aceptaría (`round_time - 30`). Más tarde no tiene sentido:
 * entraría al ledger y fallaría, con la comisión cobrada. Así la red lo descarta
 * gratis y "venció" llega antes. Antes valía cinco minutos.
 *
 * El SDK fija el vencimiento al firmar (Freighter: cuando aparece la ventana), así
 * que con aprobación a mano queda un poco más tarde, nunca antes.
 *
 * Se resta el reloj del aparato y no la hora de la red (`hora-de-la-red.ts`): el SDK le suma ese mismo reloj, así que el
 * vencimiento cae donde tiene que caer aunque atrase. Si adelanta no alcanza (no hay vidas negativas) y lo corrige
 * `vencerEnHora`.
 */
export function vidaDelSello(round: number, ahoraS = Date.now() / 1000): number {
  return Math.max(20, Math.round(roundTime(round) - 15 - ahoraS));
}

/**
 * Cuánto vale el sorteo: un minuto si la cuenta firma sola, tres si hay que
 * aprobar a mano. Un sorteo que entra tarde no hace daño (el contrato acepta uno
 * solo y el resultado es el mismo), pero la sala está mirando: más que eso es
 * una ventana abierta de más.
 */
async function vidaDelSorteo(): Promise<number> {
  return (await apruebaAMano()) ? 180 : 60;
}

/** Lo mismo para el SDK, que cuenta desde el reloj del aparato: si atrasa, la diferencia va sumada, o la red la daba por vencida. */
const vidaEnEsteReloj = (vidaS: number): number => Math.ceil(vidaS + Math.max(0, correccionDelReloj()));

/** Con el reloj adelantado, el vencimiento que puso el SDK queda lejos: se pone en la hora de la red. Con el reloj bien, nada. */
async function vencerEnHora(tx: TxArmada, hastaS: number): Promise<void> {
  if (correccionDelReloj() < 0) await (await sdk()).ponerVencimiento(tx, hastaS);
}

/**
 * Después de aprobar, cuántos segundos tienen que faltar para que valga la pena
 * mandar el sello: 30 que pide el contrato más lo que tarda en entrar. Con
 * menos, entraría y fallaría: mejor no mandarlo y pedir otra ronda.
 */
const MARGEN_AL_MANDAR_S = 35;

/**
 * Lo mismo cuando paga el portero (`MARGEN_CON_PORTERO_S`): recién firmada por Pollar y antes de entregársela al portero,
 * cuántos segundos tienen que faltar para que nazca la ronda. Son los 30 que pide el contrato, lo que tarda el portero en
 * revisarla, simularla y mandarla, y lo que tarda en entrar a un ledger. Con menos no se le entrega: no queda nada en la
 * cadena, no se gasta ningún sorteo oficial y `freeze.ts` prueba con otra ronda.
 *
 * Se vio el 13 de noviembre de 2026 en la red principal: la firma de Pollar llegó medio minuto después de pedirla, el
 * portero la mandó con 31 s por delante, entró a un ledger con 25 y el contrato la rechazó (`RoundTooSoon`). El portero
 * cuenta como gastado el sorteo oficial de un sello que entró a un ledger aunque haya fallado, y la cuenta tenía uno solo.
 * Del portero al ledger pasaron 6,5 s esa noche y 2,4 esa mañana: con 45 sobra.
 */
export const MARGEN_AL_ENTREGAR_AL_PORTERO_S = 45;

/**
 * Cuánto se espera, ya mandada la transacción, sin poder hablar con la red antes
 * de decir que no se sabe. Con el sello, después viene la pregunta de si entró
 * (otro tanto como mucho): medido el 21 de octubre de 2026 en la testnet, con la
 * red cortada justo después de mandar, eran 69 segundos hasta el mensaje con 30
 * y 30; con 20 y 20, unos 45. Con el sorteo la sala está mirando, y `draw.ts`
 * vuelve a probar (es seguro): 15.
 */
const SIN_RED_SELLO_MS = 20_000;
const SIN_RED_SORTEO_MS = 15_000;

/**
 * Cuántos segundos tienen que faltar para que nazca la ronda al empezar a armar
 * el sello.
 *
 * El contrato rechaza (`RoundTooSoon`, #5) una ronda que nazca a menos de 30 s de
 * cuando la transacción entra a un ledger. `freeze.ts` elige la ronda con 45 s de margen al
 * hacer clic (65 si la comisión la paga el portero, `MARGEN_CON_PORTERO_S`), y de ahí salen unos
 * segundos para simular, firmar y entrar. Si antes se esperó a que Pollar abriera la cuenta, el
 * margen se come: la simulación todavía pasa (mira el último ledger, unos segundos atrás) y la
 * transacción entra al ledger y falla. Se vio el 20 de octubre de 2026 con una
 * cuenta nueva: costó una comisión y unos veinte segundos. Con menos de esto se
 * pide otra ronda antes de mandar nada.
 */
const MARGEN_DE_RONDA_S = 40;

/**
 * La ronda ya no alcanza. Es el mismo caso que el contrato rechaza con `RoundTooSoon`
 * (#5), y por eso lleva ese texto: `selloSinGrabar` lo reconoce y `freeze.ts` reintenta
 * con una ronda nueva, sin que haya quedado nada en la cadena; si fuera lo último que
 * pasa, `errorKey` lo cuenta como "esa ronda está demasiado cerca".
 */
class RondaMuyCerca extends Error {
  constructor(faltan: number) {
    super(`la ronda quedó cerca antes de mandar el sello (faltan ${Math.max(0, Math.round(faltan))} s): Error(Contract, #5)`);
    this.name = "RondaMuyCerca";
  }
}

/**
 * Un intento de sellar usa un solo RPC de principio a fin (`rpc-red.ts`): si falla
 * porque el RPC no sirve (se cortó, tardó, 429, 5xx), el próximo intento sale por
 * el otro. Un sello incierto cuenta por su causa: lo que se averigua después lo
 * hace `resolverSelloEnLaRed`, que lee del vigente.
 */
async function conUnSoloRpc<T>(hacer: () => Promise<T>): Promise<T> {
  const { rpcRed } = await import("../stellar/rpc-red");
  const rpc = rpcRed();
  const soltar = rpc.fijar();
  try {
    return await hacer();
  } catch (e) {
    const x = e as { name?: unknown; cause?: unknown } | null;
    rpc.fallo(x?.name === "SelloIncierto" ? x.cause : e);
    throw e;
  } finally {
    soltar();
  }
}

function sellar(args: SealArgs, onStep: OnStep, opciones: OpcionesDeSello): Promise<SealResult> {
  costoDelUltimoSello = null;
  return conUnSoloRpc(() => sellarEnUnRpc(args, onStep, opciones)).catch(comoCostoAlto);
}

/**
 * Si al sellar rige el tope del portero (#716): la cuenta no paga por sí misma, la red trae ese tope (Prueba) y paga el
 * portero. En Oficial no se le pregunta nada: no tiene tope propio en la app, y la consulta sería en pleno sello.
 */
export async function conElTopeDelPorteroAlSellar(
  mandaSola: boolean,
  opciones: OpcionesDeSello,
  consultar: (g: string) => Promise<{ rige: string }> = async (g) => (await import("../stellar/patrocinador")).estadoDelPatrocinio(g),
): Promise<boolean> {
  if (!mandaSola) return false;
  const { topeDelPorteroXlm } = await import("../stellar/chequeo-red");
  if (topeDelPorteroXlm(network.name) === null) return false;
  // Acá sí se pregunta: decide si el sello sale, y lo que conteste lo usa enseguida quien lo manda (`elegirPatrocinador`), sin otra pregunta.
  return pagaElPortero(opciones, consultar);
}

/** Lo que costaba el último sello que se revisó (`revisarCosto`), en XLM: con él se dice el costo alto que avisa el portero. */
let costoDelUltimoSello: number | null = null;

/**
 * Si el portero igual dijo que el sello cuesta más de lo que paga (el costo subió entre la simulación y la entrega, #716), es
 * el costo alto de siempre, con su caja y sus salidas, y no "la red ocupada", que volviendo a probar no se arregla. Solo en
 * Prueba (`costoAltoDelPortero`): en Oficial el error sigue como siempre.
 */
async function comoCostoAlto(e: unknown): Promise<never> {
  const caro = await import("../stellar/chequeo-red").then((m) => m.costoAltoDelPortero(e, network.name, costoDelUltimoSello)).catch(() => null);
  throw caro ?? e;
}

/**
 * El costo de la simulación de verdad (`tx.built.fee`, lo que se firmaría), antes de
 * firmar o de entregárselo a Pollar. Si el sello lo paga el patrocinador y cuesta más de
 * lo que cubre (la oferta del fee-bump, unas 3 veces el costo, pasa el tope de Pollar), se
 * corta acá, antes de mandar nada: no se gastó ni se grabó nada, y la pantalla ofrece
 * el camino del caso 1 (`red.ts`). Antes el rechazo de Pollar llegaba como error genérico,
 * después de la espera.
 */
async function revisarCosto(tx: TxArmada, opciones: OpcionesDeSello): Promise<void> {
  const stroops = Number(tx.built?.fee);
  if (!Number.isFinite(stroops)) return;
  const costoXlm = stroops / 1e7;
  costoDelUltimoSello = costoXlm;
  const [{ mandaSola }, { CostoAlto, nivelDelCosto, rojoDelPatrocinio }, { anotar }] = await Promise.all([quienFirma(), import("../stellar/chequeo-red"), import("../stellar/registro-red")]);
  // Con el portero, en Prueba, su tope (#716): por encima, el portero diría que no después de firmar.
  const conPortero = await conElTopeDelPorteroAlSellar(mandaSola, opciones);
  let nivel = nivelDelCosto(costoXlm, mandaSola ? "patrocinado" : "propio", network.name, conPortero);
  // Una noche cara en Oficial: solo ahí se mira si el evento es de una empresa que lo pagó, con lo mismo que ya se sabe de la cuenta.
  const pagado = mandaSola && nivel === "rojo" && !conPortero && (await import("../stellar/evento-pagado").then((m) => m.pagaUnEventoDeEmpresa((saber) => pagaElPortero(opciones, saber))).catch(() => false));
  if (pagado) nivel = nivelDelCosto(costoXlm, "patrocinado", network.name, true, true);
  anotar({ red: network.name, paso: "sellar", nivel, costoXlm, umbralXlm: rojoDelPatrocinio(network.name, conPortero || pagado, pagado), ...(opciones.pagarConMiCuenta ? { accion: "pagar-con-mi-cuenta" } : {}) });
  if (mandaSola && !opciones.pagarConMiCuenta && nivel === "rojo") throw new CostoAlto(costoXlm);
}

async function sellarEnUnRpc(args: SealArgs, onStep: OnStep, opciones: OpcionesDeSello): Promise<SealResult> {
  const [{ getClient }, { armar, submitElsewhere, firmarYConfirmar, valorNativo, errorDelDesenlace }] = await Promise.all([import("../stellar/contract"), sdk()]);
  const client = await armar(() => getClient());
  const faltan = roundTime(args.round) - ahoraEnLaRed();
  if (faltan < MARGEN_DE_RONDA_S) throw new RondaMuyCerca(faltan);
  onStep("simulating");
  const tx: TxArmada = await armar(() =>
    client.seal(
      {
        organizer: args.organizer,
        list_hash: args.listHash as unknown as Buffer,
        count: args.count,
        num_winners: args.numWinners,
        round: BigInt(args.round),
        meta: args.meta.slice(0, 160),
      },
      { timeoutInSeconds: vidaDelSello(args.round) },
    ),
  );
  await vencerEnHora(tx, roundTime(args.round) - 15);
  // Con el costo de la simulación de verdad, antes de firmar nada.
  await revisarCosto(tx, opciones);
  onStep("signing", await costoVisible(tx));
  // Desde acá, lo que se manda puede entrar: si no se sabe cómo terminó, es un `SelloIncierto`.
  const intento: IntentoDeSello = {
    organizer: args.organizer,
    listHash: toHex(args.listHash),
    round: args.round,
    count: args.count,
    numWinners: args.numWinners,
    meta: args.meta.slice(0, 160),
    desde: Math.floor(ahoraEnLaRed()),
  };

  const delegated = await submitElsewhere(tx, onStep, SIN_RED_SELLO_MS, intento, {
    pagarConMiCuenta: !!opciones.pagarConMiCuenta,
    // Recién firmada por Pollar, que puede tardar: si la ronda ya no alcanza para pasar por el portero, no se le entrega.
    // Entraría a un ledger y fallaría, y el sorteo oficial quedaría gastado.
    antesDeMandar: () => {
      const quedan = roundTime(args.round) - ahoraEnLaRed();
      if (quedan < MARGEN_AL_ENTREGAR_AL_PORTERO_S) throw new RondaMuyCerca(quedan);
    },
    // Con Pollar pagando, la puerta del premio lee la red justo antes de firmar y gasta margen: se vuelve a mirar después.
    antesDeFirmar: () => {
      const quedan = roundTime(args.round) - ahoraEnLaRed();
      if (quedan < MARGEN_AL_MANDAR_S) throw new RondaMuyCerca(quedan);
    },
  });
  if (delegated) {
    return { raffleId: unwrap<bigint>(delegated.value), txHash: delegated.hash };
  }

  const { hash, desenlace } = await firmarYConfirmar(tx, onStep, SIN_RED_SELLO_MS, () => {
    // Recién aprobado (con Freighter puede haber pasado un rato): si la ronda ya
    // no alcanza, no se manda. Entraría y fallaría, con la comisión cobrada.
    const quedan = roundTime(args.round) - ahoraEnLaRed();
    if (quedan < MARGEN_AL_MANDAR_S) throw new RondaMuyCerca(quedan);
  });
  if (desenlace.estado === "entro") {
    let raffleId: bigint;
    try {
      raffleId = unwrap<bigint>(await valorNativo(desenlace.valor));
    } catch (sinValor) {
      // Entró, y no se pudo leer el número que devolvió: no es una falla que se
      // arregle con otra ronda (eso dejaría dos sellos). El número lo dice el contrato.
      throw new (await envio()).SelloIncierto({ ...intento, hash }, sinValor);
    }
    onStep("confirmed", hash);
    return { raffleId, txHash: hash };
  }
  if (desenlace.estado === "sin-respuesta") throw new (await envio()).SelloIncierto({ ...intento, hash }, desenlace.error);
  throw errorDelDesenlace(desenlace);
}

/**
 * El costo que se le muestra a quien firma. Con una cuenta de Pollar no se
 * muestra: puede que la comisión la pague la app y entonces es cero, y un
 * número que quizá paga otro asusta a quien solo quiere sortear. Con las demás
 * wallets es el de siempre, porque ahí lo paga quien firma.
 */
async function costoVisible(tx: Parameters<typeof feeInXlm>[0]): Promise<string | undefined> {
  // Justo antes del paso de firmar: de quién firma dependen el costo y cómo se dice el paso.
  const { mandaSola } = await quienFirma();
  return mandaSola ? undefined : feeInXlm(tx);
}

/**
 * La cuenta que sella o sortea firma sin abrir ninguna ventana.
 *
 * "Aprobá la operación en tu billetera…" solo tiene sentido si se abre una
 * billetera para aprobar: Freighter. La cuenta de prueba firma en el navegador
 * y Pollar firma y manda desde su servidor, sin ninguna ventana; con ellas la
 * pantalla decía "Aprobá…" y "Comisión de la red: hasta 0,81 XLM" durante unos
 * doce segundos, y la persona buscaba una ventana que no existía (buscador de
 * detalles, D05; medido el 21 de octubre de 2026 con la cuenta de prueba: de
 * los 2,7 a los 9,4 s del sello). Con ellas, el paso de firmar se dice como lo
 * que es, "Mandando a la red…", sin el costo ni la palabra XLM (docs/ux.md,
 * §7). Con Freighter sigue igual, con la comisión, que paga quien aprueba.
 *
 * Los pasos (`AnchorStep`) no cambian: cambia cómo se dicen (`stepLabel`,
 * `showTxStatus`). Hasta saber qué cuenta es, se supone Freighter: decir
 * "Aprobá" de más confunde menos que no decirlo con una ventana esperando.
 */
let firmaSinVentana = false;

/**
 * Mira qué cuenta va a firmar y lo anota (`firmaSinVentana`). Lo llama
 * `costoVisible`, justo antes del paso de firmar. Devuelve si es de las que
 * firman y mandan solas (Pollar), que no muestran la comisión.
 */
export async function quienFirma(): Promise<{ mandaSola: boolean }> {
  const [{ activeWallet }, { submitsItself }] = await Promise.all([
    import("../stellar/wallet-lite"),
    import("../stellar/wallet-pollar"),
  ]);
  const w = activeWallet();
  const mandaSola = submitsItself(w);
  firmaSinVentana = !!w && (w.kind === "guest" || mandaSola);
  return { mandaSola };
}

/** Cuándo se le pidió fondos al grifo a cada cuenta, para no insistir. */
const grifoPedido = new Map<string, number>();
const ENTRE_PEDIDOS_MS = 90_000;
/**
 * Lo que se espera la carga del grifo antes de seguir con el último recurso. Con una cuenta que ya existe la carga va por
 * una cuenta puente (el grifo dos veces, Horizon y el pago): 20 s no alcanzaban.
 */
export const TOPE_DE_LA_CARGA_MS = 45_000;

/**
 * Sellar y sortear con una cuenta de Pollar no debe trabar a nadie.
 *
 * Primero, que la cuenta exista. Pollar la abre en la red de fondo después de
 * entrar y tarda de 5 a 62 segundos: antes de simular se espera a que aparezca
 * (hasta 90 s, con la línea "Preparando tu cuenta…") y nunca se la confunde con
 * una cuenta sin saldo. Si pasan los 90 segundos, se le dice que todavía no está
 * lista y que pruebe de nuevo.
 *
 * Después se intenta como siempre. Si Pollar paga la comisión por la app (con la
 * regla de contrato de su panel prendida) no pasa nada más. Si no la paga y la
 * red dice que la cuenta no tiene con qué, en testnet se la carga sola con el
 * grifo y se reintenta una vez, con una línea de estado y sin que la persona
 * toque nada. Lo que no se puede resolver solo avisa con el evento
 * `tinkazo:sin-fondos` y la pantalla muestra la caja de fondos como último
 * recurso, pero solo en testnet y con el grifo prendido: en mainnet no hay grifo
 * y la persona ve el error de falta de saldo, tal cual.
 *
 * Con otra wallet no cambia nada.
 *
 * `frenar` es el `antesDeFirmar` de quien graba el sorteo: se mira antes de decir que se prepara la cuenta y antes de la caja
 * de fondos. Si lanza, no se carga nada ni sale nada, y sale ese error. La carga y sus esperas pueden durar varios segundos,
 * y en ese rato pudo arrancar otro sorteo: nada de esto sale encima (docs/ux.md, principio 9).
 */
async function conFondos<T>(intento: () => Promise<T>, onStep: OnStep, frenar?: () => void): Promise<T> {
  const [w, { submitsItself }, contrato] = await Promise.all([
    import("../stellar/wallet-lite"),
    import("../stellar/wallet-pollar"),
    import("../stellar/contract"),
  ]);
  const wallet = w.activeWallet();
  const address = wallet?.address ?? "";
  const esPollar = submitsItself(wallet);
  // Si la persona cierra la sesión o cambia de cuenta mientras se espera, se deja de esperar.
  const sesion = esPollar ? cancelarSiCambiaLaSesion(address) : null;
  // El sorteo reintenta varias veces y cada una pasaría por acá: un pedido al
  // grifo cada tanto alcanza, más no cambia nada.
  const reciente = Date.now() - (grifoPedido.get(address) ?? 0) < ENTRE_PEDIDOS_MS;
  /** Hasta dónde tiene que subir el saldo para volver a intentar: lo dice la carga, con lo que cuesta lo que se manda. */
  let hastaXlm = Number.POSITIVE_INFINITY;
  const cuentaLista = (): Promise<T> =>
    conCuentaLista(intento, {
      esPollar,
      esperar: (hastaMs) =>
        esperarCuenta({
          existe: () => contrato.accountOnRpc(address),
          alEsperar: () => onStep("preparing"),
          hastaMs,
          ...(sesion ? { signal: sesion.signal } : {}),
        }),
      noExiste: contrato.esCuentaInexistente,
      respirar: (ms) => dormirCancelable(ms, sesion?.signal),
    });
  try {
    return await conAyudaDeFondos(cuentaLista, {
      esPollar,
      // Con `?grifo=0` no hay grifo aunque sea testnet: la persona ve el error tal cual.
      hayGrifo: grifoDisponible() && !reciente,
      sinSaldo: contrato.esSinSaldo,
      avisar: () => {
        frenar?.();
        console.warn("[tinkazo] la cuenta no tiene con qué pagar la comisión: se la carga con el grifo y se reintenta una vez");
        onStep("funding");
      },
      cargar: async () => {
        grifoPedido.set(address, Date.now());
        // Por el mismo registro que la carga de antes del toque (`saldo-de-prueba.ts`): si hay
        // una en curso se espera esa, y con una en camino no se manda otra.
        // Con tope: el grifo a veces no contesta, y el sellado no puede quedarse
        // esperándolo para siempre. Si no llega, se sigue con el último recurso.
        // Alcanza para la carga de una cuenta que ya existe, que pasa por una
        // cuenta puente (`recarga-de-prueba.ts`): dos pedidos al grifo y un pago.
        hastaXlm = await conTope(import("./saldo-de-prueba").then((s) => s.cargarEnElRescate(address, costoDelUltimoSello)), TOPE_DE_LA_CARGA_MS, "friendbot-timeout");
      },
      esperar: async () => {
        // La carga ya salió, pero el saldo puede tardar un instante en verse. Y un
        // respiro más: el RPC, que es el que simula, puede ir un poco atrás de
        // Horizon, que es al que se le pregunta. Se sigue apenas el saldo subió lo que hacía falta.
        const visto = await esperarHasta(async () => (await w.xlmBalance(address)) >= hastaXlm, { cadaMs: 700, hastaMs: 10_000 });
        if (visto) await new Promise((r) => setTimeout(r, 800));
      },
      sinRecurso: () => {
        // La caja de fondos de último recurso es la del grifo: en mainnet no existe
        // (quien entra con Google o con un correo nunca ve una caja que le pide
        // XLM), y con `?grifo=0` quien prueba quiere ver el error y nada más.
        if (!hayAyudaDeFondos(network.name, grifoApagado)) return;
        frenar?.();
        if (typeof document !== "undefined") document.dispatchEvent(new CustomEvent("tinkazo:sin-fondos", { detail: { address } }));
      },
    });
  } finally {
    sesion?.soltar();
  }
}

/**
 * Un `AbortSignal` que se dispara cuando la sesión deja de ser de `address`: se
 * cerró, o se entró con otra cuenta. La pantalla avisa cada vez que se repinta
 * con `tinkazo:sesion` (y lo hace también al cambiar de idioma, con la misma
 * cuenta: ahí no se cancela nada).
 */
function cancelarSiCambiaLaSesion(address: string): { signal: AbortSignal; soltar: () => void } {
  const control = new AbortController();
  if (typeof document === "undefined" || typeof document.addEventListener !== "function") {
    return { signal: control.signal, soltar: () => undefined };
  }
  const alCambiar = (e: Event): void => {
    if ((e as CustomEvent<string | null>).detail !== address) control.abort();
  };
  document.addEventListener("tinkazo:sesion", alCambiar);
  return { signal: control.signal, soltar: () => document.removeEventListener("tinkazo:sesion", alCambiar) };
}

/**
 * Finaliza el sorteo en el contrato con la firma de la ronda. No exige
 * autorización del organizador: cualquiera puede hacerlo una vez que la ronda
 * existe, así que el organizador no puede retener un resultado que no le gusta.
 *
 * Reintentarlo siempre es seguro: el contrato acepta un solo sorteo por sello
 * (`AlreadyDrawn`) y el resultado no depende de quién ni cuándo lo manda. Los
 * reintentos los hace `draw.ts`, que antes de cada uno mira si ya está.
 *
 * Cada error dice si la transacción pudo llegar a la red (`entregado`, ver
 * `anotarEntrega` en `envio-sdk.ts`). Lo que falla antes de llegar al envío (la
 * cuenta, la simulación, el costo) no mandó nada. Desde el envío, lo anota
 * quien manda.
 */
export function drawOnChain(
  raffleId: bigint,
  signature96: Uint8Array,
  onStep: OnStep,
  opciones: OpcionesDeSello = {},
): Promise<DrawResult> {
  if (sinGrabar()) return Promise.reject(new Error(SIN_GRABAR));
  // Un sorteo, un contrato (issue 763): la sala de un evento de la v3 no es un sorteo de la v2. Uno anterior de la v2 se graba igual.
  if (esLaTandaDeLaPantalla({ numero: raffleId })) return Promise.reject(new ElSorteoEsDeUnEvento());
  pagaLaPersona = !!opciones.pagarConMiCuenta;
  const envio = { empezo: false };
  return conFondos(() => sortear(raffleId, signature96, onStep, opciones, envio), onStep, opciones.antesDeFirmar).catch(async (e: unknown) => {
    if (!envio.empezo) {
      try {
        (await sdk()).anotarEntrega(e, false);
      } catch {
        /* sin el módulo, el error queda sin el dato y cuenta como entregado */
      }
    }
    throw e;
  });
}

function sortear(raffleId: bigint, signature96: Uint8Array, onStep: OnStep, opciones: OpcionesDeSello, envio: { empezo: boolean }): Promise<DrawResult> {
  return conUnSoloRpc(() => sortearEnUnRpc(raffleId, signature96, onStep, opciones, envio));
}

async function sortearEnUnRpc(raffleId: bigint, signature96: Uint8Array, onStep: OnStep, opciones: OpcionesDeSello, envio: { empezo: boolean }): Promise<DrawResult> {
  const [{ getClient }, { armar, submitElsewhere, firmarYConfirmar, valorNativo, errorDelDesenlace, anotarEntrega }] = await Promise.all([import("../stellar/contract"), sdk()]);
  const client = await armar(() => getClient());
  onStep("simulating");
  const vida = await vidaDelSorteo();
  const tx: TxArmada = await armar(() =>
    client.draw(
      {
        raffle_id: raffleId,
        signature: signature96 as unknown as Buffer,
      },
      { timeoutInSeconds: vidaEnEsteReloj(vida) },
    ),
  );
  await vencerEnHora(tx, ahoraEnLaRed() + vida);
  const costo = await costoVisible(tx);
  // Quien graba lo puede frenar acá, después de cada espera y antes de la firma (`antesDeFirmar`).
  opciones.antesDeFirmar?.();
  onStep("signing", costo);

  // Desde acá, lo que falla lo anota quien manda: si la transacción pudo llegar a la red o no.
  envio.empezo = true;
  // Entre acá y la firma todavía hay esperas (el acceso, quién paga, cargar la billetera): quien graba lo vuelve a mirar justo
  // antes de cada pedido de firma, también con la billetera propia.
  const delegated = await submitElsewhere(tx, onStep, SIN_RED_SORTEO_MS, undefined, {
    pagarConMiCuenta: !!opciones.pagarConMiCuenta,
    ...(opciones.alMandar ? { alMandar: opciones.alMandar } : {}),
    ...(opciones.antesDeFirmar ? { antesDePedirLaFirma: opciones.antesDeFirmar } : {}),
  });
  if (delegated) {
    const d = unwrap<{ winners: number[]; randomness: Uint8Array }>(delegated.value);
    return { winners: [...d.winners], randomness: toHex(d.randomness), txHash: delegated.hash };
  }
  try {
    opciones.antesDeFirmar?.();
  } catch (e) {
    throw anotarEntrega(e, false);
  }

  const { hash, desenlace } = await firmarYConfirmar(tx, onStep, SIN_RED_SORTEO_MS, undefined, opciones.antesDeFirmar);
  if (desenlace.estado === "entro") {
    const draw = unwrap<{ winners: number[]; randomness: Uint8Array }>(await valorNativo(desenlace.valor));
    onStep("confirmed", hash);
    return { winners: [...draw.winners], randomness: toHex(draw.randomness), txHash: hash };
  }
  // Con el hash, para "Ver detalle": es lo que sirve para buscarla en el explorador.
  if (desenlace.estado === "sin-respuesta") throw anotarEntrega(Object.assign(new Error("sin-confirmar", { cause: desenlace.error }), { txHash: hash }), true);
  throw errorDelDesenlace(desenlace);
}

/**
 * Averigua si un sello que se cortó entró (`resolverSello`), con la red de
 * testigo: la hora de cierre del último ledger, el contrato y, si se sabe, el
 * hash de su transacción.
 */
export async function resolverSelloEnLaRed(intento: IntentoDeSello, onStep?: OnStep): Promise<Resolucion> {
  return (await sdk()).resolverSelloEnLaRed(intento, onStep);
}

/** Lee un sorteo ya registrado. Sirve para reanudar y para `AlreadyDrawn`. */
export async function readDraw(
  raffleId: bigint,
): Promise<{ winners: number[]; randomness: string } | null> {
  const { getClient } = await import("../stellar/contract");
  const client = await getClient();
  const res = await client.get_draw({ raffle_id: raffleId });
  const d = res.result;
  if (!d) return null;
  return { winners: [...d.winners], randomness: toHex(d.randomness as unknown as Uint8Array) };
}

/**
 * Un vacío puede ser estado archivado, no inexistencia. Solo un número todavía
 * no asignado por el contador del mismo contrato confirma que nunca existió.
 */
export async function existenciaDelSorteo(raffleId: bigint): Promise<"ausente" | "existe" | "desconocida"> {
  try {
    const { getClient } = await import("../stellar/contract");
    const client = await getClient();
    if ((await client.get_raffle({ raffle_id: raffleId })).result) return "existe";
    const siguiente = (await client.next_id()).result;
    return typeof siguiente === "bigint" && siguiente > 0n && raffleId >= siguiente ? "ausente" : "desconocida";
  } catch {
    return "desconocida";
  }
}

/** Los métodos que devuelven `Result` traen un envoltorio con `unwrap`. */
function unwrap<T>(value: unknown): T {
  if (value && typeof value === "object" && "unwrap" in value) {
    return (value as { unwrap(): T }).unwrap();
  }
  return value as T;
}

/* --------------------------------------------------------------- interfaz */

/** La clave de cada paso. Firmar se dice según quién firma (ver `quienFirma`). */
const CLAVE_DEL_PASO: Record<Exclude<AnchorStep, "signing">, string> = {
  starting: "txStarting",
  simulating: "txSimulating",
  sending: "txSending",
  confirmed: "txConfirmed",
  funding: "txFunding",
  preparing: "txPreparing",
  verifying: "txVerifying",
  retrying: "txRetrying",
  laterRound: "txOtraRonda",
  covering: "txCubriendo",
};

/**
 * Texto de cada paso, para el botón y la línea de estado. Armar es "Armando el
 * sello…" o "Armando el sorteo…": hasta el 22 de octubre de 2026 era "Armando la
 * transacción…" en los dos, una de las palabras que frenaban a quien sorteaba
 * por primera vez (diseño del onboarding).
 */
export function stepLabel(step: AnchorStep, que: "sello" | "sorteo" = "sello"): string {
  if (step === "simulating" && que === "sorteo") return t("txSimulatingSorteo");
  // Guardar es guardar el sello al sellar, y grabar el sorteo al sortear.
  if (que === "sorteo" && (step === "sending" || (step === "signing" && firmaSinVentana))) return t("txSendingSorteo");
  return t(step === "signing" ? (firmaSinVentana ? "txSending" : "txSigning") : CLAVE_DEL_PASO[step]);
}

/**
 * Línea de estado bajo el botón. Al confirmarse deja el enlace a la
 * transacción en el explorador, que es lo que el organizador va a compartir.
 */
export function showTxStatus(containerId: string, step: AnchorStep, detail?: string): void {
  const host = document.getElementById(containerId);
  if (!host) return;
  limpiarDetalle(containerId);
  host.style.display = "block";
  // Un paso del sello lleva `es-paso`: en la ficha lo dice la tecla y la línea queda para el lector de pantalla (ficha.css). Lo
  // demás que se escribe en esta línea es un aviso y se ve.
  host.className = step === "confirmed" ? "txstatus ok" : "txstatus es-paso";
  host.textContent = stepLabel(step, containerId === "draw-status" ? "sorteo" : "sello");
  if (step === "signing" && detail && !firmaSinVentana) {
    // El costo antes de firmar, no después. Solo a quien aprueba en su billetera. Los demás pasos ya los dice la tecla: en la
    // ficha la línea sin costo queda para el lector de pantalla (ficha.css).
    host.className = "txstatus con-costo";
    host.textContent = `${stepLabel(step)} ${t("txCost")} ${detail}`;
    return;
  }
  const txHash = step === "confirmed" ? detail : undefined;
  if (step === "confirmed" && txHash) {
    // "Quedó grabado en Stellar ↗", y el enlace lleva al explorador. El pedazo
    // de hash que se veía durante el sorteo ("2d1c8019…") queda en el título del
    // enlace, para quien lo busque (evaluación crítica de experiencia, hallazgo 9).
    host.textContent = "";
    const a = document.createElement("a");
    a.href = txUrl(txHash);
    a.target = "_blank";
    a.rel = "noopener";
    a.title = txHash;
    a.textContent = `${stepLabel(step)} ↗`;
    host.appendChild(a);
    const net = document.createElement("span");
    net.className = "kicker";
    net.style.marginLeft = "8px";
    // En la red de prueba dice lo mismo que la cabecera; en la otra, el modo Oficial.
    net.textContent = network.name === "testnet" ? t("netTest") : t(modeNameKey(network.name));
    host.appendChild(net);
  }
}

/** Escondida, suelta también su clase: la hoja del mundo mira si hay un aviso (`.txstatus.bad`) sin preguntar por el estilo en línea. */
export function hideTxStatus(containerId: string): void {
  const host = document.getElementById(containerId);
  if (host) {
    host.style.display = "none";
    host.className = "txstatus";
  }
  limpiarDetalle(containerId);
}

/** Saca el detalle plegado de un error anterior (`detalle-error.ts`): ya no es de lo que se ve. */
export function limpiarDetalle(containerId: string): void {
  document.getElementById(`${containerId}-detalle`)?.remove();
}

/**
 * Si el sello falló sin dejar nada en la cadena, de una forma que se arregla con
 * otra ronda: la ronda quedó demasiado cerca (el contrato devuelve el error 5 al
 * simular), la transacción entró y falló, venció sin entrar, o la red la rechazó
 * al recibirla por la secuencia o por tarde. En todos reintentar no puede dejar
 * dos sellos. Un corte de red o una respuesta que no llegó no entran: ahí no se
 * sabe si el primero quedó grabado, y eso es un `SelloIncierto`.
 *
 * "Entró y falló" se lee distinto según la wallet: "Transaction failed!" y
 * `tx-FAILED` salen del SDK de Stellar y de esta capa, y Pollar lo cuenta como
 * `txFailed` o, desde su API, `TX_CONTRACT_FAILED`. Sin el de Pollar, quien entra
 * con Google veía "la red rechazó la transacción" y tenía que apretar de nuevo a
 * mano, y el reintento con el grifo, que suma unos segundos, hace que la ronda
 * quede cerca más seguido.
 */
export function selloSinGrabar(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /Error\(Contract,\s*#5\)|Transaction failed!|tx-FAILED|txFailed|tx_failed|TX_CONTRACT_FAILED|tx-EXPIRED|tx_?bad_?seq|TX_BAD_SEQUENCE|tx_?too_?late/i.test(msg);
}

/**
 * Qué se estaba haciendo: sellar, sortear antes de que haya ganador, o guardar un sorteo que la sala ya vio. En el último, el
 * mensaje empieza diciendo que el ganador ya salió y no cambia.
 */
export type PasoDelError = "sello" | "sorteo" | "guardar";

/**
 * Al guardar, los que no llevan delante que falta guardar el sorteo: los que ya dicen que el ganador no cambia, el que no se
 * sabe si entró y los dos que reemplaza la recuperación (`ofrecerRecuperacion` en `draw.ts`).
 */
const SIN_LA_FRASE_DE_GUARDAR = new Set(["premioGuardadoSorteo", "premioSinSaberSorteo", "unconfirmed", "alreadyDrawn", "notFound"]);

/**
 * Mensaje de error de una invocación, ya traducido. Clasifica sin el SDK de
 * Stellar (`errores.ts`): si la red se cayó antes de bajarlo, igual se dice qué
 * pasó. Una clave sin texto cae en el mensaje genérico, nunca en la clave cruda.
 * `ganadores`, si se sabe, es cuántos se pidieron al sellar: con el error de cantidad
 * de ganadores dice si la red todavía admite menos de lo pedido (`errores.ts`).
 */
export async function anchorErrorText(e: unknown, paso?: PasoDelError, ganadores?: number): Promise<string> {
  return (await errorDelAncla(e, paso, ganadores)).texto;
}

/** El mensaje y su clave, de la misma decisión: con la clave se busca el código que la persona ve y que nos llega. */
async function errorDelAncla(e: unknown, paso?: PasoDelError, ganadores?: number): Promise<{ texto: string; clave: string }> {
  // No es una falla de la red ni de la cuenta: se le pidió a la v2 un sorteo que es de la v3, y no salió nada.
  if (e instanceof ElSorteoEsDeUnEvento) return { texto: t("errAnchor.deUnEvento"), clave: "deUnEvento" };
  const alGuardar = paso === "guardar";
  const sellado = alGuardar || paso === "sorteo";
  try {
    const { errorKey, esNoDelPortero, textoDelError, TOPE_DE_LOS_CONTRATOS_VIEJOS } = await import("../stellar/errores");
    // Con el cobro por uso, una cuenta que el portero no cubre oye lo mismo que en la caja de la red: que todavía no tiene acceso.
    let tipo = errorKey(e, { patrocinada: await cuentaPatrocinada(), cobroPorUso: await rigeElCobroPorUso() });
    // El voto por contenido no aprobó: lo que pasó, en el sello o en el sorteo, y qué hacer. Con el tope de la pestaña ya no
    // se invita a probar de nuevo. El conteo sigue diciendo `cofirmaDistinta`: las variantes son solo de lo que se lee.
    if (tipo === "cofirmaDistinta") {
      const base = t(sellado ? "errAnchor.cofirmaDistintaSorteo" : "errAnchor.cofirmaDistinta");
      return { texto: `${base} ${t(/tinkazo-cofirma-distinta-tope/.test(textoDelError(e)) ? "cofirmaEscribinos" : "cofirmaOtraVez")}`, clave: tipo };
    }
    // La billetera firmó con otra cuenta, o para otra red: no se mandó. El conteo sigue diciendo `wallet`.
    if (tipo === "wallet" && /wallet-firmo-otra/.test(textoDelError(e))) tipo = "walletOtra";
    // El navegador no dejó abrir su ventana: tampoco se mandó nada, y el toque siguiente la abre.
    if (tipo === "wallet" && /wallet-sin-ventana/.test(textoDelError(e))) tipo = "walletVentana";
    // Con el sorteo ya sellado la frase cambia. Vale igual cuando el que no puede pagar es el portero (`porteroFondo`) que
    // cuando es el patrocinio de Pollar (`sponsorEmpty`, cuyo texto habla de "sellar" y al sortear confundía).
    if ((tipo === "porteroFondo" || tipo === "sponsorEmpty") && sellado) tipo = "porteroFondoSorteo";
    // Al guardar no se manda a entrar con otra cuenta: solo lo guarda la que sorteó.
    if (tipo === "porteroAjena" && alGuardar) tipo = "porteroAjenaSorteo";
    // La puerta del premio con el sorteo ya sellado: el ganador no cambia y el sorteo se guarda desde el comprobante o más tarde.
    if ((tipo === "premioGuardado" || tipo === "premioSinSaber") && sellado) tipo = `${tipo}Sorteo`;
    // El error de cantidad con más ganadores de los que admitían los contratos viejos: no sobran ganadores, la red todavía no llega.
    // La clave del error (para el contador y el detalle) sigue siendo la del contrato; solo cambia lo que se lee.
    if (tipo === "badWinnerCount" && (ganadores ?? 0) > TOPE_DE_LOS_CONTRATOS_VIEJOS) tipo = "badWinnerCountViejo";
    // La ronda quedó cerca y no se pudo saber la hora de la red: lo más probable es un reloj atrasado, y reintentar no lo arregla.
    if (tipo === "roundTooSoon" && paso === "sello" && !seSabeLaHora()) tipo = "roundTooSoonHora";
    // El portero no cubre el costo (la red de prueba llena, #716): volver a probar no lo arregla, y la frase lo dice.
    if (tipo === "busy" && (await import("../stellar/chequeo-red")).costoAltoDelPortero(e, network.name)) tipo = "porteroCaro";
    const clave = "errAnchor." + tipo;
    let texto = t(clave);
    // Sin una causa que decir, al guardar alcanza con la frase de Mis sorteos, que ya dice que el ganador no cambia.
    if (!texto || texto === clave || (alGuardar && tipo === "unknown")) return { texto: t(alGuardar ? "grabNoSePudo" : "errAnchor.unknown"), clave: tipo };
    // El cupo dice cuándo vuelve; si el día no es uno que se pueda decir, "primero del mes que viene".
    if (esNoDelPortero(e) && texto.includes("{fecha}")) {
      const { conCuandoVuelve } = await import("../evento-cuando");
      texto = conCuandoVuelve(texto, (e as unknown as { liberaEn?: unknown }).liberaEn, getLang(), t("errAnchor.cupoPronto"));
    }
    const dicho = texto.split("{fecha}").join(t("errAnchor.cupoPronto")).split("{tope}").join(String(TOPE_DE_LOS_CONTRATOS_VIEJOS));
    // Con el sorteo sin guardar, no se pierde: queda en Mis sorteos para guardarlo después (el del tope del mes ya lo dice).
    const entero = tipo === "porteroFondoSorteo" ? `${dicho} ${t("sorteoMasTarde")}` : dicho;
    return { texto: alGuardar && !SIN_LA_FRASE_DE_GUARDAR.has(tipo) ? `${t("grabFaltaGuardar")} ${entero}` : entero, clave: tipo };
  } catch {
    return { texto: alGuardar ? `${t("grabFaltaGuardar")} ${sinConexion()}` : sinConexion(), clave: "unknown" };
  }
}

/**
 * La cuenta que firma no paga la comisión por sí misma: la paga el patrocinador (Pollar). Con ella, quedarse sin saldo es
 * del servicio y no de la persona, y el mensaje no le puede decir "tu cuenta no tiene saldo" (`errAnchor.sponsorEmpty`).
 * Si la persona eligió pagar con su cuenta, el saldo que falta es el suyo: el mensaje de siempre, que dice qué hacer.
 */
export async function cuentaPatrocinada(): Promise<boolean> {
  if (pagaLaPersona) return false;
  try {
    const [{ activeWallet }, { submitsItself }] = await Promise.all([import("../stellar/wallet-lite"), import("../stellar/wallet-pollar")]);
    return submitsItself(activeWallet());
  } catch {
    return false;
  }
}

/** Rige el cobro por uso del modo Oficial (`cobro-oficial.ts`). Si no se puede saber, no: la frase de siempre. */
async function rigeElCobroPorUso(): Promise<boolean> {
  try {
    return (await import("../stellar/cobro-oficial")).cobroPorUso();
  } catch {
    return false;
  }
}

/**
 * Si no se pudo bajar el clasificador no se deduce una causa. Solo el estado
 * sin conexión confirmado por el navegador permite atribuirlo a internet.
 */
const sinConexion = (): string =>
  t(typeof navigator !== "undefined" && navigator.onLine === false ? "errAnchor.offline" : "errAnchor.unknown");

/**
 * Escribe el error en `status`, con el detalle plegado debajo (`detalle-error.ts`).
 * Si el detalle no se puede bajar (sin conexión, con la página a medio cargar),
 * igual queda el mensaje: medido el 21 de octubre de 2026 con DevTools sin red,
 * sin esto el sellado terminaba sin decir nada.
 */
export async function escribirError(status: HTMLElement, e: unknown, paso: PasoDelError, ganadores?: number): Promise<void> {
  try {
    await (await import("./detalle-error")).mostrarError(status, e, paso, ganadores);
  } catch {
    limpiarDetalle(status.id);
    status.textContent = await anchorErrorText(e, paso, ganadores);
  }
  // Nada espera al aviso: se arma aparte, y si no sale no pasa nada.
  void errorDelAncla(e, paso, ganadores).then(({ clave }) => avisarError(clave, paso === "sello" ? "sellar" : "sortear", e, status));
}

/**
 * Lo que hace falta para contar un error del sorteo, bajado de antemano: el
 * sorteo es frente a la sala, y el wifi de un evento se cae justo ahí. Se pide
 * con el sello ya hecho, que es cuando seguro hubo conexión.
 */
export function precargarParaElSorteo(): void {
  for (const m of [import("./sorteo-seguro"), import("./detalle-error"), import("../stellar/errores"), import("../games/lore")]) m.catch(() => undefined);
}
