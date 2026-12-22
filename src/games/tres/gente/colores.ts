/**
 * Los colores de cada persona. Una pieza dice el tono de cada cara con un número, y acá se decide qué color es ese número para
 * alguien: la ropa va del color de esa persona, el mismo de toda la vida (`colorDePersona`), con otros dos que se llevan bien.
 *
 * La piel es una sola para todos, arcilla clara, a propósito: nada habla del color de piel de nadie. El amarillo no aparece en
 * ninguna paleta, porque es de quien ganó.
 */
import type { Clave } from "../../../personajes/clave";
import { SEPARADOR } from "../../../personajes/clave";
import { colorDePersona } from "../../../personajes/color";
import type { Eleccion } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";

const NOMBRES = ["piel", "pielSombra", "rubor", "tinta", "blanco", "boca", "ceja", "iris", "pelo", "peloOsc", "peloLuz", "ropa", "ropaOsc", "ropaDet", "dos", "dosOsc", "tres", "crema", "pantalon", "pantalonOsc", "zapato", "suela", "gorro", "gorroOsc", "gorroDet", "metal", "metalOsc", "vidrio", "correa", "marco", "adentro", "banda"] as const;
export type NombreDeTono = (typeof NOMBRES)[number];
/** El número de cada tono. */
export const T = /* @__PURE__ */ (() => Object.fromEntries(NOMBRES.map((n, i) => [n, i])))() as Readonly<Record<NombreDeTono, number>>;
/** Cuántos tonos tiene una persona. */
export const TONOS = 32;

export const mezclar = (a: number, b: number, k: number): number => {
  const c = (d: number): number => Math.round(((a >> d) & 255) * (1 - k) + ((b >> d) & 255) * k) << d;
  return c(16) | c(8) | c(0);
};
const NOCHE = 0x1b1030, LUZ = 0xfff4e4;

/** Los cuatro acentos de la marca, sin el amarillo. Con el de alguien van otros dos, y el orden dice cuáles se llevan mejor. */
const ACENTOS: Readonly<Record<string, readonly number[]>> = {
  "#e93d9c": [0xe93d9c, 0x12b3a2, 0x7a5af0, 0xff8b3d],
  "#ff7a1a": [0xff7a1a, 0x7352ea, 0x0fae9c, 0xf0559f],
  "#00a896": [0x00a896, 0xff7f33, 0xee4d9f, 0x7a5af0],
  "#6c4ce0": [0x6c4ce0, 0xff7f33, 0x14b8a6, 0xf0559f],
};
/** El hueco neutro, para quien no tiene un nombre: todo en el gris de la marca. */
const NEUTRO: readonly number[] = [0x8d8577, 0x6b655b, 0xb3aa99, 0xcfc6b4];

/** Castaños: el de siempre, el más oscuro y el más claro. */
const PELOS = { oscuro: [0x5b3421, 0x764428], claro: [0xad6c3e, 0x9d5c31] } as const;
const PANTALONES = [0x33386f, 0x3f62a8, 0x5a3a2c, 0x4a2d62, 0x225a58] as const;

export const PIEL = 0xf2b78f;

/** Los colores de alguien, en el orden de `T`. */
export function paletaDe(clave: Clave | null, e: Eleccion | null): number[] {
  const nombre = (clave ?? "").split(SEPARADOR)[0] ?? "", azar = (que: string, n: number): number => semilla(`${que} ${nombre}`) % n;
  const acentos = (clave && ACENTOS[colorDePersona(clave)]) || NEUTRO, cual = azar("segundo", 3);
  const [uno = 0, a = 0, b = 0, c = 0] = acentos, dos = [a, b, c][cual] as number, tres = [b, a, a][cual] as number;
  const claro = e?.tonoCuerpo === "claro", ropa = claro ? mezclar(uno, LUZ, 0.16) : uno;
  const pelo = clave ? PELOS[e?.tonoPelo === "claro" && !/gor|som|boi|chu|lan|aur|rev/.test(e.pelo) ? "claro" : "oscuro"][azar("castano", 2)] as number : 0x8d8577;
  const gorro = e?.tonoPelo === "claro" ? mezclar(dos, LUZ, 0.2) : mezclar(dos, NOCHE, 0.12);
  const pantalon = clave ? PANTALONES[azar("pantalon", PANTALONES.length)] as number : 0x6b655b, zapato = azar("zapato", 2) ? dos : tres;
  const piel = clave ? PIEL : 0xb3aa99;
  const p: Record<NombreDeTono, number> = {
    piel, pielSombra: mezclar(piel, 0x9c4a2c, 0.42), rubor: mezclar(piel, 0xf0524a, 0.42), tinta: 0x1d1230, blanco: 0xfffaf0, boca: 0xe8604f, ceja: mezclar(pelo, NOCHE, 0.55), iris: mezclar(pelo, 0xc98a55, 0.5),
    pelo, peloOsc: mezclar(pelo, NOCHE, 0.4), peloLuz: mezclar(pelo, 0xffc99a, 0.24),
    ropa, ropaOsc: mezclar(ropa, NOCHE, 0.36), ropaDet: claro ? mezclar(uno, NOCHE, 0.42) : LUZ,
    dos, dosOsc: mezclar(dos, NOCHE, 0.36), tres, crema: LUZ,
    pantalon, pantalonOsc: mezclar(pantalon, NOCHE, 0.4), zapato, suela: LUZ,
    gorro, gorroOsc: mezclar(gorro, NOCHE, 0.36), gorroDet: e?.tonoPelo === "claro" ? mezclar(uno, NOCHE, 0.08) : LUZ,
    metal: 0x3a3450, metalOsc: 0x241d38, vidrio: 0x8fe0ea, correa: mezclar(tres, NOCHE, 0.25), marco: 0x1d1230, adentro: mezclar(ropa, NOCHE, 0.62), banda: uno,
  };
  // El hueco neutro va liso: sin rubor, sin dibujo en la ropa y sin nada claro que llame la atención.
  if (!clave) Object.assign(p, { rubor: piel, ropaDet: ropa, crema: a, suela: b, dos: uno, tres: uno });
  return NOMBRES.map((n) => p[n]);
}

/** Lo que no cambia con el oro: los ojos, las líneas y los dientes. Así la cara se lee igual. */
const IGUALES: ReadonlySet<number> = /* @__PURE__ */ (() => new Set([T.tinta, T.blanco, T.marco, T.metalOsc]))();
const ORO: readonly (readonly [number, number])[] = [[0, 0x9a5a08], [0.3, 0xd98e0a], [0.6, 0xffc629], [0.85, 0xffdf7e], [1, 0xfff3c4]];

/** Los de quien gana: la misma persona entera en oro. */
export function enOro(paleta: readonly number[]): number[] {
  return paleta.map((c, i) => {
    if (IGUALES.has(i)) return c;
    const k = (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255, j = Math.max(1, ORO.findIndex(([h]) => h >= k)), [d, desde] = ORO[j - 1] as readonly [number, number], [h, hasta] = ORO[j] as readonly [number, number];
    return mezclar(desde, hasta, (k - d) / (h - d));
  });
}
