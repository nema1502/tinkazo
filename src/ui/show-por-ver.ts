import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder } from "../modos/turnos";
import { roundTime } from "../protocol/quicknet";
import { claveDelShow, loSiguioEnVivo, yaVioElShow } from "../shows-vistos";
import { network } from "../stellar/config";
import { faltaSuShow, seToco } from "./falta-su-show";
import type { Entry } from "./history";

export { yaSeQuienGano } from "./falta-su-show";

/**
 * Quién ganó se descubre en el show (#955): de qué filas de Mis sorteos todavía no se dice. Las que este aparato no terminó de mostrar
 * (`Entry.vistos`) y, durante un día, las que se jugaron en otro, que no se sabe si quien mira ya las vio.
 */
const DURA_S = 86_400;

/**
 * Su show ya se vio en este aparato por otro camino: la página de su evento, su comprobante, o siguiéndolo en vivo (`shows-vistos.ts`). Vale
 * para lo que se jugó en otro. Lo que se cortó acá todavía no tiene comprobante, y es su show el que lo arma: esa fila lo sigue ofreciendo.
 */
const seVioPorOtroLado = (e: Entry): boolean =>
  yaVioElShow(claveDelShow({ ronda: e.round, huella: e.listHash, k: e.numWinners })) ||
  (!!e.id && !!e.contract && loSiguioEnVivo({ red: network.name, contrato: e.contract, id: e.id }, e.numWinners));

/** Desde cuándo se puede saber quién ganó: el sorteo, si la cadena dice cuándo se guardó, o su número. Una lista cerrada ayer puede estar jugándose ahora. */
const saleEn = (e: Entry): number => Math.max(e.sealedAt, roundTime(e.round), e.drawnAt ?? 0);

/** Se jugó en otro aparato: la cadena dice quién ganó, y acá no se anotó nada. */
export const deOtroAparato = (e: Entry): boolean => !!e.winnerIdx?.length && !e.winners?.length && !e.proof && !e.drawTx && e.vistos === undefined;

export function calla(e: Entry): boolean {
  if (e.noCoincide || isSecretSanta(e.count, e.numWinners, e.prize)) return false;
  if (e.vistos !== undefined) return faltaSuShow(e);
  return deOtroAparato(e) && Date.now() / 1000 - saleEn(e) < DURA_S && !isTurnOrder(e.count, e.numWinners, e.prize) && !seToco(e) && !seVioPorOtroLado(e);
}
