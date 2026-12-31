import { sorteoEnMarcha } from "../sorteo-en-marcha";

/**
 * Si hay un sorteo a la vista (#773). Va aparte de `enganche.ts`, que llega a la pantalla del show: esto lo pregunta también quien dibuja
 * caras fuera de la herramienta, y con ella detrás esas páginas alcanzarían el código que firma.
 */

let faltanPremios = (): boolean => false;
/** `draw.ts` dice si el resultado a la vista tiene premios por mostrar: el show que sigue es del mismo sorteo. */
export function contarPremiosPorVer(pregunta: () => boolean): void {
  faltanPremios = pregunta;
}

/** El sorteo a la vista tiene a alguien que la sala todavía no vio ganar. */
export const hayPorVer = (): boolean => faltanPremios();

let entrePremios = false;
/**
 * En el celular de quien mira nadie está sorteando entre un premio y otro: ahí se anota la pantalla nueva, que si no quien entró con el sorteo
 * empezado no vería hasta el final, y se dibuja la cara de quien se busca. Con un juego a la vista, nunca.
 */
export function anotarEntrePremios(): void {
  entrePremios = true;
}

/**
 * Del toque de Sortear al último premio de ese sorteo: ahí no se baja ni se anota nada, y termina con la cara con que empezó. El
 * estadio abierto cuenta aparte: la escena fija (`?pose=`) no pasa por el sorteo. Con `premios` en falso, solo mientras hay un juego.
 */
export const enPlenoSorteo = (premios = true): boolean =>
  sorteoEnMarcha() || document.body.hasAttribute("data-show") || document.querySelector(".game-card") !== null || document.getElementById("stadium")?.style.display === "block" || (premios && !entrePremios && faltanPremios());
