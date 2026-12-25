import { laListaCerrada } from "./lista-cerrada";
import { modesVisible } from "./modos/bandera";
import { contar, nombreDePersona } from "./participaciones";
import { claveSola, VESTIDOR, type Clave } from "./personajes/clave";
import { clavesDeAUna } from "./personajes/lista";

/**
 * Quién es quién en una lista: el personaje de cada persona. Es la única regla, y la usan todos: la herramienta, los juegos, la foto,
 * el video, el celular y la página de comprobar. Quien eligió su personaje va como eligió, salvo en la página de comprobar: el comprobante no
 * lleva lo elegido, y ahí cada persona sale con el de su nombre.
 *
 * Sale de la lista entera y en su orden, así que no dice nada de quién gana, y quien tiene la misma lista llega a lo mismo. Con varias
 * participaciones, una persona tiene un solo personaje. Quien no se llama igual letra por letra es otra persona, como en el sello.
 */

/**
 * Hasta cuántas personas se cuida que no haya dos iguales: hace falta mirar la lista entera, y con miles cada nombre que entra se
 * haría esperar. Con más, dos iguales no se notan y cada quien tiene la figura de su nombre.
 */
export const SIN_REPETIR = 300;

/** El personaje de cada una de estas personas, sin recordar nada. Quien está dos veces es una sola. */
export function clavesDePersonas(personas: readonly (string | null | undefined)[]): (Clave | null)[] {
  const deAUna = dePersonas(personas);
  for (;;) {
    const { done, value } = deAUna.next();
    if (done) return value;
  }
}

function* dePersonas(personas: readonly (string | null | undefined)[]): Generator<undefined, (Clave | null)[], undefined> {
  const unicas = [...new Set(personas)], de = new Map<string | null | undefined, Clave | null>();
  let claves: (Clave | null)[] = [];
  if (unicas.length <= SIN_REPETIR) claves = yield* clavesDeAUna(unicas);
  else for (const p of unicas) {
    claves.push(claveSola(p));
    yield;
  }
  // Quien eligió su personaje va como eligió. Los lugares de los demás ya están buscados, y no cambian por eso.
  (VESTIDOR.lista?.(claves, unicas) ?? claves).forEach((k, i) => de.set(unicas[i], k));
  return personas.map((p) => de.get(p) ?? null);
}

/** Cuántas listas se recuerdan: la de la herramienta y las últimas que se cargaron. */
const LISTAS = 24;
const guardadas = new Map<string, readonly (Clave | null)[]>();
/**
 * Lo mismo, y recuerda las últimas listas. Cada una se arma una vez, al cargarla: cuando se toca Sortear, el show encuentra lo que la
 * herramienta ya tenía y no trabaja en ese momento.
 */
export function clavesDeLaGente(personas: readonly string[]): readonly (Clave | null)[] {
  const cual = JSON.stringify(personas), claves = guardadas.get(cual) ?? clavesDePersonas(personas);
  recordar(cual, claves);
  return claves;
}

let version = 0;
/** Alguien cambió su personaje: las listas se arman de nuevo cuando se pidan. */
export function olvidarLaGente(): void {
  guardadas.clear();
  ultima = null;
  version++;
}
/** Sube cada vez que alguien cambia de personaje. Quien recuerda a la gente por su lista de nombres la suma a su llave: con los mismos nombres ya puede ser otra cara. */
export const versionDeLaGente = (): number => version;

function recordar(cual: string, claves: readonly (Clave | null)[]): void {
  // La que se acaba de usar queda última: la que sale es la que hace más que nadie mira.
  guardadas.delete(cual);
  guardadas.set(cual, claves);
  if (guardadas.size > LISTAS) guardadas.delete(guardadas.keys().next().value ?? "");
}

/** Cuánto se trabaja sin soltar la página, en ms. */
const TRAMO = 8;
/**
 * Deja lista a la gente de una lista sin trabar la página, de a tramos: después, `quienEsQuien` la encuentra hecha. Es para donde la lista
 * aparece de golpe y se puede estar tocando. `sigue` dice si todavía hace falta: al destildar a alguien, la lista ya es otra.
 */
export async function alistarLaGente(lineas: readonly string[], sigue: () => boolean = () => true, porPersona = modesVisible()): Promise<void> {
  const deAUna = alistarDeAUna(lineas, porPersona);
  await aTramos(deAUna, sigue);
}

/** Hace el trabajo de a tramos, y devuelve lo que salió. `null` si en el medio dejó de hacer falta. */
async function aTramos<T>(deAUna: Generator<undefined, T, undefined>, sigue: () => boolean): Promise<T | null> {
  let desde = performance.now();
  for (;;) {
    const { done, value } = deAUna.next();
    if (done) return value;
    if (performance.now() - desde < TRAMO) continue;
    await new Promise((listo) => setTimeout(listo));
    if (!sigue()) return null;
    desde = performance.now();
  }
}

/** Lo mismo, soltando después de cada persona: para quien reparte el trabajo a su manera, como un juego con la página quieta. */
export function* alistarDeAUna(lineas: readonly string[], porPersona = modesVisible()): Generator<undefined, void, undefined> {
  const { unicas } = leer(lineas, porPersona), cual = JSON.stringify(unicas);
  if (!guardadas.has(cual)) recordar(cual, yield* dePersonas(unicas));
}

/**
 * Lo mismo que `quienEsQuien`, de a tramos y sin recordar la lista: para quien mira muchas listas que no son la del sorteo de ahora (Mis
 * sorteos, la página de un evento). Así ninguna de ellas saca a la del sorteo, que el show espera encontrar hecha.
 */
export async function quienEsQuienDeATramos(lineas: readonly string[], sigue: () => boolean = () => true, porPersona = modesVisible()): Promise<QuienEsQuien | null> {
  const leida = leer(lineas, porPersona), claves = guardadas.get(JSON.stringify(leida.unicas)) ?? (await aTramos(dePersonas(leida.unicas), sigue));
  return claves && armar(leida, claves);
}

/** Cómo se lee la lista: qué persona es cada línea, y cada una una vez. */
interface Leida { readonly persona: (linea: string) => string; readonly unicas: readonly string[] }
function leer(lineas: readonly string[], porPersona: boolean): Leida {
  const varias = porPersona && contar(lineas, true).personas !== lineas.length;
  const persona = (n: string): string => (varias ? nombreDePersona(n) : n);
  return { persona, unicas: [...new Set(lineas.map(persona))] };
}

/** De qué persona es cada línea de esta lista: con varias participaciones, su nombre sin el número de cada vez. */
export const personaDeCadaLinea = (lineas: readonly string[], porPersona = modesVisible()): ((linea: string) => string) => leer(lineas, porPersona).persona;

export interface QuienEsQuien {
  /** La persona de una línea, sin el número de cada vez. */
  persona(linea: string): string;
  /** Su personaje, por su línea o por su nombre. `null` si no está en la lista o no tiene un nombre que mostrar. */
  clave(linea: string): Clave | null;
  /** ¿Está en esta lista? */
  esta(linea: string): boolean;
  /** Una por persona, en el orden de la lista. */
  readonly todos: readonly { readonly nombre: string; readonly clave: Clave | null }[];
}

export function quienEsQuien(lineas: readonly string[], porPersona = modesVisible()): QuienEsQuien {
  const leida = leer(lineas, porPersona);
  return armar(leida, clavesDeLaGente(leida.unicas));
}

let ultima: { readonly de: string; readonly gente: QuienEsQuien } | null = null;
/** Lo mismo, y recuerda la última lista: para quien la pregunta muchas veces seguidas, como el show. Si alguien cambia de personaje, se arma de nuevo. */
export function laGenteDe(lineas: readonly string[]): QuienEsQuien {
  const de = lineas.join("\n");
  if (ultima?.de !== de) ultima = { de, gente: quienEsQuien(lineas) };
  return ultima.gente;
}

function armar({ persona, unicas }: Leida, claves: readonly (Clave | null)[]): QuienEsQuien {
  const de = new Map(unicas.map((n, i) => [n, claves[i] ?? null]));
  return {
    persona,
    clave: (n) => de.get(persona(n)) ?? de.get(n) ?? null,
    esta: (n) => de.has(persona(n)) || de.has(n),
    todos: unicas.map((nombre, i) => ({ nombre, clave: claves[i] ?? null })),
  };
}

/**
 * El personaje de cada línea, en su orden: lo que pide un juego. Al juego del segundo premio le llega la lista sin quien ya ganó, y con
 * esa lista más corta alguien podría cambiar de gorro de un juego al otro: si están todos en la lista cerrada, sale de ella.
 */
export function clavesDeLasLineas(lineas: readonly string[]): (Clave | null)[] {
  const toda = laListaCerrada(), entera = toda && quienEsQuien(toda);
  const q = entera && lineas.every((l) => entera.esta(l)) ? entera : quienEsQuien(lineas);
  return lineas.map((l) => q.clave(l));
}

/** ¿Ya está hecha la gente de esta lista? Entonces `quienEsQuien` la encuentra y no trabaja. */
export function estaAlistada(lineas: readonly string[], porPersona = modesVisible()): boolean {
  return guardadas.has(JSON.stringify(leer(lineas, porPersona).unicas));
}
