import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder } from "../modos/turnos";
import { roundTime } from "../protocol/quicknet";
import type { Entry } from "./history";

/**
 * Quién ganó se descubre en el show (#955): de qué filas de Mis sorteos todavía no se dice. Las que este aparato no terminó de mostrar
 * (`Entry.vistos`) y, durante un día, las que se jugaron en otro, que no se sabe si quien mira ya las vio.
 */
const DURA_S = 86_400;
const claveDe = (e: Entry): string => `tinkazo.se-quien-gano.${e.listHash}.${e.round}`;

/** Se tocó Ver quién ganó: ese sorteo ya no se calla en este aparato. */
export function yaSeQuienGano(e: Entry): void {
  try {
    localStorage.setItem(claveDe(e), "1");
  } catch {
    /* sin almacenamiento tampoco hay sorteos anotados */
  }
}
function seSabe(e: Entry): boolean {
  try {
    return localStorage.getItem(claveDe(e)) !== null;
  } catch {
    return true;
  }
}

/** Desde cuándo se puede saber quién ganó: el sorteo, si la cadena dice cuándo se guardó, o su número. Una lista cerrada ayer puede estar jugándose ahora. */
const saleEn = (e: Entry): number => Math.max(e.sealedAt, roundTime(e.round), e.drawnAt ?? 0);

/** Se jugó en otro aparato: la cadena dice quién ganó, y acá no se anotó nada. */
export const deOtroAparato = (e: Entry): boolean => !!e.winnerIdx?.length && !e.winners?.length && !e.proof && !e.drawTx && e.vistos === undefined;

export function calla(e: Entry): boolean {
  if (e.noCoincide || isSecretSanta(e.count, e.numWinners, e.prize)) return false;
  // Lo de antes no anotaba cuánto se vio: se vio entero.
  if (e.vistos !== undefined) return e.vistos < e.numWinners && !seSabe(e);
  return deOtroAparato(e) && Date.now() / 1000 - saleEn(e) < DURA_S && !isTurnOrder(e.count, e.numWinners, e.prize) && !seSabe(e);
}
