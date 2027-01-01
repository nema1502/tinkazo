/**
 * La vista de espectador (`ui/espectador.ts`): el show se mira entero y no se salta. Saltar la tarjeta o el juego le
 * mostraría al celular quién gana antes que a la sala. Lo leen el Saltar del estadio (`games/overlay.ts`) y el de la
 * tarjeta de cómo se juega (`ui/gamecard.ts`).
 *
 * Vive aparte y sin dependencias: la tarjeta se prueba sin el estado de la página (`state.ts` lee la dirección al
 * cargarse).
 */
let soloMirar = false;

export function setSoloMirar(on: boolean): void {
  soloMirar = on;
}

export const esSoloMirar = (): boolean => soloMirar;

/** `true` si el sistema pide menos movimiento. Seguro sin `matchMedia`. */
export function motionReduced(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

let enSuCelular = false;

/**
 * El show que viene es el del celular de quien mira o participa (`showALaPar` y `showDelEspectador`, en `ui/draw.ts`), y no el de la
 * sala. Quien toca Sortear en esta misma página lo devuelve a la sala.
 */
export function setMiraEnSuCelular(si: boolean): void {
  enSuCelular = si;
}
export const miraSuCelular = (): boolean => enSuCelular;

/**
 * En su propio celular, a quien pidió menos movimiento le toca la versión tranquila del show, a la misma hora que la sala (#955): el mundo
 * del juego, sin cámaras ni sacudidas (`games/mundo/`). Quién ganó se descubre ahí, y nunca de golpe en un texto.
 */
export const showTranquilo = (): boolean => enSuCelular && motionReduced();

/** Quien miraba desde su enlace pasó a la página sin volver a cargarla: `main.ts` le pone lo que a quien mira no se le pone. */
export const DEJO_DE_MIRAR = "tinkazo:dejo-de-mirar";
export const dejoDeMirar = (): void => void document.dispatchEvent(new Event(DEJO_DE_MIRAR));
