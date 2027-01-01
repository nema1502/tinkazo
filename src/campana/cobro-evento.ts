/**
 * Lo que paga una empresa por su sorteo: un solo precio fijo, con premio en mano o en dólares, y hasta cuántas personas entran (el
 * `aforo` del texto firmado). Puro, sin pantalla ni red y todo en `bigint` de stroops: lo cargan la sala, el panel de quien organiza
 * y el armador, así los tres hacen la misma cuenta y solo puede diferir la configuración.
 *
 * Con la configuración en `null` no se cobra y ninguna campaña se activa sola. Lo que se pagó con el precio de antes sigue valiendo
 * (`precio-de-antes.ts`).
 */

/** Lo menos y lo más que puede decir el `aforo` de un texto firmado. El máximo es el tope de personas de una sala. */
export const AFORO_MINIMO = 2;
export const AFORO_MAXIMO = 300;

/** La configuración ya leída (`stellar/evento-config.ts`): lo que cuesta el sorteo, en stroops, y hasta cuántas personas. */
export interface CobroDelEvento {
  precio: bigint;
  personas: number;
}

/** Qué paga una campaña: el precio, con su tamaño si es de personas, o no se puede activar sola por ese campo. */
export type EventoDeLaCampana =
  | { tipo: "sin-evento" }
  | { tipo: "evento"; aforo: number; precio: bigint }
  | { tipo: "no-se-activa"; campo: "premio_en_mano" | "aforo" };

/** Lo que el cobro mira de una campaña. */
export interface LoQueMiraElEvento {
  identidad?: "persona";
  enMano: boolean;
  aforo?: number;
}

/** ¿Es un `aforo` que un texto firmado puede traer? Un entero de 2 a 300. */
export const esAforo = (x: unknown): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= AFORO_MINIMO && x <= AFORO_MAXIMO;

/**
 * Lo que paga una campaña:
 *
 * - De cuentas: `sin-evento`. No lleva tamaño y ya no se activa sola.
 * - De personas, con premio en mano o en dólares: el precio, si su tamaño entra en lo que se vende. Sin tamaño, o con uno más grande,
 *   no se activa sola (campo `aforo`).
 * - Sin el cobro configurado, la de premio en mano no se activa sola (campo `premio_en_mano`) y la de dólares no paga nada por acá.
 */
export function eventoDeLaCampana(c: LoQueMiraElEvento, cobro: CobroDelEvento | null): EventoDeLaCampana {
  if (c.identidad !== "persona") return { tipo: "sin-evento" };
  if (cobro === null) return c.enMano ? { tipo: "no-se-activa", campo: "premio_en_mano" } : { tipo: "sin-evento" };
  if (!esAforo(c.aforo) || c.aforo > cobro.personas) return { tipo: "no-se-activa", campo: "aforo" };
  return { tipo: "evento", aforo: c.aforo, precio: cobro.precio };
}

/** El `aforo` del archivo crudo de una campaña, si trae uno que vale. */
export function aforoDelArchivo(datos: unknown): number | undefined {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return undefined;
  const aforo = (datos as Record<string, unknown>).aforo;
  return esAforo(aforo) ? aforo : undefined;
}

/** La misma campaña con su `aforo` si el archivo lo trae. Sin él, la misma campaña sin tocar. */
export function conAforo<T extends object>(campana: T, datos: unknown): T & { aforo?: number } {
  const aforo = aforoDelArchivo(datos);
  return aforo === undefined ? (campana as T & { aforo?: number }) : { ...campana, aforo };
}

/** ¿Dos respuestas de `eventoDeLaCampana` dicen lo mismo? El tipo, y el tamaño y el precio, o el campo. */
export function mismoEvento(a: EventoDeLaCampana, b: EventoDeLaCampana): boolean {
  if (a.tipo === "evento") return b.tipo === "evento" && a.aforo === b.aforo && a.precio === b.precio;
  if (a.tipo === "no-se-activa") return b.tipo === "no-se-activa" && a.campo === b.campo;
  return b.tipo === "sin-evento";
}
