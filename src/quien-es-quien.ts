import { laListaCerrada } from "./lista-cerrada";
import { modesVisible } from "./modos/bandera";
import { contar, nombreDePersona } from "./participaciones";
import { clave, type Clave } from "./personajes/clave";
import { clavesDeAUna } from "./personajes/lista";

/**
 * Quién es quién en una lista: el personaje de cada persona. Es la única regla, y la usan todos: la herramienta, los juegos, la foto,
 * el video, el celular y la página de comprobar. Quien se vio jugando con un gorro rojo lleva ese gorro rojo en su comprobante.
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
  if (unicas.length <= SIN_REPETIR) (yield* clavesDeAUna(unicas)).forEach((k, i) => de.set(unicas[i], k));
  else for (const p of unicas) {
    de.set(p, clave(p));
    yield;
  }
  return personas.map((p) => de.get(p) ?? null);
}

/** Cuántas listas se recuerdan: la de la herramienta y las que se ven en Mis sorteos. */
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
  const { unicas } = leer(lineas, porPersona), cual = JSON.stringify(unicas);
  if (guardadas.has(cual)) return;
  const deAUna = dePersonas(unicas);
  let desde = performance.now();
  for (;;) {
    const { done, value } = deAUna.next();
    if (done) return recordar(cual, value);
    if (performance.now() - desde < TRAMO) continue;
    await new Promise((listo) => setTimeout(listo));
    if (!sigue()) return;
    desde = performance.now();
  }
}

/** Cómo se lee la lista: qué persona es cada línea, y cada una una vez. */
function leer(lineas: readonly string[], porPersona: boolean): { persona: (linea: string) => string; unicas: string[] } {
  const varias = porPersona && contar(lineas, true).personas !== lineas.length;
  const persona = (n: string): string => (varias ? nombreDePersona(n) : n);
  return { persona, unicas: [...new Set(lineas.map(persona))] };
}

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
  const { persona, unicas } = leer(lineas, porPersona), claves = clavesDeLaGente(unicas);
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
