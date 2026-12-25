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

/** Quien miraba desde su enlace pasó a la página sin volver a cargarla: `main.ts` le pone lo que a quien mira no se le pone. */
export const DEJO_DE_MIRAR = "tinkazo:dejo-de-mirar";
export const dejoDeMirar = (): void => void document.dispatchEvent(new Event(DEJO_DE_MIRAR));
