import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder } from "../modos/turnos";
import { network } from "../stellar/config";
import type { Entry } from "./history";

/**
 * Qué le falta a un sorteo de Mis sorteos (#744), sin DOM: lo preguntan la tarjeta, el aviso de la herramienta y el panel de la cuenta.
 *
 * Un sorteo empezado siempre se puede seguir. Quién ganó queda decidido con el número, y se anota en ese momento por si la pestaña se
 * cierra. Por eso la fila dice además cuántos premios vio la sala (`Entry.vistos`): los que faltan no se nombran en ningún lado, y se
 * muestran con su juego al seguirlo.
 */

/** Cuánto se duda de lo que se vio de un sorteo hecho en otro aparato: el evento de anoche se sigue hoy a cualquier hora. */
export const DUDA_S = 48 * 3600;

/** Cuánto se ofrece seguirlo al abrir la herramienta, en segundos. Después sigue en Mis sorteos. */
export const RECIEN_S = 24 * 3600;

/** Desde cuándo se cuenta ese rato: el sello o, si después se vio que alguien no estaba, eso. */
export const desdeCuando = (e: Entry): number => e.ausentesEl ?? e.sealedAt;

/** Ya salió el número, acá o en otro aparato. */
export const yaSalio = (e: Entry): boolean => !!(e.winners?.length || e.winnerIdx?.length || e.drawTx);

/**
 * - `sortear`: la lista está sellada y falta el sorteo.
 * - `mostrar`: ya se sabe quién ganó, y la sala no vio todos los premios.
 * - `no-se-sabe`: se sorteó en otro aparato, y este no sabe qué se llegó a ver. Por dos días, o siempre si se selló acá sin mostrar nada.
 * - `reemplazar`: se vio todo, alguien no estaba y nadie dejó todavía ese resultado: falta volver a sortear su premio. No calla a nadie.
 * - `nada`: ya se vio todo. También los sorteos de antes, que no anotaban cuánto se vio, ni si a quien no estaba ya se le sorteó de nuevo.
 */
export type Falta = "sortear" | "mostrar" | "no-se-sabe" | "reemplazar" | "nada";

export function queFalta(e: Entry, ahora = Date.now() / 1000): Falta {
  if (!yaSalio(e) && !e.vistos) return "sortear";
  // De un contrato de antes no se sigue acá: esconder quién ganó sería esconderlo para siempre.
  if (e.id !== undefined && e.contract && e.contract !== network.contractId) return "nada";
  // Lo que se sorteó en este aparato trae con qué se grabó o su comprobante: de ese sí se sabe.
  const deOtro = !!e.winnerIdx?.length && !e.winners?.length && !e.proof && !e.drawTx && e.porGrabar === undefined;
  // Se selló acá y salió en otro lado: la sala pudo verlo ahí, y seguirlo sin preguntar repetiría sus premios.
  if (deOtro && e.vistos === 0) return "no-se-sabe";
  if (typeof e.vistos === "number") {
    if (e.vistos < e.numWinners) return "mostrar";
    return e.ausentes?.length && !e.dejado && ahora - desdeCuando(e) < RECIEN_S ? "reemplazar" : "nada";
  }
  // Se pudo sellar un día y sortear otro: cuenta la hora del sorteo, si se sabe.
  return deOtro && ahora - (e.sorteadoEl ?? e.sealedAt) < DUDA_S ? "no-se-sabe" : "nada";
}

/** De esta fila no se dice quién ganó: nombraría a alguien antes de que la sala lo vea. */
export const calla = (e: Entry): boolean => ["mostrar", "no-se-sabe"].includes(queFalta(e));

/** Cuántos premios faltan mostrar, o cero si no se vio ninguno: entonces falta quién ganó. */
export const cuantosFaltan = (e: Entry): number => (e.vistos ? Math.max(0, e.numWinners - e.vistos) : 0);

/** Sus premios pudieron salir de a uno, distintos o iguales (`como-salen.ts`): en otro aparato hay que decir cuál sigue. */
export const pudoIrDeAUno = (e: Pick<Entry, "count" | "numWinners" | "prize">): boolean =>
  e.numWinners > 1 && !isTurnOrder(e.count, e.numWinners, e.prize) && !isSecretSanta(e.count, e.numWinners, e.prize);
