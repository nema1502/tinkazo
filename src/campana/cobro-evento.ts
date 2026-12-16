import { comisionDe } from "./comision-cuenta";

/**
 * El costo del evento de una campaña de personas: hasta cuántas personas se anotan (el `aforo` del texto firmado) y lo que se
 * cobra por eso. Puro, sin pantalla ni red y todo en `bigint` de stroops: lo cargan la sala, el panel de quien organiza y el
 * armador, así los tres hacen la misma cuenta y solo puede diferir la configuración.
 *
 * Son dos cobros, cada uno con su interruptor, y los dos nacen apagados:
 *
 * - `enMano`: la campaña de personas con premio en mano se activa sola al pagar el evento, y no paga nada más.
 * - `conDolares`: la campaña de personas con premios en dólares paga el evento además del costo del servicio de hoy.
 *
 * Con la configuración en `null`, o con el cobro de su modo apagado, cada campaña se cobra exactamente como hoy. Una campaña de
 * cuentas nunca paga el evento ni lleva `aforo`.
 */

/** Los tamaños que tienen precio. */
export const AFOROS_CON_PRECIO = [150, 300] as const;
export type AforoConPrecio = (typeof AFOROS_CON_PRECIO)[number];

/** Lo menos y lo más que puede decir el `aforo` de un texto firmado. El máximo es el tope de personas de una sala. */
export const AFORO_MINIMO = 2;
export const AFORO_MAXIMO = 300;

/** La configuración ya leída: los dos interruptores y lo que cuesta cada tamaño, en stroops. */
export interface CobroDelEvento {
  enMano: boolean;
  conDolares: boolean;
  precios: Readonly<Record<AforoConPrecio, bigint>>;
}

/** Qué paga una campaña por el evento: nada, el precio de su tamaño, o no se puede activar sola por ese campo. */
export type EventoDeLaCampana =
  | { tipo: "sin-evento" }
  | { tipo: "evento"; aforo: AforoConPrecio; precio: bigint }
  | { tipo: "no-se-activa"; campo: "premio_en_mano" | "aforo" };

/** Lo que el cobro del evento mira de una campaña. */
export interface LoQueMiraElEvento {
  identidad?: "persona";
  enMano: boolean;
  aforo?: number;
}

/** ¿Es un `aforo` que un texto firmado puede traer? Un entero de 2 a 300. */
export const esAforo = (x: unknown): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= AFORO_MINIMO && x <= AFORO_MAXIMO;

const esAforoConPrecio = (x: unknown): x is AforoConPrecio => (AFOROS_CON_PRECIO as readonly unknown[]).includes(x);

/**
 * Lo que paga una campaña por el evento:
 *
 * - De cuentas: nunca.
 * - De personas con premio en mano: con su cobro apagado no se activa sola (campo `premio_en_mano`, lo de hoy). Prendido, paga el
 *   precio de su tamaño, y sin tamaño o con uno que no tiene precio no se activa sola (campo `aforo`).
 * - De personas con dólares: con su cobro apagado no paga el evento (lo de hoy). Prendido, igual que el premio en mano.
 */
export function eventoDeLaCampana(c: LoQueMiraElEvento, cobro: CobroDelEvento | null): EventoDeLaCampana {
  if (c.identidad !== "persona") return { tipo: "sin-evento" };
  if (cobro === null || !(c.enMano ? cobro.enMano : cobro.conDolares)) {
    return c.enMano ? { tipo: "no-se-activa", campo: "premio_en_mano" } : { tipo: "sin-evento" };
  }
  if (!esAforoConPrecio(c.aforo)) return { tipo: "no-se-activa", campo: "aforo" };
  const precio = cobro.precios[c.aforo];
  if (typeof precio !== "bigint" || precio <= 0n) return { tipo: "no-se-activa", campo: "aforo" };
  return { tipo: "evento", aforo: c.aforo, precio };
}

/**
 * El servicio entero de una campaña, que viaja en un solo pago: con premio en mano es el evento y nada más, y si no es la
 * comisión de siempre más el evento. Con el evento en cero y sin premio en mano es exactamente `comisionDe`. Un premio en mano
 * sin precio no tiene servicio: lanza, así nadie firma uno por cero.
 */
export function servicioDeLaCampana(
  c: { premios: readonly bigint[]; enMano: boolean },
  pb: bigint,
  minimo: bigint,
  evento: bigint,
): bigint {
  if (evento < 0n) throw new Error("cobro-evento: precio negativo");
  if (c.enMano) {
    if (evento <= 0n) throw new Error("cobro-evento: premio en mano sin precio");
    return evento;
  }
  return comisionDe(c.premios, pb, minimo) + evento;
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
