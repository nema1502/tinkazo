import type { NetworkName } from "./config";
import { senalConPlazo } from "../senal-con-plazo";
import { type Internet, sinSalida } from "./como-esta-internet";
import umbralesJson from "./red-umbrales.json";

/**
 * ¿La red está bien para sellar?, antes de que la sala espere.
 *
 * El 25 de octubre de 2026 el sello de testnet pasó de 0,7 a 69 XLM por el estado
 * de la red (no por Tinkazo) y lo único que vio quien sorteaba fue un error
 * genérico, después de esperar. Esto lo mira antes: simula un sello de muestra
 * (la red devuelve el costo antes de firmar nada, y la simulación es solo lectura),
 * mira el último ledger, las comisiones de inclusión y la versión del protocolo, y
 * dice verde, amarillo o rojo con la razón.
 *
 * Los cinco fallos (la especificación de la contingencia de red del 25 de octubre
 * de 2026, resumida en docs/ux.md, "Cuando la red falla"):
 *
 * 1. `costo-alto`: sellar cuesta más de lo que el patrocinador paga (Pollar apaga el
 *    patrocinio en silencio por encima de su tope), o pide restaurar el contrato.
 * 2. `rpc-caido`: los dos RPC fallan (rojo), o anda lento: el ledger tiene más de 30 s (amarillo).
 * 3. `saturada`: la comisión de inclusión del percentil 90 pasa de 1.000 stroops (amarillo).
 * 4. `sin-saldo`: la cuenta que paga por sí misma no alcanza (rojo). En Oficial se cuenta también su reserva, que no se puede gastar.
 * 5. `protocolo`: la red anuncia una versión que no conocemos (amarillo, nunca frena
 *    por sí solo) o la simulación de muestra falla (rojo).
 *
 * Es lógica pura: lo que toca la red entra inyectado (`FuentesDelChequeo`), así se
 * prueba con fixtures. Y **nunca frena por una falla propia**: si el chequeo mismo se
 * rompe, dice verde y lo anota (`sinChequeo`). Una red que no se pudo mirar no es una
 * red mala; el sello de verdad tiene sus propios errores.
 */

export type Nivel = "verde" | "amarillo" | "rojo";
export type CasoRed = "costo-alto" | "rpc-caido" | "saturada" | "sin-saldo" | "protocolo" | "sin-patrocinio";

/**
 * El caso 6, `sin-patrocinio`: la red está bien, pero lo que cubre la comisión por la persona (el portero de
 * `patrocinador.ts`) no puede: se acabó el cupo de la cuenta, el servicio no contesta o está apagado, o esta
 * cuenta no es de las que cubre. No es un caso de la red: lo arma `red.ts` con lo que dice el portero.
 */
export interface DetalleDelPatrocinio {
  /** `sin-lugar`: el servicio anda, y hoy no le entra otro sello de esta persona. */
  motivo: "cupo-cuenta" | "cerrado" | "fondo" | "ajena" | "sin-lugar";
  que?: "sellos" | "sorteos";
  /** Cuándo vuelve el cupo, en ms. */
  liberaEn?: number;
  /** El servicio cuenta el evento entero como uno: el tope es el de la persona, y mientras vuelve se sortea en Prueba. */
  porEvento?: true;
}
/** Quién paga la comisión: el patrocinador de la app (Pollar) o la cuenta misma (Freighter, la de prueba). */
export type Pagador = "patrocinado" | "propio";
export type MetodoRpc = "getNetwork" | "getLatestLedger" | "getFeeStats";

/**
 * Los números de la red viven en `red-umbrales.json`, un solo lugar. La app decide con ellos, antes de sellar, si la red está bien. El
 * detector externo (`scripts/vigilar-red.mjs`, cada 30 minutos) lee de ahí, con `scripts/lib/umbrales-red.mjs`, los niveles de estado vivo
 * con los que avisa a quien mantiene, y no tiene números propios. Los costos son XLM de un sello simulado. El estado es el promedio de la
 * ventana, en MB (1 MB = 10^6 bytes), y al `rojoPorcientoDelObjetivo` del objetivo vigente es rojo aunque el nivel no lo diga, por si la
 * red cambia su objetivo. Las explicaciones largas van acá y no en el archivo, que baja entero con la portada.
 *
 * - `topePollarXlm`: lo más que paga la app de Pollar por transacción. En Prueba 100 XLM, el máximo que deja su panel. En Oficial, 1 XLM.
 * - `estadoMb`, el estado vivo de Soroban. En Prueba (objetivo 13.000 MB), un solo nivel, el rojo a 11.050. En Oficial (objetivo 3.000),
 *   amarillo a 2.000 (dos tercios, donde la renta deja el piso), naranja a 2.500 y rojo a 2.850 (quedan 150).
 */
export interface UmbralesDeRed {
  topePollarXlm: number;
  /**
   * Pollar ofrece un fee-bump de unas 3 veces la tarifa interna (medido el 20 de octubre de 2026): con el costo por encima de `rojoXlm` la
   * oferta pasa el tope y el patrocinio se apaga en silencio.
   */
  factorDelFeeBump: number;
  rojoXlm: number;
  amarilloXlm: number;
  /**
   * Lo que paga el portero del patrocinio por transacción, con margen, cuando rige él. Solo la red que lo necesita lo trae: el de Prueba
   * paga hasta 1 XLM (`TOPE_TX_STROOPS` en `workers/patrocinio`), y así la caja roja sale antes del toque y no después de que diga que no.
   * En mainnet el rojo ya está por debajo de su tope. Si el portero cambia el suyo, este cambia con él: `scripts/lib/umbrales-red.test.mjs`
   * frena si queda por encima del 90 %.
   */
  topePorteroXlm?: number;
  /**
   * Hasta cuánto se cierra la lista de un evento de empresa pagado cuando paga el portero, por encima de `rojoXlm`. Solo la red que lo trae.
   * La oferta sale del portero y no de Pollar, así que el tope de Pollar no corre. Nunca pasa del 90 % del tope por transacción del portero:
   * lo cuida `scripts/lib/umbrales-red.test.mjs`. El motivo va acá y no en el archivo, que baja entero con la portada.
   */
  topeEventoPagadoXlm?: number;
}
export interface UmbralesComunes {
  topeDeLlamadaMs: number;
  ledgerViejoS: number;
  inclusionP90Stroops: number;
  protocolosConocidos: number[];
  margenDeSaldo: number;
  cacheS: number;
  repetirCadaS: number;
  reintentarCadaS: number;
}
export interface Umbrales {
  red: UmbralesDeRed;
  comun: UmbralesComunes;
}

/** Los umbrales de una red. Una constante por red, en `red-umbrales.json`. */
export const umbralesDe = (red: NetworkName): Umbrales => ({ red: umbralesJson[red], comun: umbralesJson.comun });

/** Lo mínimo que una cuenta común no puede gastar: dos reservas base de 0,5 XLM. */
export const RESERVA_BASE_XLM = 1;

/** Cuánto devolvió la simulación de un sello. */
export interface MuestraDeSello {
  /** `minResourceFee`, en stroops. */
  minResourceFee: number;
  /** La simulación pide restaurar entradas archivadas antes de poder sellar. */
  restaurar: boolean;
  /** La simulación falló (el contrato dijo que no, o la respuesta no se entiende). */
  error?: string;
}

/** Los XLM de una cuenta y los que no puede gastar, leídos juntos. `-1` en lo que no se sabe. */
export interface FondosDeLaCuenta {
  saldo: number;
  reserva: number;
}

export interface FuentesDelChequeo {
  red: NetworkName;
  /** La passphrase de la red que esta página espera. Un RPC con otra es de otra red. */
  passphrase: string;
  /** Los RPC, el vigente primero. */
  rpcs: readonly string[];
  pagador: Pagador;
  /** Un método de JSON-RPC, con tope de `topeDeLlamadaMs`. Lanza si falla o tarda. */
  llamar(url: string, metodo: MetodoRpc): Promise<Record<string, unknown>>;
  /** Simula un sello de muestra contra ese RPC. Lanza si no llegó; devuelve `error` si llegó y falló. */
  simular(url: string): Promise<MuestraDeSello>;
  /**
   * De la cuenta que paga por sí misma, sus XLM y, de esos, los que no puede gastar (`reserva-de-la-cuenta.ts`), de una misma
   * lectura. `-1` en lo que no se sabe.
   */
  fondos?(): Promise<FondosDeLaCuenta>;
  /** El navegador dice que no hay conexión, y es verdad. */
  sinInternet?(): boolean | Promise<boolean>;
  /** Ningún RPC contestó: si la que falla es la conexión de este aparato (`como-esta-internet.ts`). Se pregunta solo en ese caso. */
  internet?(): Promise<Internet>;
  /** Hubo un `TRY_AGAIN_LATER` hace poco: la red no tomó una transacción por estar llena. */
  saturacionReciente?(): boolean;
  ahora?(): number;
  /** La hora de la red en milisegundos, si el reloj de acá está corrido (`hora-de-la-red.ts`): con ella se mira si el ledger es viejo. */
  horaDeLaRed?(): number;
  umbrales?: Umbrales;
  /** El RPC elegido no es el vigente: que pase a serlo. */
  elegir?(url: string, motivo: string): void;
}

export interface SondaDeRpc {
  url: string;
  salud: "ok" | "viejo" | "error" | "otra-red";
  ms: number;
  ledger?: number;
  cierre?: number;
  protocolo?: number;
  p90?: number;
  muestra?: MuestraDeSello;
  razon?: string;
}

export interface Diagnostico {
  nivel: Nivel;
  /** El caso que manda (el más grave), o null si todo está bien. */
  caso: CasoRed | null;
  /** Todos los que aplican, para el registro. */
  casos: { caso: CasoRed; nivel: Nivel }[];
  red: NetworkName;
  /** El RPC con el que se midió. */
  rpc: string | null;
  pagador: Pagador;
  /** Lo que cuesta sellar hoy (la simulación de muestra más la inclusión), en XLM. */
  costoXlm: number | null;
  /** Desde cuánto el patrocinador deja de pagar, en XLM (`rojoXlm`). */
  rojoXlm: number;
  ms: number | null;
  ledger: number | null;
  protocolo: number | null;
  inclusionP90: number | null;
  saldoXlm: number | null;
  /** Si paga la cuenta: los XLM que no puede gastar, con los que se decidió si alcanza. */
  reservaXlm?: number;
  restaurar: boolean;
  /** Sin internet: lo cuenta el aviso de siempre, no un caso de la red. */
  sinInternet: boolean;
  /** Ningún RPC contestó a tiempo, y es porque la conexión de este aparato anda lenta: la frase no culpa al registro. */
  conexionLenta?: true;
  /** Ningún RPC contestó y el propio sitio tampoco: el aparato figura conectado, pero no tiene internet. La frase dice eso. */
  sinSalida?: true;
  /** De esos, el que no contestó en todo el plazo (`mudo` en `como-esta-internet.ts`): puede ser una conexión muy lenta, y no un corte. */
  mudo?: true;
  /** El chequeo mismo no pudo correr: no frena nada. */
  sinChequeo: boolean;
  /** Para el registro, en una línea y sin datos de nadie. */
  motivo: string;
  /** Cuándo se midió (ms). */
  hora: number;
  /** Solo con el caso `sin-patrocinio`: por qué no cubre. */
  patrocinio?: DetalleDelPatrocinio;
  /**
   * El rojo del costo salió del tope del portero en la revisión de antes del toque (`conElTopeDelPortero`, #716), no de un
   * sello que no entró: esa franja cambia en minutos, y la caja se vuelve a medir y se va sola cuando el costo baja.
   */
  porElTopeDelPortero?: true;
}

/** Qué caso manda cuando hay varios del mismo nivel. */
const PRIORIDAD: readonly CasoRed[] = ["rpc-caido", "costo-alto", "sin-saldo", "protocolo", "saturada"];
const RANGO: Record<Nivel, number> = { verde: 0, amarillo: 1, rojo: 2 };

const numero = (x: unknown): number | undefined => {
  const n = typeof x === "string" && x.trim() === "" ? Number.NaN : Number(x);
  return Number.isFinite(n) ? n : undefined;
};
const dicho = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 80);

/** Lo que cuesta sellar, en XLM: la simulación más la comisión de inclusión (al menos la base, 100 stroops). */
export function costoDeSelloXlm(minResourceFee: number, inclusionP90 = 0): number {
  return (minResourceFee + Math.max(100, inclusionP90)) / 1e7;
}

/**
 * Qué nivel tiene un costo, según quién paga. Con el patrocinador, el tope de
 * Pollar lo corta: por encima de `rojoXlm` la oferta del fee-bump pasa el tope. Con
 * una cuenta que paga por sí misma no hay tope, solo un costo que avisar.
 */
export function nivelDelCosto(costoXlm: number, pagador: Pagador, red: NetworkName, conPortero = false, eventoPagado = false): Nivel {
  const u = umbralesDe(red).red;
  if (pagador === "patrocinado" && costoXlm > rojoDelPatrocinio(red, conPortero, eventoPagado)) return "rojo";
  return costoXlm >= u.amarilloXlm ? "amarillo" : "verde";
}

/** El tope del portero de esta red, con margen, en XLM; `null` si la red no lo trae (en mainnet el rojo ya está por debajo). */
export function topeDelPorteroXlm(red: NetworkName): number | null {
  const tope = umbralesDe(red).red.topePorteroXlm;
  return typeof tope === "number" && Number.isFinite(tope) ? tope : null;
}

/**
 * Desde cuánto el patrocinador deja de pagar el sello, en XLM. Con Pollar es `rojoXlm`. Con el portero (#716), su tope si la
 * red lo trae y es menor: en Prueba paga hasta 1 XLM por transacción, y con la red de prueba llena el sello lo pasa en horas.
 *
 * `eventoPagado`: el sello es de un evento de empresa pagado, y paga el portero. Ahí el rojo es `topeEventoPagadoXlm`, si la red lo trae:
 * quien pagó cierra su lista también una noche cara. Para lo gratis no cambia nada.
 */
export function rojoDelPatrocinio(red: NetworkName, conPortero = false, eventoPagado = false): number {
  const { rojoXlm: rojo, topeEventoPagadoXlm: pagado } = umbralesDe(red).red;
  if (conPortero && eventoPagado && pagado) return pagado;
  const tope = conPortero ? topeDelPorteroXlm(red) : null;
  return tope === null ? rojo : Math.min(rojo, tope);
}

/**
 * El diagnóstico con lo que se supo del portero (#716): si rige él y el sello de muestra cuesta más que su tope, es el caso 1
 * en rojo, antes del toque, con la caja de siempre (Sellar con saldo de prueba o Seguir sin sello). Sin portero, con la
 * cuenta que paga por sí misma, sin costo medido o en una red sin tope del portero, el mismo diagnóstico.
 *
 * Mide el sello, no la grabación del sorteo, que es otra transacción y cuesta otra cosa. Si el sello entra por debajo del
 * tope y la grabación lo pasa, el portero dice que no al grabar: eso se dice en el resultado, con Sortear pagando con mi
 * cuenta (`sortear-propio.ts`), y en Mis sorteos con la misma salida. Es la salida prevista: simular la grabación antes
 * del toque pediría el sorteo, que todavía no existe.
 */
export function conElTopeDelPortero(d: Diagnostico, rigeElPortero: boolean): Diagnostico {
  if (!rigeElPortero || d.pagador !== "patrocinado" || d.costoXlm === null || d.restaurar) return d;
  if (topeDelPorteroXlm(d.red) === null || nivelDelCosto(d.costoXlm, "patrocinado", d.red, true) !== "rojo") return d;
  const casos = [...d.casos.filter((c) => c.caso !== "costo-alto"), { caso: "costo-alto" as const, nivel: "rojo" as const }];
  const { nivel, caso } = nivelYCaso(casos);
  return { ...d, nivel, caso, casos, rojoXlm: rojoDelPatrocinio(d.red, true), motivo: `el sello pasa el tope del portero (${d.costoXlm.toFixed(4)} XLM)`, porElTopeDelPortero: true };
}

/**
 * Se eligió Sellar con saldo de prueba porque sellar cuesta más de lo que paga el portero (#716): la grabación de ese sorteo
 * también la paga la cuenta, porque el portero tampoco la cubriría. Solo en la red que trae el tope del portero (Prueba):
 * en Oficial nada de esto hace que la cuenta pague sin elegirlo. Con Pollar por encima de su rojo también, a propósito: su
 * tope tampoco cubriría esa grabación, y en Prueba lo que paga la cuenta es saldo de prueba.
 */
export const grabaLaCuentaPorCosto = (d: Diagnostico): boolean => d.caso === "costo-alto" && d.nivel === "rojo" && !d.restaurar && topeDelPorteroXlm(d.red) !== null;

/**
 * La simulación de un sello de verdad (`sellar()`, antes de firmar o de entregárselo
 * a Pollar) da un costo por encima de lo que el patrocinador paga. Se lanza antes de
 * mandar nada: no se gastó ni se grabó nada, y la pantalla ofrece el camino del caso 1.
 */
export class CostoAlto extends Error {
  readonly costoXlm: number;
  readonly restaurar: boolean;
  constructor(costoXlm: number, restaurar = false) {
    super(`costo-alto: sellar cuesta ${costoXlm.toFixed(4)} XLM`);
    this.name = "CostoAlto";
    this.costoXlm = costoXlm;
    this.restaurar = restaurar;
  }
}

/** Por el nombre y la forma, no solo por la clase: los módulos se bajan aparte. */
export function esCostoAlto(e: unknown): e is CostoAlto {
  if (e instanceof CostoAlto) return true;
  const x = e as { name?: unknown; costoXlm?: unknown } | null;
  return !!x && x.name === "CostoAlto" && typeof x.costoXlm === "number";
}

/**
 * Un no del portero porque la transacción cuesta más de lo que él paga (#716): su propia simulación pasa su tope
 * (`simulacion`), o los recursos que declara la transacción lo pasan (`recursos`). El total declarado (`total`) solo si lo
 * que se midió antes de mandarla pasa el tope: el portero dice lo mismo cuando la transacción declara menos que sus
 * recursos, y eso se arregla armando de nuevo. Tampoco lo es la comisión de inclusión de más, los recursos declarados por
 * encima de lo simulado ni un no sin detalle. Se reconoce por la forma (`ErrorPortero` en `patrocinador.ts`), sin bajarlo.
 */
function esNoPorCostoDelPortero(e: unknown, tope: number, costoXlm: number | null): boolean {
  const x = e as { name?: unknown; motivo?: unknown; razon?: unknown; detalle?: unknown; estado?: unknown } | null;
  if (!x || typeof x !== "object" || x.name !== "ErrorPortero" || typeof x.estado !== "number") return false;
  if (x.motivo === "no-permitida" && x.razon === "fee-alta") {
    if (x.detalle === "simulacion" || x.detalle === "recursos") return true;
    return x.detalle === "total" && costoXlm !== null && costoXlm > tope;
  }
  return x.motivo === "fee-alta" && x.detalle === "simulacion";
}

/**
 * Ese no del portero, como costo alto (#716), en la red que trae el tope del portero (Prueba). Pasa cuando el costo subió
 * entre la última simulación y la entrega: no es "la red ocupada", porque volver a probar no lo arregla. `costoXlm` es lo
 * último que se midió; si quedó por debajo del tope, el tope (el portero midió más). En Oficial, `null`: sigue como siempre.
 */
export function costoAltoDelPortero(e: unknown, red: NetworkName, costoXlm: number | null = null): CostoAlto | null {
  const tope = topeDelPorteroXlm(red);
  if (tope === null || !esNoPorCostoDelPortero(e, tope, costoXlm)) return null;
  return new CostoAlto(Math.max(tope, costoXlm ?? 0));
}

async function sondear(f: FuentesDelChequeo, url: string, u: Umbrales, ahora: () => number): Promise<SondaDeRpc> {
  const t0 = ahora();
  const [net, led, fee, sim] = await Promise.allSettled([f.llamar(url, "getNetwork"), f.llamar(url, "getLatestLedger"), f.llamar(url, "getFeeStats"), f.simular(url)]);
  const ms = ahora() - t0;
  if (net.status === "rejected") return { url, salud: "error", ms, razon: `getNetwork: ${dicho(net.reason)}` };
  if (led.status === "rejected") return { url, salud: "error", ms, razon: `getLatestLedger: ${dicho(led.reason)}` };
  if (sim.status === "rejected") return { url, salud: "error", ms, razon: `simulación: ${dicho(sim.reason)}` };
  const passphrase = typeof net.value.passphrase === "string" ? net.value.passphrase : "";
  if (passphrase && passphrase !== f.passphrase) return { url, salud: "otra-red", ms, razon: "otra red" };
  const ledger = numero(led.value.sequence);
  const cierre = numero(led.value.closeTime);
  const protocolo = numero(net.value.protocolVersion) ?? numero(led.value.protocolVersion);
  const inclusion = fee.status === "fulfilled" ? (fee.value.sorobanInclusionFee as { p90?: unknown } | undefined) : undefined;
  const p90 = numero(inclusion?.p90);
  // El ledger más nuevo que conoce ese RPC, contra la hora de la red. Un reloj corrido que nadie pudo confirmar da amarillo y nada más.
  const enLaRed = (f.horaDeLaRed ?? ahora)();
  const viejo = cierre !== undefined && enLaRed / 1000 - cierre > u.comun.ledgerViejoS;
  return {
    url,
    salud: viejo ? "viejo" : "ok",
    ms,
    ...(ledger !== undefined ? { ledger } : {}),
    ...(cierre !== undefined ? { cierre } : {}),
    ...(protocolo !== undefined ? { protocolo } : {}),
    ...(p90 !== undefined ? { p90 } : {}),
    muestra: sim.value,
    ...(viejo ? { razon: `ledger de hace ${Math.round(enLaRed / 1000 - (cierre as number))} s` } : {}),
  };
}

/** El nivel de un diagnóstico (el más grave de sus casos) y el caso que manda dentro de ese nivel. */
export function nivelYCaso(casos: readonly { caso: CasoRed; nivel: Nivel }[]): { nivel: Nivel; caso: CasoRed | null } {
  let nivel: Nivel = "verde";
  for (const c of casos) if (RANGO[c.nivel] > RANGO[nivel]) nivel = c.nivel;
  const deNivel = casos.filter((c) => c.nivel === nivel);
  const caso = PRIORIDAD.find((p) => deNivel.some((c) => c.caso === p)) ?? deNivel[0]?.caso ?? null;
  return { nivel, caso };
}

/**
 * Lo que tiene que tener una cuenta para pagar el sello y la grabación de su sorteo: el costo con margen, más la reserva, que la
 * red no deja gastar en comisiones. La única vara, en las dos redes: con ella decide la revisión y hasta ahí carga el saldo de
 * prueba (`saldoParaSellarYGrabar` en `saldo-de-prueba.ts`).
 */
export const saldoQueHaceFalta = (costoXlm: number, reservaXlm: number, margen: number = umbralesJson.comun.margenDeSaldo): number => margen * costoXlm + reservaXlm;

/** No hay internet y se dice en la caja de la red, que sigue probando sola hasta que vuelva. */
export const sinInternetConLaCaja = (d: Diagnostico, mudo = false): Diagnostico => ({ ...d, nivel: "rojo", caso: "rpc-caido", casos: [{ caso: "rpc-caido", nivel: "rojo" }], sinInternet: false, sinSalida: true, ...(mudo ? { mudo: true as const } : {}), motivo: "sin-internet" });

/** Mira la red y dice cómo está. Nunca lanza. */
export async function chequearRed(f: FuentesDelChequeo): Promise<Diagnostico> {
  const ahora = f.ahora ?? Date.now;
  const u = f.umbrales ?? umbralesDe(f.red);
  const base: Diagnostico = {
    nivel: "verde",
    caso: null,
    casos: [],
    red: f.red,
    rpc: ((): string | null => {
      try {
        return f.rpcs[0] ?? null;
      } catch {
        return null;
      }
    })(),
    pagador: f.pagador,
    costoXlm: null,
    rojoXlm: u.red.rojoXlm,
    ms: null,
    ledger: null,
    protocolo: null,
    inclusionP90: null,
    saldoXlm: null,
    restaurar: false,
    sinInternet: false,
    sinChequeo: false,
    motivo: "ok",
    hora: ahora(),
  };
  try {
    if (await f.sinInternet?.()) return { ...base, sinInternet: true, motivo: "sin-internet" };

    // Los RPC en orden: el primero que anda bien se queda. Si ninguno anda bien pero alguno
    // contesta con un ledger viejo, ese. Si ninguno contesta, el caso 2 en rojo.
    const sondas: SondaDeRpc[] = [];
    let elegida: SondaDeRpc | undefined;
    for (const url of f.rpcs) {
      const s = await sondear(f, url, u, ahora);
      sondas.push(s);
      if (s.salud === "ok") {
        elegida = s;
        break;
      }
    }
    elegida ??= sondas.find((s) => s.salud === "viejo");
    const razones = sondas.filter((s) => s.salud !== "ok").map((s) => `${new URL(s.url).hostname}: ${s.razon ?? s.salud}`);
    if (!elegida) {
      const internet = await f.internet?.().catch(() => "bien" as const);
      if (internet && sinSalida(internet)) return sinInternetConLaCaja(base, internet === "mudo");
      // Lento es solo si los dos se cortaron por tiempo: uno que contesta enseguida que no puede está caído de verdad.
      const lenta = internet === "lento" && sondas.every((s) => s.salud === "error" && s.ms >= u.comun.topeDeLlamadaMs * 0.9);
      return {
        ...base,
        ...(lenta ? { conexionLenta: true as const } : {}),
        nivel: "rojo",
        caso: "rpc-caido",
        casos: [{ caso: "rpc-caido", nivel: "rojo" }],
        ms: sondas.reduce((m, s) => Math.max(m, s.ms), 0),
        motivo: razones.join(" | ") || "sin respuesta",
      };
    }
    if (elegida.url !== f.rpcs[0]) f.elegir?.(elegida.url, razones.join(" | ") || "cambio");

    const muestra = elegida.muestra as MuestraDeSello;
    const casos: { caso: CasoRed; nivel: Nivel }[] = [];
    const p90 = elegida.p90 ?? 0;
    const costoXlm = muestra.error ? null : costoDeSelloXlm(muestra.minResourceFee, p90);

    if (elegida.salud === "viejo") casos.push({ caso: "rpc-caido", nivel: "amarillo" });
    // Caso 5: una versión que no conocemos avisa pero no frena; lo que frena es que la simulación falle.
    if (muestra.error) casos.push({ caso: "protocolo", nivel: "rojo" });
    else if (elegida.protocolo !== undefined && !u.comun.protocolosConocidos.includes(elegida.protocolo)) casos.push({ caso: "protocolo", nivel: "amarillo" });
    // Caso 1: restaurar es plata y un segundo paso que el patrocinio no hace.
    if (!muestra.error && muestra.restaurar) casos.push({ caso: "costo-alto", nivel: "rojo" });

    let saldoXlm: number | null = null;
    let reservaXlm: number | undefined;
    if (costoXlm !== null && !muestra.restaurar) {
      const porCosto = nivelDelCosto(costoXlm, f.pagador, f.red);
      if (f.pagador === "propio") {
        // Caso 4: la cuenta que paga por sí misma tiene que cubrir el sello con margen, que cubre también la grabación.
        const fondos = f.fondos ? await f.fondos().catch(() => null) : null;
        saldoXlm = fondos && fondos.saldo >= 0 ? fondos.saldo : null;
        // Sin poder leer la reserva, la de una cuenta común.
        reservaXlm = fondos && fondos.reserva >= 0 ? fondos.reserva : RESERVA_BASE_XLM;
        if (saldoXlm !== null && saldoXlm < saldoQueHaceFalta(costoXlm, reservaXlm, u.comun.margenDeSaldo)) casos.push({ caso: "sin-saldo", nivel: "rojo" });
        else if (porCosto !== "verde") casos.push({ caso: "costo-alto", nivel: "amarillo" });
      } else if (porCosto !== "verde") {
        casos.push({ caso: "costo-alto", nivel: porCosto });
      }
    }
    // Caso 3: la red está llena.
    if (p90 > u.comun.inclusionP90Stroops || f.saturacionReciente?.()) casos.push({ caso: "saturada", nivel: "amarillo" });

    const { nivel, caso } = nivelYCaso(casos);

    return {
      ...base,
      nivel,
      caso,
      casos,
      rpc: elegida.url,
      costoXlm,
      ms: elegida.ms,
      ledger: elegida.ledger ?? null,
      protocolo: elegida.protocolo ?? null,
      inclusionP90: elegida.p90 ?? null,
      saldoXlm,
      ...(reservaXlm !== undefined ? { reservaXlm } : {}),
      restaurar: !muestra.error && muestra.restaurar,
      motivo: muestra.error ? `simulación: ${muestra.error.slice(0, 80)}` : razones.join(" | ") || "ok",
    };
  } catch (e) {
    // El chequeo es una ayuda, no una puerta: si se rompe, no frena el sello.
    return { ...base, sinChequeo: true, motivo: `el chequeo falló: ${dicho(e)}` };
  }
}

/* ------------------------------------------------------------------ la caché */

export interface Chequeo {
  /** El diagnóstico, de la caché si tiene menos de `maxEdadMs` (60 s por defecto), y si no, uno nuevo. */
  verificar(opciones?: { maxEdadMs?: number; forzar?: boolean }): Promise<Diagnostico>;
  /** El último que hay, sin preguntar. */
  ultimo(): Diagnostico | null;
  /** Olvida el último (cambió la cuenta, o falló un sello). */
  olvidar(): void;
}

/**
 * Un chequeo con caché de 60 s. Varios pedidos a la vez comparten la misma
 * medición: la red no se consulta dos veces por lo mismo.
 */
export function crearChequeo(medir: () => Promise<Diagnostico>, opciones: { ahora?: () => number; cacheMs?: number } = {}): Chequeo {
  const ahora = opciones.ahora ?? Date.now;
  const cacheMs = opciones.cacheMs ?? umbralesJson.comun.cacheS * 1000;
  let ultimo: Diagnostico | null = null;
  let enCurso: Promise<Diagnostico> | null = null;
  /** Sube con cada `olvidar`: una medición que empezó antes vuelve a quien la esperaba, pero no queda como lo último medido. */
  let generacion = 0;
  return {
    verificar({ maxEdadMs = cacheMs, forzar = false } = {}) {
      if (!forzar && ultimo && ahora() - ultimo.hora < maxEdadMs) return Promise.resolve(ultimo);
      if (enCurso) return enCurso;
      const desde = generacion;
      const este = Promise.resolve()
        .then(medir)
        .then((d) => {
          if (desde === generacion) ultimo = d;
          return d;
        })
        .finally(() => {
          if (enCurso === este) enCurso = null;
        });
      enCurso = este;
      return este;
    },
    ultimo: () => ultimo,
    olvidar() {
      ultimo = null;
      // La medición en vuelo es de antes (otra cuenta, otro cupo): el pedido siguiente no la comparte, mide de nuevo.
      generacion++;
      enCurso = null;
    },
  };
}

/* ------------------------------------------------- hablar con el RPC, sin el SDK */

/**
 * Un método de JSON-RPC con tope de tiempo (4 s por defecto). Lanza si el RPC no
 * contesta a tiempo, contesta 429 o 5xx (a veces con una página que no es JSON) o
 * devuelve un error de JSON-RPC. La respuesta de un RPC que anda bien es `result`.
 */
export async function llamarRpc(
  url: string,
  metodo: string,
  params: unknown = null,
  opciones: { ms?: number; fetchFn?: typeof fetch } = {},
): Promise<Record<string, unknown>> {
  const ms = opciones.ms ?? umbralesJson.comun.topeDeLlamadaMs;
  const fetchFn = opciones.fetchFn ?? fetch;
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }),
    signal: senalConPlazo(ms),
  });
  if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
  const cuerpo = (await res.json()) as { result?: Record<string, unknown>; error?: { message?: string } };
  if (cuerpo.error) throw new Error(cuerpo.error.message ?? "rpc-error");
  return cuerpo.result ?? {};
}

/**
 * Simula una transacción ya armada (en XDR) contra un RPC y lee lo que importa del
 * resultado crudo, sin el SDK: el costo, si pide restaurar, y el error si el
 * contrato dijo que no. Lanza si el RPC no contestó (eso es del RPC, no del sello).
 */
export async function simularConRpc(
  url: string,
  transaccionXdr: string,
  llamar: (url: string, metodo: string, params: unknown) => Promise<Record<string, unknown>> = (u, m, p) => llamarRpc(u, m, p),
): Promise<MuestraDeSello> {
  const r = await llamar(url, "simulateTransaction", { transaction: transaccionXdr });
  if (typeof r.error === "string" && r.error) return { minResourceFee: 0, restaurar: false, error: r.error };
  const fee = numero(r.minResourceFee);
  if (fee === undefined) return { minResourceFee: 0, restaurar: false, error: "la simulación no trae el costo" };
  const preambulo = r.restorePreamble as { transactionData?: unknown } | undefined;
  return { minResourceFee: fee, restaurar: !!preambulo && typeof preambulo === "object" && !!preambulo.transactionData };
}
