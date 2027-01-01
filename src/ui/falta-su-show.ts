import type { Entry } from "./history";

/**
 * Lo mínimo de `show-por-ver.ts`, sin nada más atrás: la página donde un equipo sigue su registro pregunta lo mismo que Mis sorteos, y en un
 * celular pesa cada cosa que baja (`scripts/peso-participar.mjs`).
 */
const claveDe = (e: Pick<Entry, "listHash" | "round">): string => `tinkazo.se-quien-gano.${e.listHash}.${e.round}`;

/** Se tocó Ver quién ganó: ese sorteo ya no se calla en este aparato. */
export function yaSeQuienGano(e: Entry): void {
  try {
    localStorage.setItem(claveDe(e), "1");
  } catch {
    /* sin almacenamiento tampoco hay sorteos anotados */
  }
}
export function seToco(e: Entry): boolean {
  try {
    return localStorage.getItem(claveDe(e)) !== null;
  } catch {
    return true;
  }
}

/** Este aparato lo jugó y no terminó de mostrarlo. Los de antes no anotaban cuánto se vio: se vieron enteros. */
export const faltaSuShow = (e: Entry): boolean => !e.noCoincide && e.vistos !== undefined && e.vistos < e.numWinners && !seToco(e);
