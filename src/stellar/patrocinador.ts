import { senalConPlazo } from "../senal-con-plazo";
import { marcaDeTiempo } from "./marca-de-tiempo";
import type { RespuestaEnvio } from "./envio";
import { type EventoDeHoy, hablaDeEventos, leerEvento } from "../evento-cuenta";
import { network, type NetworkName } from "./config";
import { configDelPortero } from "./patrocinio-config";

/**
 * Quién paga la comisión de la red al sellar y al sortear, y cómo se le manda la transacción.
 *
 * Hay dos maneras, y la página no las elige: las elige el servicio que cuenta y paga (el portero,
 * `workers/patrocinio`), que dice en `/cupo` quién rige.
 *
 * - `pollar`: lo de siempre. La cuenta de Pollar firma y manda de una vez (`signAndSubmit`) y es Pollar
 *   quien paga, por la regla de contrato de su panel.
 * - `portero`: la cuenta de Pollar firma SIN patrocinio y la transacción firmada se manda al portero,
 *   que la pasa por su lista blanca, cuenta el cupo de la cuenta, la envuelve con su propio fee-bump y la
 *   manda a la red. El hash que devuelve es el de la transacción interna, el mismo que ya consulta
 *   `envio.ts`.
 *
 * **Sin portero configurado, nada cambia en Prueba:** no hay ninguna consulta y rige Pollar, como hoy. En la red
 * principal (Oficial) es al revés: sin portero no se paga con nadie (`elegirPatrocinador` lanza `cerrado`). La dirección sale de
 * la variable de esta red o, en `tinkazo.app` y en Prueba, de la de por defecto (`patrocinio-config.ts`). Si el
 * portero contesta que es de otra red, no se le manda nada: cerrado ante la duda.
 * **Con la variable puesta y sin respuesta, cerrado ante la duda:** no se paga con nadie y la pantalla lo dice. Un
 * portero que contesta que está apagado, o que le falta algo de su configuración, es lo mismo.
 * **Con la dirección por defecto y sin respuesta, rige Pollar:** el portero no es condición para sellar. Si
 * contesta y dice que está apagado, que no tiene fondo o que le falta configuración, también es cerrado: es la
 * palabra del servicio.
 *
 * Este archivo no toca la página: `fetch` entra inyectado, así se prueba con uno de mentira.
 */

/** La cuenta con la llave en ceros: válida para preguntar quién rige cuando todavía no hay sesión. */
const CUENTA_DE_CONSULTA = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/** Cuánto se espera la respuesta de `/cupo` la primera vez. */
export const TOPE_CUPO_MS = 6_000;

/** La consulta de `/cupo` con el hash de un sello que falló: si no llega, se usa lo que ya se sabía, así que no vale esperar tanto. */
export const TOPE_CUPO_DEL_INTENTO_MS = 3_000;
/**
 * Cuánto se espera después de una vez que no contestó a tiempo: con el servicio caído, la pantalla espera el tope entero
 * una sola vez por carga y no en cada chequeo. Una respuesta cualquiera vuelve al tope de siempre.
 */
export const TOPE_CUPO_TRAS_CAIDA_MS = 1_500;
/** Desde cuándo, con el pago en camino, se le dice a la persona que se está cubriendo la comisión. */
export const AVISO_DE_ESPERA_MS = 5_000;
/** Cuánto se espera un pago: el portero puede tardar hasta unos 48 s en el peor caso (tres llamadas a la red de 8 s). */
export const TOPE_PAGO_MS = 55_000;
/** Cuánto vale lo que se supo de `/cupo` antes de preguntar de nuevo. */
export const VIGENCIA_MS = 15_000;

type Fetch = typeof fetch;

/** La dirección del portero, sin barra al final, o `null` si no está puesta (entonces rige Pollar y no se consulta nada). */
export function urlDelPortero(): string | null {
  return configDelPortero().url;
}

/**
 * El día en que vuelve el cupo, para decirlo: "1 de diciembre" o "December 1". El mes del cupo corre en UTC,
 * así que el día se dice en UTC: nunca promete un día antes de tiempo.
 */
export function fechaDelCupo(liberaEn: number, idioma: string): string {
  try {
    return new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(liberaEn));
  } catch {
    try {
      return new Date(liberaEn).toISOString().slice(0, 10);
    } catch {
      return "";
    }
  }
}

/**
 * El día en que vuelve el cupo para una frase, o `cerca` ("primero del mes que viene") si no hay un día que decir:
 * `liberaEn` que falta, cero, negativo, que no es un número o una fecha que no existe. Nunca "1 de enero".
 */
export function fechaOCercana(liberaEn: unknown, idioma: string, cerca: string): string {
  if (typeof liberaEn !== "number" || !Number.isFinite(liberaEn) || liberaEn <= 0 || Number.isNaN(new Date(liberaEn).getTime())) return cerca;
  return fechaDelCupo(liberaEn, idioma) || cerca;
}

/** El texto de la línea para este estado, o `null` si no hay nada que decir. */
export function textoDelCupo(estado: EstadoDelPatrocinio | null, idioma: string, decir: (clave: string) => string): string | null {
  if (!estado || estado.rige !== "portero") return null;
  const quedan = estado.cupo.sellos.quedan;
  if (quedan <= 0) return decir("cupoCero").split("{fecha}").join(fechaOCercana(estado.cupo.liberaEn, idioma, decir("errAnchor.cupoPronto")));
  return quedan === 1 ? decir("cupoQueda1") : decir("cupoQuedan").split("{n}").join(String(quedan));
}

/* ---------------------------------------------------------------- los errores */

/**
 * Por qué el portero no pagó. Los de `/v1/patrocinio` del README del Worker, más `cerrado`: el Worker no contesta. En la
 * red principal con el cobro por uso, `sin-sorteos` (402: a la cuenta no le quedan sorteos oficiales que alcancen) y
 * `sin-alta`, que no viene del Worker: lo dice el sitio antes de pedir la firma de una cuenta sin acceso al modo Oficial.
 */
export type MotivoDelPortero = "cupo-cuenta" | "cupo-ip" | "fondo" | "apagado" | "cerrado" | "no-permitida" | "cuenta-ajena" | "origen" | "fallaria" | "fee-alta" | "rechazada" | "red" | "interno" | "sin-sorteos" | "sin-alta" | "solo-por-servicio" | "recursos" | "muchos-fallos" | "desconocido";

/**
 * El portero no pagó. Lo que importa de su respuesta, sin el XDR ni la cuenta. `errorKey` lo traduce a
 * lo que ve la persona (`errAnchor.portero*`).
 *
 * `reintentable`: se puede volver a mandar la MISMA transacción ya (un corte del portero con la red, un
 * error suyo). Lo demás es un no: nada quedó en el aire, y mandarla otra vez no cambia nada.
 */
export class ErrorPortero extends Error {
  readonly motivo: MotivoDelPortero;
  readonly estado: number;
  readonly que?: "sellos" | "sorteos";
  readonly liberaEn?: number;
  readonly max?: number;
  readonly razon?: string;
  readonly detalle?: string;
  readonly reintentable: boolean;
  /** Cuando el portero dice que ahora rige otro (`apagado` con `rige:"pollar"`): la próxima vez se pregunta de nuevo. */
  readonly rige?: string;
  /** Con `sin-sorteos`: cuántos sorteos oficiales se le vencieron a la cuenta sin usar. */
  readonly vencieron?: number;

  constructor(motivo: MotivoDelPortero, estado: number, extra: { que?: "sellos" | "sorteos" | undefined; liberaEn?: number | undefined; max?: number | undefined; razon?: string | undefined; detalle?: string | undefined; rige?: string | undefined; vencieron?: number | undefined } = {}) {
    // `fallaria` lleva el error de la simulación (`Error(Contract, #5)`…), para que se lea como cualquier error del contrato.
    super(`portero-${motivo}${extra.razon ? `/${extra.razon}` : ""}${motivo === "fallaria" && extra.detalle ? ` ${extra.detalle}` : ""}`);
    this.name = "ErrorPortero";
    this.motivo = motivo;
    this.estado = estado;
    if (extra.que) this.que = extra.que;
    if (extra.liberaEn !== undefined) this.liberaEn = extra.liberaEn;
    if (extra.max !== undefined) this.max = extra.max;
    if (extra.razon) this.razon = extra.razon;
    if (extra.detalle) this.detalle = extra.detalle;
    if (extra.rige) this.rige = extra.rige;
    if (extra.vencieron !== undefined) this.vencieron = extra.vencieron;
    this.reintentable = motivo === "red" || motivo === "interno";
  }
}

/** Si un error es del portero. Por el nombre y la forma, no solo por la clase: el módulo se baja aparte. */
export function esErrorDelPortero(e: unknown): e is ErrorPortero {
  if (e instanceof ErrorPortero) return true;
  const x = e as { name?: unknown; motivo?: unknown; estado?: unknown } | null;
  return !!x && typeof x === "object" && x.name === "ErrorPortero" && typeof x.motivo === "string" && typeof x.estado === "number";
}

/* ----------------------------------------------------------------- el estado */

export interface CupoDeLaCuenta {
  sellos: { usados: number; max: number; quedan: number };
  sorteos: { usados: number; max: number; quedan: number };
  /** El primer instante del mes que viene, en ms (UTC): cuándo vuelve el cupo. */
  liberaEn: number;
}

/**
 * Lo oficial de la cuenta, que el portero de la red principal suma a `/cupo` con el cobro por uso: si la cuenta está en
 * su libro (`acceso`) y, si está, cuántos sorteos oficiales le quedan y el próximo vencimiento (en ms) con cuántos vencen.
 * `evento` está solo si el portero cuenta el evento entero como uno (`evento-cuenta.ts`): entonces lo que queda son eventos.
 */
export interface OficialDeLaCuenta {
  acceso: boolean;
  sorteos: { quedan: number; proximoVence: { fecha: number; cuantos: number } | null } | null;
  evento?: EventoDeHoy;
}

/**
 * Quién paga ahora, para esta cuenta.
 *
 * - `pollar`: como siempre (también si no hay portero configurado: `configurado: false`).
 * - `portero`: paga el portero. `cupo` trae lo que le queda a la cuenta.
 * - `cerrado`: no se paga con nadie. El portero no contesta, está apagado o le falta configuración.
 *
 * `oficial` está solo si el portero lo mandó (la red principal con el cobro por uso). En Prueba no viene nunca.
 */
export type EstadoDelPatrocinio =
  | { rige: "pollar"; configurado: boolean; oficial?: OficialDeLaCuenta }
  | { rige: "portero"; cupo: CupoDeLaCuenta; oficial?: OficialDeLaCuenta }
  | { rige: "cerrado"; motivo: "sin-respuesta" | "apagado" | "config" | "fondo" };

const numero = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const cuenta = (x: unknown): { usados: number; max: number; quedan: number } => {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  return { usados: numero(o.usados), max: numero(o.max), quedan: numero(o.quedan) };
};

const esConteo = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;

/**
 * El bloque `oficial` de `/cupo`: `undefined` si no vino (Prueba, o el portero sin el cobro por uso) y `null` si vino y no
 * se entiende. Con `acceso` en falso no hay sorteos que contar; con `acceso` y sin un número de sorteos que se entienda,
 * los sorteos quedan en `null` (y quien decide no pide la firma del sello).
 */
function leerOficial(x: unknown): OficialDeLaCuenta | null | undefined {
  if (x === undefined) return undefined;
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.acceso !== "boolean") return null;
  if (!o.acceso) return { acceso: false, sorteos: null };
  const s = (o.sorteos && typeof o.sorteos === "object" ? o.sorteos : {}) as Record<string, unknown>;
  if (!esConteo(s.quedan)) return { acceso: true, sorteos: null };
  const v = (s.proximoVence && typeof s.proximoVence === "object" ? s.proximoVence : null) as Record<string, unknown> | null;
  const proximoVence = v && esConteo(v.fecha) && v.fecha > 0 && esConteo(v.cuantos) ? { fecha: v.fecha, cuantos: v.cuantos } : null;
  const evento = leerEvento(o.evento);
  return { acceso: true, sorteos: { quedan: Math.floor(s.quedan), proximoVence }, ...(evento ? { evento } : {}) };
}

/**
 * Lee la respuesta de `/cupo`. Cualquier cosa que no se entienda es `cerrado`: ante la duda no se paga. Eso vale también
 * para un bloque `oficial` que vino y no se entiende.
 *
 * Primero `rige`, que dice quién paga: con `pollar` se sigue como siempre, sin mirar `prendido` (el Worker lo manda
 * en falso, con `motivo:"pollar"`, porque `prendido` solo dice si el portero paga ahora). Con `portero`, se usa
 * solo si `prendido` es verdadero; si no, cerrado, con el `motivo` (`config`, `apagado`, `fondo`).
 */
export function leerCupo(estado: number, cuerpo: unknown, redEsperada: NetworkName = network.name): EstadoDelPatrocinio {
  if (estado !== 200 || !cuerpo || typeof cuerpo !== "object") return { rige: "cerrado", motivo: "sin-respuesta" };
  const o = cuerpo as Record<string, unknown>;
  // El portero dice de qué red es. Si no es la de este modo, no se le manda nada.
  if (typeof o.red === "string" && o.red !== redEsperada) return { rige: "cerrado", motivo: "sin-respuesta" };
  const oficial = leerOficial(o.oficial);
  if (oficial === null) return { rige: "cerrado", motivo: "sin-respuesta" };
  const conOficial = oficial ? { oficial } : {};
  if (o.rige === "pollar") return { rige: "pollar", configurado: true, ...conOficial };
  if (o.rige !== "portero") return { rige: "cerrado", motivo: "sin-respuesta" };
  if (o.prendido !== true) return { rige: "cerrado", motivo: o.motivo === "config" ? "config" : o.motivo === "apagado" ? "apagado" : o.motivo === "fondo" ? "fondo" : "sin-respuesta" };
  // Sin cuánto le queda a la cuenta no hay nada que decir ni que contar: un cupo que falta no es un cupo de cero.
  const sellos = (o.sellos && typeof o.sellos === "object" ? o.sellos : {}) as Record<string, unknown>;
  if (typeof sellos.quedan !== "number" || !Number.isFinite(sellos.quedan)) return { rige: "cerrado", motivo: "sin-respuesta" };
  return { rige: "portero", cupo: { sellos: cuenta(o.sellos), sorteos: cuenta(o.sorteos), liberaEn: numero(o.liberaEn) }, ...conOficial };
}

/** La última vez que se preguntó, el servicio no contestó a tiempo: la próxima espera menos. */
let seAgotoElTiempo = false;

/**
 * Lo que dijo `/cupo` de la devolución, de UNA cuenta y de cuándo: `devuelve: true` es la promesa de que un sello tardío
 * nuevo de esa cuenta volvería solo. Solo el portero nuevo lo manda: el sitio puede subir antes o después que el portero,
 * y sin el campo la pantalla no promete esa devolución. Lo cambia cada respuesta que se pudo leer. Un error del portero,
 * una respuesta que no se entiende o la de otra cuenta la borran: nunca queda la bandera de otra cuenta ni de un no que
 * ya no vale. Una que no llegó (un corte) no cambia lo que ya se sabía, hasta `VIGENCIA_DE_LA_PROMESA_MS`.
 */
let lectura: { g: string; devuelve: boolean; ms: number } | null = null;

/** Cuánto vale una lectura de `devuelve` para decir algo después de un sello fallido: unos intentos de sello, no más. */
const VIGENCIA_DE_LA_PROMESA_MS = 10 * 60_000;

/** Anota lo que dijo una respuesta de `/cupo` de la cuenta `g`: solo una 200 legible la deja puesta. */
function anotarLectura(g: string, estado: number, cuerpo: unknown): void {
  if (estado === 200 && cuerpo && typeof cuerpo === "object") lectura = { g, devuelve: (cuerpo as { devuelve?: unknown }).devuelve === true, ms: marcaDeTiempo() };
  else lectura = null;
}

/**
 * Si el portero anunció en `/cupo` que un sello tardío nuevo de esta cuenta volvería solo (ver arriba). Es `false` sin
 * lectura, con la de otra cuenta, con una vieja y con un portero de antes. Con `desde` (la `marcaDeTiempo` de un fallo en la
 * cadena), solo vale una lectura hecha en ese instante o después: un sí de antes del fallo no cuenta, porque ese
 * mismo fallo pudo gastar el tope del día o el del sorteo, y prometer de más es peor que mandar a escribir.
 */
export function porteroDevuelveLosSellosTardios(g: string, desde = 0): boolean {
  return !!lectura && lectura.g === g && lectura.devuelve && lectura.ms >= desde && Date.now() - lectura.ms <= VIGENCIA_DE_LA_PROMESA_MS;
}

/**
 * Lo que dice el portero de UN sello que falló en la cadena: `devuelto` (el sorteo de ese sello, el de ese hash, ya volvió
 * a la cuenta), `devuelve` (la promesa de arriba, recién leída) y `quedan` (los sellos que le quedan a la cuenta, o `null`
 * si no se supo: lo que decide si se la invita a sellar otra vez). Pregunta a `/cupo` sin la caché y con el hash del sello
 * que el sitio mandó. Con un portero de antes, que ignora el hash, `devuelto` es `false`: nunca se dice que algo volvió
 * sin que el portero lo haya dicho de ese intento. Si no contesta o contesta algo que no se entiende (un 429, un 5xx, un cuerpo ilegible), es `null`, no toca lo que se sabía y quien
 * llama usa lo que ya sabía (`porteroDevuelveLosSellosTardios`).
 *
 * Contando por evento, un sello que no había gastado nada vuelve como `sinNadaQueDevolver`. Ese intento también está resuelto, y las
 * frases en eventos lo dicen sin prometer que volvió nada. Con las frases en sorteos no vale: dicen que volvió uno.
 */
export async function devolucionDeEsteIntento(g: string, hash: string, o: OpcionesDeEstado = {}): Promise<{ devuelto: boolean; devuelve: boolean; quedan: number | null } | null> {
  const { url } = configDe(o);
  if (!url || !g || !/^[0-9a-f]{64}$/i.test(hash)) return null;
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TOPE_CUPO_DEL_INTENTO_MS);
  try {
    const r = await (o.fetch ?? fetch)(`${url}/v1/patrocinio/cupo?cuenta=${encodeURIComponent(g)}&hash=${hash.toLowerCase()}`, { method: "GET", cache: "no-store", signal: control.signal });
    let cuerpo: unknown = null;
    try {
      cuerpo = await r.json();
    } catch {
      /* sin cuerpo que se entienda */
    }
    // Solo una 200 legible cambia lo que se sabía: un 429, un 5xx o un cuerpo que no se entiende no borran la promesa
    // de antes de esta cuenta (que sigue valiendo por `VIGENCIA_DE_LA_PROMESA_MS`).
    if (r.status !== 200 || !cuerpo || typeof cuerpo !== "object") return null;
    anotarLectura(g, r.status, cuerpo);
    const c = cuerpo as { devuelve?: unknown; devuelto?: unknown; sinNadaQueDevolver?: unknown };
    const cupo = leerCupo(r.status, cuerpo);
    return { devuelto: c.devuelto === true || (c.sinNadaQueDevolver === true && hablaDeEventos()), devuelve: c.devuelve === true, quedan: cupo.rige === "portero" ? cupo.cupo.sellos.quedan : null };
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Pregunta a `/cupo`. Lanza si no contesta a tiempo.
 *
 * Después de una espera entera sin respuesta, la próxima espera menos. Con la dirección por defecto (`porDefecto`) eso
 * dura hasta que el servicio conteste: sin respuesta rige Pollar, así que cortar rápido no frena a nadie. Sin ella, no
 * contestar es `cerrado` y frena el sello: la espera corta vale una sola vez, y la siguiente vuelve a ser entera, para
 * que una demora suelta no deje el sello cerrado hasta recargar la página con un servicio que contesta en 2 o 3 s.
 */
async function preguntar(url: string, g: string, f: Fetch, porDefecto: boolean): Promise<EstadoDelPatrocinio> {
  const control = new AbortController();
  const tope = seAgotoElTiempo ? TOPE_CUPO_TRAS_CAIDA_MS : TOPE_CUPO_MS;
  if (!porDefecto) seAgotoElTiempo = false;
  const reloj = setTimeout(() => control.abort(), tope);
  try {
    const r = await f(`${url}/v1/patrocinio/cupo?cuenta=${encodeURIComponent(g)}`, { method: "GET", cache: "no-store", signal: control.signal });
    seAgotoElTiempo = false;
    let cuerpo: unknown = null;
    try {
      cuerpo = await r.json();
    } catch {
      /* sin cuerpo que se entienda: cerrado */
    }
    anotarLectura(g, r.status, cuerpo);
    return leerCupo(r.status, cuerpo);
  } catch (e) {
    if (control.signal.aborted && tope === TOPE_CUPO_MS) seAgotoElTiempo = true;
    throw e;
  } finally {
    clearTimeout(reloj);
  }
}

interface Guardado {
  g: string;
  /** Cuándo se supo (la respuesta del portero), para quien no quiere usar algo de hace mucho (`ultimoEstado`). */
  desde: number;
  hasta: number;
  estado: EstadoDelPatrocinio;
}
let guardado: Guardado | null = null;
/** Quién regía la última vez que se le preguntó al portero, para qué cuenta y en qué red (`ultimoQueRigio`). */
let rigio: { g: string; red: NetworkName; rige: EstadoDelPatrocinio["rige"] } | null = null;
let enCurso: { g: string; p: Promise<EstadoDelPatrocinio> } | null = null;

export interface OpcionesDeEstado {
  /** No usar lo que se supo hace poco: preguntar de nuevo. */
  forzar?: boolean;
  /** Nadie la pidió: si el servicio no contesta, queda lo que ya se sabía de esta cuenta y la página no se entera. */
  callada?: boolean;
  fetch?: Fetch;
  ahora?: () => number;
  /** Dirección del portero, si no es la del entorno (las pruebas). */
  url?: string | null;
  /** La dirección es la de por defecto (`patrocinio-config.ts`): sin respuesta, rige Pollar. Solo con `url`. */
  porDefecto?: boolean;
  /** La red por la que se pregunta, si no es la del modo vigente (las pruebas). */
  red?: NetworkName;
}

/** La dirección del portero y si es la de por defecto, según lo que se pasó o el entorno. */
function configDe(o: OpcionesDeEstado): { url: string | null; porDefecto: boolean } {
  return o.url === undefined ? configDelPortero() : { url: o.url, porDefecto: o.porDefecto === true };
}

/** Vuelve a esperar el tope entero la próxima vez que se pregunte (las pruebas; en la página, una respuesta lo hace sola). */
export function olvidarLaCaida(): void {
  seAgotoElTiempo = false;
}

/** Olvida lo que se supo del portero (cambió la cuenta, o se acaba de gastar un sello). */
export function olvidarElEstado(): void {
  guardado = null;
}

/**
 * Quién rige para esta cuenta y, si es el portero, lo que le queda. Sin portero configurado no consulta nada.
 * Lo último que se supo vale `VIGENCIA_MS` (`forzar` no lo usa); las preguntas en curso se comparten, también con `forzar`.
 */
export async function estadoDelPatrocinio(g: string | null | undefined, o: OpcionesDeEstado = {}): Promise<EstadoDelPatrocinio> {
  const config = configDe(o);
  const url = config.url;
  if (!url) return { rige: "pollar", configurado: false };
  const quien = g || CUENTA_DE_CONSULTA;
  const red = o.red ?? network.name;
  const ahora = (o.ahora ?? Date.now)();
  if (!o.forzar && guardado && guardado.g === quien && guardado.hasta > ahora) return guardado.estado;
  // Una consulta en curso se espera, también con `forzar`: dos preguntas seguidas no son dos esperas.
  if (enCurso && enCurso.g === quien) return enCurso.p;
  const f = o.fetch ?? fetch;
  const p = preguntar(url, quien, f, config.porDefecto)
    .catch((): EstadoDelPatrocinio => ({ rige: "cerrado", motivo: "sin-respuesta" }))
    .then((estado) => {
      if (enCurso?.p === p) enCurso = null;
      const sinRespuesta = estado.rige === "cerrado" && estado.motivo === "sin-respuesta";
      // Con la dirección por defecto, un portero que no contesta no frena a nadie: rige Pollar, sin error a la vista.
      const rige: EstadoDelPatrocinio = config.porDefecto && sinRespuesta ? { rige: "pollar", configurado: false } : estado;
      if (o.callada && sinRespuesta && guardado?.g === quien) return rige;
      // Un "cerrado" por no contestar no se guarda: la próxima pregunta vuelve a intentar.
      guardado = sinRespuesta ? null : { g: quien, desde: ahora, hasta: ahora + VIGENCIA_MS, estado };
      // Una pregunta sin respuesta no borra lo que se sabía de esta cuenta en esta red. Si no se sabía nada, queda lo que rige sin él.
      if (guardado || rigio?.g !== quien || rigio.red !== red) rigio = { g: quien, red, rige: rige.rige };
      avisar(quien, rige);
      return rige;
    });
  enCurso = { g: quien, p };
  return p;
}

/**
 * Lo último que se supo de esta cuenta, sin preguntar nada. Con `maxEdadMs`, solo si se supo hace menos que eso: lo de antes es
 * como no saber (el portero pudo pasar a regir, o dejar de regir).
 */
export function ultimoEstado(g: string | null | undefined, o: { maxEdadMs?: number; ahora?: () => number } = {}): EstadoDelPatrocinio | null {
  if (!guardado || guardado.g !== (g || CUENTA_DE_CONSULTA)) return null;
  if (o.maxEdadMs !== undefined && (o.ahora ?? Date.now)() - guardado.desde > o.maxEdadMs) return null;
  return guardado.estado;
}

/**
 * Quién regía para esta cuenta la última vez que el portero contestó, sin preguntar nada. Si nunca contestó, lo que rige sin su
 * respuesta, y `null` si todavía no terminó ninguna pregunta por esta cuenta en esta red (la misma cuenta existe en las dos, y en
 * cada una paga quien paga). A diferencia de
 * `ultimoEstado`, no se olvida cuando un sello gasta el cupo: eso cambia lo que queda, no quién paga. Sirve para elegir cuánto
 * margen darle a una ronda, no para decidir quién paga: eso lo vuelve a preguntar `elegirPatrocinador` al mandar.
 */
export function ultimoQueRigio(g: string, red: NetworkName = network.name): { rige: EstadoDelPatrocinio["rige"] } | null {
  return rigio && rigio.g === g && rigio.red === red ? { rige: rigio.rige } : null;
}

/** La página se entera de que cambió lo que queda (la línea de "Te quedan…"). */
function avisar(g: string, estado: EstadoDelPatrocinio): void {
  if (typeof document === "undefined" || typeof document.dispatchEvent !== "function" || typeof CustomEvent === "undefined") return;
  document.dispatchEvent(new CustomEvent("tinkazo:patrocinio", { detail: { cuenta: g, estado } }));
}

/* ------------------------------------------------------------- el patrocinador */

export interface Patrocinador {
  readonly nombre: "pollar" | "portero";
  /**
   * `true`: la billetera firma sin patrocinio y esta capa manda la transacción firmada (portero).
   * `false`: la billetera firma y manda de una vez (Pollar).
   */
  readonly firmaAntes: boolean;
  /**
   * Manda la transacción. Con el portero, `xdr` es la firmada. Con Pollar es la que se le entrega para que
   * la firme y la mande. Devuelve el hash y cómo la tomó la red (`PENDING` o `DUPLICATE`). Con Pollar, `antesDeFirmar` y
   * `justoAntesDeAbrir` van a la billetera (`signAndSubmit`).
   */
  mandar(xdr: string, antesDeFirmar?: () => void, justoAntesDeAbrir?: () => void): Promise<RespuestaEnvio & { hash: string }>;
  /** Quién rige y lo que le queda a la cuenta. */
  consultar(g: string): Promise<EstadoDelPatrocinio>;
}

/** Una billetera que firma y manda de una vez, como la de Pollar. */
export interface BilleteraQueManda {
  signAndSubmit(xdr: string, antesDeFirmar?: () => void, justoAntesDeAbrir?: () => void): Promise<string>;
}

/** El camino de hoy: Pollar firma y paga. */
export function crearPollar(wallet: BilleteraQueManda, o: OpcionesDeEstado = {}): Patrocinador {
  return {
    nombre: "pollar",
    firmaAntes: false,
    mandar: async (xdr, antesDeFirmar, justoAntesDeAbrir) => {
      const hash = await (justoAntesDeAbrir ? wallet.signAndSubmit(xdr, antesDeFirmar, justoAntesDeAbrir) : antesDeFirmar ? wallet.signAndSubmit(xdr, antesDeFirmar) : wallet.signAndSubmit(xdr));
      return { status: "PENDING", hash };
    },
    consultar: (g) => estadoDelPatrocinio(g, o),
  };
}

const ESTADOS_QUE_DICE_EL_PORTERO = new Set(["PENDING", "DUPLICATE"]);

/** Traduce un no del portero a su error. */
export function errorDeRespuesta(estado: number, cuerpo: unknown): ErrorPortero {
  const o = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
  const texto = (x: unknown): string | undefined => (typeof x === "string" && x ? x.slice(0, 200) : undefined);
  const motivo = texto(o.motivo);
  const extra = {
    que: o.que === "sorteos" ? ("sorteos" as const) : o.que === "sellos" ? ("sellos" as const) : undefined,
    liberaEn: typeof o.liberaEn === "number" ? o.liberaEn : undefined,
    max: typeof o.max === "number" ? o.max : undefined,
    razon: texto(o.razon),
    detalle: texto(o.detalle) ?? texto(o.codigo),
    rige: texto(o.rige),
    vencieron: typeof o.vencieron === "number" && Number.isFinite(o.vencieron) ? o.vencieron : undefined,
  };
  const conocido: Record<string, MotivoDelPortero> = {
    "cupo-cuenta": "cupo-cuenta",
    "cupo-ip": "cupo-ip",
    fondo: "fondo",
    apagado: "apagado",
    "no-permitida": "no-permitida",
    "cuenta-ajena": "cuenta-ajena",
    origen: "origen",
    fallaria: "fallaria",
    "fee-alta": "fee-alta",
    rechazada: "rechazada",
    red: "red",
    interno: "interno",
    // 402: a la cuenta no le quedan sorteos oficiales que alcancen (la red principal con el cobro por uso).
    "sin-sorteos": "sin-sorteos",
    // Lo que declara la transacción no cuadra con la simulación del portero, y un sorteo que ya falló demasiadas veces en la red.
    recursos: "recursos",
    "muchos-fallos": "muchos-fallos",
  };
  // El sorteo de una lista sellada con la llave de quien organiza lo manda solo el servicio (detrás de VITE_LLAVE, apagada: el armado
  // borra esta línea): `grabar-sorteo.ts` lo sigue por ahí.
  if ((import.meta.env.VITE_LLAVE === "1" || import.meta.env.VITE_LLAVE === "prueba") && motivo === "solo-por-servicio") return new ErrorPortero("solo-por-servicio", estado, extra);
  const m = (motivo && conocido[motivo]) || (estado === 502 ? "red" : estado >= 500 ? "interno" : "desconocido");
  return new ErrorPortero(m, estado, extra);
}

/** El portero: manda la transacción firmada y cuenta lo que queda. */
export function crearPortero(url: string, o: OpcionesDeEstado = {}): Patrocinador {
  const f = o.fetch ?? fetch;
  return {
    nombre: "portero",
    firmaAntes: true,
    async mandar(xdr) {
      // Un corte de red o el tope de tiempo se dejan como están: quien manda los trata como "quizás llegó".
      const r = await f(`${url}/v1/patrocinio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xdr }),
        signal: senalConPlazo(TOPE_PAGO_MS),
      });
      let cuerpo: unknown = null;
      try {
        cuerpo = await r.json();
      } catch {
        /* sin cuerpo */
      }
      const c = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
      if (r.status !== 200) {
        // El portero ya no rige (se apagó o lo devolvieron a Pollar): la próxima vez se le pregunta de nuevo.
        if (r.status === 503) olvidarElEstado();
        throw errorDeRespuesta(r.status, cuerpo);
      }
      const hash = typeof c.hash === "string" ? c.hash : "";
      const status = typeof c.status === "string" && ESTADOS_QUE_DICE_EL_PORTERO.has(c.status) ? c.status : "PENDING";
      if (!/^[0-9a-f]{64}$/i.test(hash)) throw new ErrorPortero("interno", 200, { detalle: "sin-hash" });
      // Se gastó un sello: lo que queda cambió, y la línea de la página lo muestra sin preguntar otra vez. Con lo oficial
      // (los sorteos que gasta cada sello) no se adivina: se olvida y la próxima vez se pregunta.
      const previo = guardado && guardado.estado.rige === "portero" ? guardado : null;
      if (previo && previo.estado.rige === "portero" && previo.estado.oficial) {
        olvidarElEstado();
      } else if (previo && previo.estado.rige === "portero" && typeof c.quedan === "number") {
        const cupo = previo.estado.cupo;
        const quedanSorteos = typeof c.quedanSorteos === "number" ? c.quedanSorteos : cupo.sorteos.quedan;
        const nuevo: EstadoDelPatrocinio = {
          rige: "portero",
          cupo: { ...cupo, sellos: { ...cupo.sellos, quedan: c.quedan, usados: Math.max(0, cupo.sellos.max - c.quedan) }, sorteos: { ...cupo.sorteos, quedan: quedanSorteos, usados: Math.max(0, cupo.sorteos.max - quedanSorteos) } },
        };
        guardado = { ...previo, estado: nuevo };
        avisar(previo.g, nuevo);
      } else {
        olvidarElEstado();
      }
      return { status, hash: hash.toLowerCase() };
    },
    consultar: (g) => estadoDelPatrocinio(g, { ...o, url }),
  };
}

/**
 * Quién paga a esta cuenta ahora. Lanza `ErrorPortero("cerrado")` si no se sabe o no se puede: antes de
 * pedirle a la persona que firme nada.
 */
export async function elegirPatrocinador(g: string, wallet: BilleteraQueManda, o: OpcionesDeEstado = {}): Promise<Patrocinador> {
  const { url, porDefecto } = configDe(o);
  // En la red principal, la regla de quién paga la pone el portero y nadie más: sin él, Pollar no queda como quien paga
  // sin regla (cada firma de una cuenta de Google le cuesta créditos a Tinkazo). Cerrado antes de pedir ninguna firma.
  if (!url && (o.red ?? network.name) === "mainnet") throw new ErrorPortero("cerrado", 0, { detalle: "sin-portero" });
  // Con portero y sin dirección de la cuenta no se pregunta nada: el cupo sería el de una cuenta que no es de la persona.
  // Con la dirección por defecto el portero no es condición: sin cuenta que contar, rige Pollar, como antes de que existiera.
  if (url && !g && porDefecto) return crearPollar(wallet, { ...o, url, porDefecto });
  if (url && !g) throw new ErrorPortero("cerrado", 0, { detalle: "sin-cuenta" });
  const opciones = { ...o, url, porDefecto };
  const estado = await estadoDelPatrocinio(g, opciones);
  if (estado.rige === "pollar") return crearPollar(wallet, opciones);
  if (estado.rige === "cerrado" || !url) throw new ErrorPortero("cerrado", 0, { detalle: estado.rige === "cerrado" ? estado.motivo : "sin-url" });
  return crearPortero(url, opciones);
}
