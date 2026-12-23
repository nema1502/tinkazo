import { conTope } from "../tope-del-3d";
import type { Lanzador } from "./tipos";

/**
 * Qué juegos tienen versión en 3D y cómo se lanzan. Sin editar este archivo: cada `<juego>-3d.ts` de esta carpeta que
 * exporte `lanzador3D` queda registrado solo, con el nombre del juego (el id de `Game`: `trompo-3d.ts` es el trompo,
 * `wheel-3d.ts` la ruleta, `teleferico-3d.ts` el teleférico...). Así nueve personas portan nueve juegos y nadie toca el
 * mismo archivo compartido.
 *
 * Cada módulo se baja recién cuando el 3D está prendido y el juego se va a jugar (`import.meta.glob` perezoso): sin la
 * bandera, el 3D no suma nada a lo que baja el sitio. Y three.js viaja en un trozo con nombre propio que todos
 * comparten (`vite.config.ts`), así que se baja una sola vez por sesión.
 *
 * Si el módulo no baja (el wifi del evento se cortó justo), devuelve `null` y el show es el mundo sin WebGL (`../mundo/`).
 */
type Modulo = { lanzador3D?: () => Promise<Lanzador>; preparar3D?: (nombres: readonly string[]) => void };

const MODULOS = import.meta.glob<Modulo>("./*-3d.ts");

const archivoDe = (juego: string): string => `./${juego}-3d.ts`;

/**
 * Lo que baja el módulo en 3D de un juego, o `null` si el juego no está en la lista. El nombre viene de afuera (el enlace,
 * `?pose=`): se busca solo entre lo que la lista tiene como propio, en un `Map`, y se usa solo si es una función. Así un
 * nombre como `__proto__`, `constructor` o `toString` no encuentra nada.
 */
function cargaDe<M>(juego: string, modulos: Record<string, () => Promise<M>>): (() => Promise<M>) | null {
  const carga: unknown = new Map(Object.entries(modulos)).get(archivoDe(juego));
  return typeof carga === "function" ? (carga as () => Promise<M>) : null;
}

/** `true` si el juego tiene versión en 3D (sin bajarla). */
export const tiene3D = (juego: string): boolean => cargaDe(juego, MODULOS) !== null;

/**
 * La versión en 3D del juego lista para lanzar, o null si no hay o no se pudo bajar. `tope`: cuánto se la espera como mucho, en
 * ms (`../tope-del-3d.ts`).
 */
export async function lanzador3D(
  juego: string,
  modulos: Record<string, () => Promise<Modulo>> = MODULOS,
  tope: number | null = null,
): Promise<Lanzador | null> {
  const carga = cargaDe(juego, modulos);
  if (!carga) return null;
  const todo = (async (): Promise<Lanzador | null> => (await (await carga()).lanzador3D?.()) ?? null)().catch((err: unknown) => {
    console.warn("[3d] no bajó", err);
    return null;
  });
  return conTope(todo, tope, null);
}

/**
 * Baja el módulo del juego sin arrancarlo. Con `nombres`, la lista ya cerrada, el juego que sepa hacerlo (`preparar3D`) va armando a su
 * gente de a poco, para no hacerlo todo cuando empieza. Falla solo si el módulo no bajó, y quien lo pidió lo vuelve a pedir (`engine.ts`).
 */
export async function precargar3D(juego: string, modulos: Record<string, () => Promise<Modulo>> = MODULOS, nombres?: readonly string[]): Promise<void> {
  const m = await cargaDe(juego, modulos)?.();
  try {
    if (nombres) m?.preparar3D?.(nombres);
  } catch {
    /* armar a la gente antes es un adelanto: si no sale, el juego la arma al empezar */
  }
}
