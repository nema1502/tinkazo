/**
 * Qué se hace con lo que hay en la cuenta de los depósitos de alguien que espera su pack. Puro: sin red, sin base y sin reloj.
 *
 * Manda el saldo, nunca cuántos envíos fueron: no hay adelanto que cuidar y hay una sola compra esperando.
 */
import type { ClaveDeRed } from "../../../../src/cuenta-para-pagar/redes";

export type QueHacer =
  /** Alcanza, con lo que ya firmó. `pone`: lo que va por nuestra cuenta, en la misma transacción. */
  | { que: "cobrar"; red: ClaveDeRed; llego: number; pone: number }
  /** Alcanza, y hace falta su huella: llegó por la otra red, o le falta un poco y no hay con qué completarlo. */
  | { que: "toque"; red: ClaveDeRed; llego: number; monto: number; porQue: "comision" | "red" | null }
  /** Llegó algo y no alcanza. `red`: donde más hay, que es adonde conviene mandar el resto. */
  | { que: "falta"; red: ClaveDeRed; llego: number; falta: number }
  | { que: "nada" };

export interface LoQueHay {
  precio: number;
  /** Lo más que ponemos. */
  perdona: number;
  /** En qué red vale lo que ya firmó, o null si no vale en ninguna. */
  firmada: ClaveDeRed | null;
  /** Lo que tiene sin destino en cada red, en el orden en que se ofrecen, y cuánto hay en esa red para completar. */
  redes: ReadonlyArray<{ red: ClaveDeRed; hay: number; fondo: number }>;
}

export function decidir(p: LoQueHay): QueHacer {
  const minimo = p.precio - p.perdona;
  const suya = p.redes.find((r) => r.red === p.firmada);
  if (suya && suya.hay >= p.precio) return { que: "cobrar", red: suya.red, llego: suya.hay, pone: 0 };
  const falta = suya ? p.precio - suya.hay : 0;
  // Sin pedirle nada antes que con un toque, aunque por la otra red haya llegado entero.
  if (suya && suya.hay >= minimo && suya.fondo >= falta) return { que: "cobrar", red: suya.red, llego: suya.hay, pone: falta };
  const conToque = p.redes.find((r) => r.hay >= p.precio) ?? suyaPrimero(p).find((r) => r.hay >= minimo && r.hay > 0);
  if (conToque) {
    const monto = Math.min(conToque.hay, p.precio);
    const otra = p.firmada !== null && conToque.red !== p.firmada;
    return { que: "toque", red: conToque.red, llego: conToque.hay, monto, porQue: otra ? "red" : monto < p.precio ? "comision" : null };
  }
  const mas = [...p.redes].sort((a, b) => b.hay - a.hay)[0];
  return mas && mas.hay > 0 ? { que: "falta", red: mas.red, llego: mas.hay, falta: p.precio - mas.hay } : { que: "nada" };
}

const suyaPrimero = (p: LoQueHay): LoQueHay["redes"] => [...p.redes].sort((a, b) => Number(b.red === p.firmada) - Number(a.red === p.firmada));

/** Para qué alcanza lo que hay en una cuenta de los depósitos, de lo más grande a lo más chico. */
export const paraCualesAlcanza = <T extends { dolares: number }>(productos: readonly T[], hay: number, perdona: number): T[] => productos.filter((p) => hay >= p.dolares - perdona).sort((a, b) => b.dolares - a.dolares);

/** Desde cuándo puede volver a recibir quien sacó más que `tope` en la semana, o null si puede ahora. */
export function desdeCuando(mandado: ReadonlyArray<{ monto: number; ms: number }>, tope: number, semanaMs: number): number | null {
  let suma = mandado.reduce((n, x) => n + x.monto, 0);
  if (suma <= tope) return null;
  const libera = mandado.find((x) => (suma -= x.monto) <= tope);
  return (libera?.ms ?? 0) + semanaMs;
}
