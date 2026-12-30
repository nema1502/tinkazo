/**
 * El número tarda más de un intento (`draw.ts`, al pedirlo): la página lo escribe en su línea y la espera en grande lo lee en
 * lugar de Ya casi (`espera.ts`). Sin reloj a la vista, es la señal de que algo demora.
 */
export const NUMERO_TARDA = "tinkazo:numero-tarda";

/** Avisa que el número tarda, con el texto que dice la línea de la página. */
export function avisarQueTarda(texto: string): void {
  document.dispatchEvent(new CustomEvent<string>(NUMERO_TARDA, { detail: texto }));
}

/** Lo mismo en lo que tapa la página, la tarjeta del juego o la cortina, en lugar de su Ya casi: la sala sigue mirando lo que miraba. */
export function decirEnLaTarjeta(texto: string): void {
  // El segundo de la tarjeta son los puntos que se mueven.
  for (const p of document.querySelectorAll(".game-card:not(.gc-fuera) .gc-graba > span:first-child, .cortina > .cortina-t")) p.textContent = texto;
}
