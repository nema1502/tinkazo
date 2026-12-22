/**
 * Los premios que llevan un número: se elige tocando y el nombre se escribe solo, como lo escribiría una persona. En español va en
 * bolivianos y en inglés en dólares. El USDC es siempre USDC, y el descuento, un porcentaje.
 *
 * El monto es parte del nombre y nada más. Elegirlo no aparta, no cobra y no manda plata.
 */

import type { Lang } from "../idioma";
import type { Dibujo } from "./dibujos";

export type ConMonto = "usdc" | "vale" | "efectivo" | "descuento";

/** Los montos para tocar, de menor a mayor. El primero que se propone es el segundo, para que se vea que hay más y menos. */
export const MONTOS: Readonly<Record<ConMonto, Readonly<Record<Lang, readonly number[]>>>> = {
  usdc: { es: [5, 10, 20, 50, 100], en: [5, 10, 20, 50, 100] },
  vale: { es: [50, 100, 200, 500], en: [10, 20, 50, 100] },
  efectivo: { es: [50, 100, 200, 500], en: [10, 20, 50, 100] },
  descuento: { es: [10, 20, 30, 50], en: [10, 20, 30, 50] },
};

export const llevaMonto = (cual: Dibujo): cual is ConMonto => cual in MONTOS;

const plata = (monto: number, idioma: Lang): string => (idioma === "es" ? `Bs ${monto}` : `$${monto}`);

/** Lo que dice el botón de un monto. */
export const etiquetaDeMonto = (cual: ConMonto, monto: number, idioma: Lang): string =>
  cual === "usdc" ? `${monto} USDC` : cual === "descuento" ? `${monto}%` : plata(monto, idioma);

/** El nombre del premio con su monto. Sin decir cuál, el que se propone primero. */
export function conMonto(cual: ConMonto, idioma: Lang, monto: number = MONTOS[cual][idioma][1] ?? 0): string {
  const cuanto = etiquetaDeMonto(cual, monto, idioma), es = idioma === "es";
  if (cual === "vale") return es ? `Vale de ${cuanto}` : `${cuanto} gift card`;
  if (cual === "efectivo") return es ? `${cuanto} en efectivo` : `${cuanto} cash`;
  if (cual === "descuento") return es ? `${cuanto} de descuento` : `${cuanto} off`;
  return cuanto;
}

/** Qué monto de los que se tocan tiene ese nombre, para mostrarlo elegido, o `undefined` si la persona escribió otra cosa. */
export const montoDe = (cual: ConMonto, nombre: string, idioma: Lang): number | undefined =>
  MONTOS[cual][idioma].find((monto) => conMonto(cual, idioma, monto) === nombre.trim());
