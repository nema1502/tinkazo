import type { Frozen } from "../state";

/** Dónde quedan los juegos de cada sorteo sellado en este navegador (`juegos-del-sorteo.ts`). Aparte, para que Mis sorteos los borre sin traer el sorteo. */
const CLAVE = "tinkazo.juegos-del-sorteo";
/** Cuántos sorteos se recuerdan: alcanza para los que quedaron a medias. */
const RECORDAR = 20;

export type Cual = Pick<Frozen, "listHash" | "round">;
/** El de todos, y los premios que tienen el suyo. */
export interface Juegos {
  readonly todos: string;
  readonly propios: readonly (readonly [premio: string, juego: string])[];
}
const claveDe = (f: Cual): string => `${f.listHash}:${f.round}`;

function anotados(): [string, Juegos][] {
  try {
    const l = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x): x is [string, Juegos] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1]?.todos === "string" && Array.isArray(x[1].propios)) : [];
  } catch {
    return [];
  }
}

/** Los juegos de ese sorteo, si se sellaron en este navegador. Se leen antes de ponerlo en la pantalla, que anota los que vienen de fábrica. */
export const losJuegosDe = (f: Cual): Juegos | null => anotados().find(([k]) => k === claveDe(f))?.[1] ?? null;

/** Esos sorteos se borraron de este navegador (`history.ts`): sus premios, que van acá con su nombre, también. */
export function olvidarLosJuegosDe(sorteos: readonly Cual[]): void {
  const seVan = new Set(sorteos.map(claveDe)), l = anotados(), quedan = l.filter(([k]) => !seVan.has(k));
  if (quedan.length === l.length) return;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(quedan));
  } catch {
    /* sin almacenamiento no había nada */
  }
}

/** Reemplaza lo anotado de ese sorteo. */
export function anotarLosDe(f: Cual, j: Juegos): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify([...anotados().filter(([k]) => k !== claveDe(f)), [claveDe(f), j]].slice(-RECORDAR)));
  } catch {
    /* sin almacenamiento, sale con el juego de siempre */
  }
}
