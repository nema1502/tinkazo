import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { listHash } from "../protocol/canonical";
import { chainCommitment, lineOfPosition, selectEligible, sortedOut } from "../protocol/v3";

/**
 * Las líneas de la lista del evento y las posiciones de quienes pueden salir.
 *
 * La línea es el número de alguien en la lista de toda la noche, y no cambia nunca. La posición es su lugar entre quienes
 * pueden salir en una tanda, que es lo que recibe el show: ahí no están quienes ya ganaron ni quienes se fueron. Las cuentas
 * son las del protocolo (docs/protocolo-v3.md §6 y §7), y este es el único archivo del evento que las llama.
 */

/** Las líneas que pueden salir, en orden: la posición `p` del show es la línea `lineasQueEntran(…)[p]`. */
export function lineasQueEntran(cantidad: number, afuera: Iterable<number>): number[] {
  const fuera = new Set(sortedOut(cantidad, afuera));
  return Array.from({ length: cantidad }, (_, i) => i).filter((i) => !fuera.has(i));
}

/** De la posición en el show a la línea de la lista. `afuera` va de menor a mayor. */
export const lineaDePosicion = (posicion: number, afuera: readonly number[]): number => lineOfPosition(posicion, afuera);

/** De la línea de la lista a la posición en el show, o null si esa línea no puede salir. */
export function posicionDeLinea(linea: number, afuera: readonly number[]): number | null {
  return afuera.includes(linea) ? null : linea - afuera.filter((f) => f < linea).length;
}

/** Lo que define la elección de una tanda, además de su número. */
export interface TandaPorElegir {
  readonly huella: string;
  readonly cantidad: number;
  readonly afuera: readonly number[];
  readonly lugares: number;
}

/** Las líneas elegidas con la semilla de la tanda: primero los premios, después los suplentes. */
export function elegir(semilla: string, tanda: TandaPorElegir): number[] {
  return selectEligible(hexToBytes(semilla), hexToBytes(tanda.huella), tanda.cantidad, tanda.afuera, tanda.lugares).selected;
}

/**
 * La huella de quienes llegan en una tanda, desde la segunda. Entra como dato: lleva un secreto por tanda, para que nadie
 * adivine un nombre suelto probando, y esa cuenta es del protocolo.
 */
export type HuellaDeLosQueLlegan = (lineas: readonly string[], tanda: number) => Uint8Array;

export interface HuellaDeLaTanda {
  /** La huella de lo que se suma, como va en el sello. */
  readonly sumados: string;
  /** La huella de la lista entera hasta esta tanda. */
  readonly huella: string;
  readonly cantidad: number;
}

/** La huella de una tanda a partir de la anterior (§6). Sin tanda anterior, es la de la lista entera, como en la v2. */
export function huellaDeLaTanda(
  anterior: { readonly huella: string; readonly cantidad: number; readonly tanda: number } | null,
  suman: readonly string[],
  deLosQueLlegan: HuellaDeLosQueLlegan,
): HuellaDeLaTanda {
  if (anterior === null) {
    const huella = bytesToHex(listHash([...suman]));
    return { sumados: huella, huella, cantidad: suman.length };
  }
  if (suman.length === 0) return { sumados: "00".repeat(32), huella: anterior.huella, cantidad: anterior.cantidad };
  const sumados = deLosQueLlegan(suman, anterior.tanda + 1);
  const cantidad = anterior.cantidad + suman.length;
  return { sumados: bytesToHex(sumados), huella: bytesToHex(chainCommitment(hexToBytes(anterior.huella), sumados, cantidad)), cantidad };
}
