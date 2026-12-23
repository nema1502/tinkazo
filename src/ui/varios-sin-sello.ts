/**
 * Varios ganadores en un sorteo sin sello. Con sello, cuántos ganaron lo guarda el contrato. Sin sello no hay contrato: el
 * comprobante lo lleva en `numWinners` (protocolo §8). Uno armado antes no lo trae, y ahí el único dato que los cuenta es
 * el texto del premio, cuando trae uno por lugar («1.er premio: Bici, 2.º premio: Termo»).
 *
 * Solo lee: la huella, la ronda y quién sale en cada lugar no cambian.
 */
import { MAX_WINNERS } from "../protocol/select";
import { lugaresDeMeta } from "./lugares-de-meta";

/** Cuántas personas ganaron según el texto del premio: hasta el último lugar escrito, y una si no hay lugares o no entran en la lista. */
export function cuantosDiceElPremio(premio: string, personas: number): number {
  const ultimo = Math.max(1, ...(lugaresDeMeta(premio) ?? []).map((l) => l.lugar));
  return ultimo <= Math.min(personas, MAX_WINNERS) ? ultimo : 1;
}

/** Cuántos lugares rehace la verificación cuando no hay sello: lo que dice el comprobante y, si no lo trae, lo que cuenta el premio. */
export const cuantosGanaron = (p: { numWinners?: number; prize?: unknown; names?: unknown }): number =>
  p.numWinners ?? cuantosDiceElPremio(String(p.prize ?? ""), Array.isArray(p.names) ? p.names.length : 0);

/** El campo que se le suma al comprobante sin sello. No va cuando el premio ya cuenta una sola persona: ese enlace queda como siempre. */
export const ganadoresDelComprobante = (personas: number, ganaron: number, premio: string): { numWinners?: number } =>
  ganaron > 1 || cuantosDiceElPremio(premio, personas) !== ganaron ? { numWinners: ganaron } : {};
