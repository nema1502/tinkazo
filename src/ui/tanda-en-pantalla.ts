import { ganadoresDeLaTanda } from "../evento-v3/en-pantalla";
import type { Beacon, Frozen } from "../state";
import { mostrarPieza } from "./pieza-fuera";

/**
 * Lo que la pantalla del sorteo hace solo con una tanda de un evento de la v3 (issue 763). Va aparte de `draw.ts` porque un sorteo de
 * la v2 no lo usa: baja al cerrar la lista de una tanda (`bajar-la-tanda.ts`), y la herramienta no lo pide al abrir.
 */

/** Quiénes ganan la tanda, por su puesto en la lista de la pantalla. `cambio` es lo que cambia en la lista cerrada si un premio quedó sin dueño. */
export interface ResultadoDeLaTanda {
  readonly winners: number[];
  readonly cambio: Pick<Frozen, "prize" | "numWinners"> | null;
}

/**
 * El resultado de la tanda con el número ya comprobado. La v3 elige entre todas las líneas del evento y con suplentes, así que quiénes
 * ganan sale de su propia cuenta. Un premio puede quedar sin dueño, porque a los suplentes ya les tocó otro: no está en este
 * resultado y se sortea en otra tanda. Se muestran los demás, cada uno con el suyo (`premioDe` arma el texto con los que quedan).
 */
export function resultadoDeLaTanda(sello: Frozen, beacon: Beacon, premioDe: (premio: string, lugares: readonly number[]) => string): ResultadoDeLaTanda {
  const { ganadores, premios } = ganadoresDeLaTanda(sello, beacon);
  const cambio = ganadores.length < (sello.numWinners ?? 0) ? { prize: premioDe(sello.prize, premios.map((p) => p + 1)), numWinners: ganadores.length } : null;
  return { winners: [...ganadores], cambio };
}

/** La tanda en la línea técnica: los puestos de la pantalla son entre quienes pueden salir, no líneas selladas, así que no van. */
export const lineaDeLaTanda = (t: { evento: string; tanda: number }): string => `event=${t.evento.slice(0, 24)}…, batch=${t.tanda}`;

/**
 * Una tanda todavía no tiene recibo: el comprobante de la v2 diría otra lista y otra cuenta. No queda ningún enlace para compartir ni
 * escanear, tampoco el del resultado anterior.
 */
export function esconderElComprobante(): void {
  for (const id of ["qr-box", "sin-sello-nota"]) {
    const caja = document.getElementById(id);
    if (caja) mostrarPieza(caja, false);
  }
  for (const id of ["btn-whatsapp", "btn-email"]) {
    const a = document.getElementById(id);
    if (!a) continue;
    a.hidden = true;
    a.removeAttribute("href");
  }
}
