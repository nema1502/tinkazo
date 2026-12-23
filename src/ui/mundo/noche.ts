import { sinGrabar } from "../../ensayo-modo";
import { modesVisible } from "../../modos/bandera";
import type { Clave } from "../../personajes/clave";
import { verifyRoundAsync } from "../../protocol/firma";
import { bytesToHex, randomnessOf } from "../../protocol/quicknet";
import { resultadoDelSello } from "../../sorteo-local";
import { app, type Drawn, type Frozen } from "../../state";
import { network } from "../../stellar/config";
import { paraMostrar } from "../../equipos/etiquetas";
import { newDraw, retomarElResultado, type LoQueSeDeja } from "../draw";
import { resumeFrozen } from "../freeze";
import { premioDeLugarEn } from "../lugares-de-meta";
import { ordenDeMuestra } from "../orden-de-premios";
import { crearGentio, type Gentio } from "../show/gentio";
import { ESCENA_LISTA, pantallaDelShow } from "../show/enganche";

/**
 * Lo que va saliendo en el evento (#773): el resultado a la vista y los de antes cuando alguien no estaba y su premio se sorteó de
 * nuevo. Con esto la repisa sigue mostrando a quién le tocó cada premio, quien no estaba puede volver, y recargar la página deja
 * todo en el mismo lugar.
 *
 * No decide nada ni guarda a nadie como ganador. En la pestaña queda la lista sellada con el número público, y quién ganó se vuelve
 * a calcular con la misma cuenta de siempre (`../../sorteo-local.ts`), con la firma del número comprobada: si algo no cierra, no se
 * muestra. Los ejemplos (la demo, el ensayo, el stand) no guardan nada.
 */

/** Un premio que se sorteó o se va a sortear, y a quién le tocó si ya se vio. */
export interface Salida {
  /** Su lugar en lo sellado, contando desde cero. */
  readonly lugar: number;
  readonly premio: string;
  /** Quién, o `null` si todavía no salió. */
  readonly quien: { readonly nombre: string; readonly clave: Clave | null } | null;
  /** El orden en que sale, contando desde uno, y de cuántos. */
  readonly va: number;
  readonly de: number;
  /** De un sorteo anterior del mismo evento: ya no se vuelve a sortear. Con su comprobante. */
  readonly anterior: boolean;
  readonly enlace: string;
  /** A quién reemplaza. */
  readonly enLugarDe: string;
}

interface Paso {
  frozen: Frozen;
  drawn: Drawn;
  falto: string;
  lugar: number;
  enlace: string;
}

const CLAVE = "tinkazo.mundo.noche";
/** Lo más que se espera al volver a comprobar el número. Si no termina queda la lista sellada, y se sortea como siempre. */
export const TOPE_DE_REPONER_MS = 8000;
/** Se está volviendo a un sorteo después de recargar: hasta saber si ya había salido, nada se puede tocar. */
let reponiendo = false;
export const seEstaReponiendo = (): boolean => reponiendo;
/** Los resultados de antes, del más viejo al más nuevo: en cada uno faltó alguien. */
let pila: Paso[] = [];
/** Mientras un resultado vuelve a su lugar, lo que se deja no se anota. */
let volviendo = false;

const gentios = new WeakMap<Frozen, { idioma: string; g: Gentio; nombres: string[] }>();
function gentioDe(f: Frozen): { g: Gentio; nombres: string[] } {
  const idioma = document.documentElement.lang, ya = gentios.get(f);
  if (ya?.idioma === idioma) return ya;
  const nombres = paraMostrar(f.names), nuevo = { idioma, nombres, g: crearGentio(nombres, modesVisible()) };
  gentios.set(f, nuevo);
  return nuevo;
}

/** Los premios de un sorteo en el orden en que salen, con quién ganó los que ya se vieron. */
export function salidasDe(frozen: Frozen, drawn: Drawn | null, vistos = drawn ? (drawn.revelados ?? drawn.winners.length) : 0): Salida[] {
  const { g, nombres } = gentioDe(frozen), total = drawn?.winners.length ?? frozen.numWinners ?? 1;
  return ordenDeMuestra(total, frozen.prize).map((lugar, i) => {
    const linea = i < vistos ? nombres[drawn?.winners[lugar] ?? -1] : undefined;
    return {
      lugar, va: i + 1, de: total, anterior: false, enlace: "", enLugarDe: "",
      premio: premioDeLugarEn(frozen.prize, lugar + 1) ?? frozen.prize,
      quien: linea === undefined ? null : { nombre: g.persona(linea), clave: g.clave(linea) },
    };
  });
}

/** Todo lo del evento: lo que quedó de los sorteos de antes y, si hay un sello, los premios de ahora. `revelado`: su primer resultado ya se vio. */
export function loQueSale(revelado: boolean): Salida[] {
  const antes = pila.flatMap((p) => salidasDe(p.frozen, p.drawn).filter((s) => s.quien && s.quien.nombre !== p.falto).map((s) => ({ ...s, anterior: true, enlace: p.enlace })));
  if (!app.frozen) return antes;
  const enLugarDe = quienPuedeVolver();
  return [...antes, ...salidasDe(app.frozen, revelado ? app.drawn : null).map((s) => ({ ...s, enLugarDe }))];
}

/** Las que entran en la repisa. Si son demasiadas se van las más viejas: se ve a quien acaba de ganar, con los que siguen, y al final el premio mayor. */
export function lasQueEntran(todas: readonly Salida[], tope: number): Salida[] {
  const desde = Math.max(0, Math.min(todas.length, todas.filter((s) => s.quien).length + 5) - tope);
  return todas.slice(desde, desde + tope);
}

/** El último resultado en el que faltó alguien. */
const elDeAntes = (): Paso | undefined => pila[pila.length - 1];
/** Quién no estaba en el último cambio, si todavía puede volver. */
export const quienPuedeVolver = (): string => elDeAntes()?.falto ?? "";

/* ------------------------------------------------------------- en la pestaña */
interface Foto {
  sello: Omit<Frozen, "raffleId" | "v3"> & { raffleId?: string };
  /** El número público, por su ronda y su firma: lo demás sale de ahí. */
  firma?: string;
  drawn?: Omit<Drawn, "beacon" | "winners">;
  falto?: string;
  lugar?: number;
  enlace?: string;
}
interface Guardada {
  red: string;
  pila: Foto[];
  ahora: Foto | null;
}

function fotoDe(frozen: Frozen, drawn: Drawn | null): Foto {
  const { raffleId, v3: _v3, ...sello } = frozen;
  const { beacon, winners: _w, ...resto } = drawn ?? { beacon: null, winners: [] };
  return { sello: { ...sello, ...(raffleId !== undefined ? { raffleId: String(raffleId) } : {}) }, ...(beacon ? { firma: beacon.signature, drawn: resto } : {}) };
}

function deLaFoto(f: Foto): { frozen: Frozen; drawn: Drawn | null } {
  const { raffleId, ...sello } = f.sello, frozen: Frozen = { ...sello, ...(raffleId !== undefined ? { raffleId: BigInt(raffleId) } : {}) };
  if (!f.firma) return { frozen, drawn: null };
  const beacon = { round: frozen.round, signature: f.firma, randomness: bytesToHex(randomnessOf(f.firma)) };
  const winners = resultadoDelSello({ listHash: frozen.listHash, count: frozen.names.length, numWinners: frozen.numWinners ?? 1 }, beacon);
  return { frozen, drawn: { ...f.drawn, beacon, winners } };
}

let anotado = "";
/** Anota dónde está el evento, si cambió. `revelado`: antes de que la sala vea a nadie, el resultado no se anota. */
export function recordarLaNoche(revelado: boolean): void {
  if (volviendo || sinGrabar()) return;
  const drawn = revelado ? app.drawn : null, { frozen } = app;
  // Un sorteo de un evento del contrato nuevo no se sabe reponer desde acá. Lo anotado era de otro: al recargar pasaría por el de ahora.
  if (frozen?.v3 || pila.some((p) => p.frozen.v3)) return olvidarLoAnotado();
  const ahora = [frozen?.listHash, frozen?.ts, String(frozen?.raffleId), drawn?.beacon.round, drawn?.revelados, drawn?.guardado, drawn?.noCoincide, drawn?.drawTx, pila.length].join("|");
  if (ahora === anotado) return;
  anotado = ahora;
  try {
    if (!frozen && !pila.length) return sessionStorage.removeItem(CLAVE);
    const todo: Guardada = {
      red: network.name,
      pila: pila.map((p) => ({ ...fotoDe(p.frozen, p.drawn), falto: p.falto, lugar: p.lugar, enlace: p.enlace })),
      ahora: frozen ? fotoDe(frozen, drawn) : null,
    };
    sessionStorage.setItem(CLAVE, JSON.stringify(todo));
  } catch {
    /* sin lugar en la pestaña, el evento dura lo que la página, y Mis sorteos lo tiene igual */
  }
}

function olvidarLoAnotado(): void {
  anotado = "";
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento tampoco había nada */
  }
}

let laPaginaSola = new AbortController();
/** El mundo se fue y la página sigue sola: lo anotado vale para recargar, hasta que empieza otro sorteo que acá nadie anota. */
export function dejarDeAnotar(): void {
  laPaginaSola = new AbortController();
  for (const e of ["tinkazo:se-deja", "tinkazo:sellado"]) document.addEventListener(e, olvidarLoAnotado, { signal: laPaginaSola.signal });
}

function leer(): Guardada | null {
  try {
    const g = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as Guardada | null;
    return g && g.red === network.name && Array.isArray(g.pila) ? g : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------- volver a su lugar */
/** Pone un sello en la página por el camino de siempre (`resumeFrozen`), que vuelve a mirar que la lista dé la misma huella. */
function ponerElSello(f: Frozen): boolean {
  resumeFrozen({
    names: f.names, listHash: f.listHash, sealedAt: f.ts, prize: f.prize, round: f.round, numWinners: f.numWinners ?? 1,
    ...(f.raffleId !== undefined ? { id: String(f.raffleId) } : {}), ...(f.sealTx ? { sealTx: f.sealTx } : {}), ...(f.sinSello ? { sinSello: true } : {}), ...(f.logo ? { logo: f.logo } : {}),
  });
  if (app.frozen?.listHash !== f.listHash || app.frozen.ts !== f.ts) return false;
  if (f.sinCuenta) app.frozen.sinCuenta = true;
  if (f.selladaConLlave) app.frozen.selladaConLlave = true;
  return true;
}

/** La escena de quien ganó todavía no bajó: se le cuenta al llegar (`oirLaNoche`). */
let sinContarle = false;
/** La escena de quien ganó vuelve a saber a quién se reemplazó y quiénes siguen: se le cuenta de nuevo, en orden. */
function contarleALaEscena(): void {
  const pantalla = pantallaDelShow(), { frozen, drawn } = app;
  sinContarle = !pantalla;
  if (!pantalla) return;
  pantalla.noEstaba(null);
  for (const p of pila) {
    app.frozen = p.frozen;
    app.drawn = p.drawn;
    pantalla.noEstaba({ nombre: p.falto, premio: p.frozen.prize });
  }
  app.frozen = frozen;
  app.drawn = drawn;
}

/** Al volver a la herramienta después de recargar: el mismo sello, con lo que ya había salido. Devuelve si repuso algo. */
export async function reponerLaNoche(): Promise<boolean> {
  if (sinGrabar() || app.frozen || pila.length) return false;
  const g = leer();
  if (!g) return false;
  volviendo = reponiendo = true;
  try {
    const antes = g.pila.map((f) => ({ ...deLaFoto(f), falto: f.falto ?? "", lugar: f.lugar ?? -1, enlace: f.enlace ?? "" }));
    pila = antes.flatMap((p) => (p.drawn && p.falto ? [{ ...p, drawn: p.drawn }] : []));
    const { frozen, drawn } = g.ahora ? deLaFoto(g.ahora) : { frozen: null, drawn: null };
    if (frozen && ponerElSello(frozen) && drawn) {
      const sello = app.frozen;
      // El número se vuelve a comprobar antes de decir quién ganó. Si no cierra queda la lista sellada, y se sortea como siempre.
      const cierra = verifyRoundAsync(drawn.beacon.round, drawn.beacon.signature).catch(() => false), tope = new Promise<false>((r) => setTimeout(() => r(false), TOPE_DE_REPONER_MS));
      if ((await Promise.race([cierra, tope])) && app.frozen === sello && !app.drawn) retomarElResultado(drawn);
    }
    contarleALaEscena();
    // La espera en grande baja ya: si después se corta internet, volver al viaje igual anda.
    if (app.frozen && !app.drawn) void import("../espera").catch(() => undefined);
    return pila.length > 0 || app.frozen !== null;
  } catch (e) {
    // Lo guardado no se entiende: queda la herramienta como recién abierta, y Mis sorteos tiene el sorteo.
    console.warn("[mundo] no se pudo volver al sorteo", e);
    pila = [];
    return false;
  } finally {
    volviendo = reponiendo = false;
  }
}

/** ¿Hay un sorteo de esta pestaña esperando volver a su lugar? */
export const hayNochePorReponer = (): boolean => !sinGrabar() && !app.frozen && !pila.length && leer() !== null;

/**
 * Volvió: quien no estaba aparece. Su resultado vuelve tal como estaba, con su comprobante, y el sorteo del reemplazo, si se llegó a
 * hacer, deja de estar a la vista y sigue en Mis sorteos.
 */
export function volvio(): boolean {
  const p = elDeAntes();
  if (!p) return false;
  volviendo = true;
  try {
    if (app.drawn) newDraw("rechazado");
    if (app.drawn || !ponerElSello(p.frozen)) return false;
    pila = pila.slice(0, -1);
    retomarElResultado(p.drawn);
    contarleALaEscena();
    return true;
  } finally {
    volviendo = false;
  }
}

/** Escucha lo que se deja al pasar de un sorteo a otro. Devuelve cómo dejar de oír. */
export function oirLaNoche(alCambiar: () => void): () => void {
  const oir = (e: Event): void => {
    if (volviendo) return;
    const { frozen, drawn, falto, lugar, enlace } = (e as CustomEvent<LoQueSeDeja>).detail;
    pila = falto ? [...pila, { frozen, drawn, falto, lugar, enlace }] : [];
    if (!pantallaDelShow()) sinContarle = true;
    alCambiar();
  };
  const fuera = new AbortController(), en = { signal: fuera.signal };
  document.addEventListener("tinkazo:se-deja", oir, en);
  // La escena baja con la página quieta, y al recargar llega después que lo guardado. También si llegó mientras el mundo no estaba.
  const llego = (): void => { if (sinContarle) contarleALaEscena(); };
  document.addEventListener(ESCENA_LISTA, llego, en);
  llego();
  return () => fuera.abort();
}

/** Lo usan las pruebas: como recién abierta. */
export function olvidarLaNoche(): void {
  laPaginaSola.abort();
  pila = [];
  anotado = "";
}
