/**
 * El número tarda más de un intento (`draw.ts`, al pedirlo): la página lo escribe en su línea y la espera en grande lo lee en
 * lugar de Ya casi (`espera.ts`). Sin reloj a la vista, es la señal de que algo demora.
 */
export const NUMERO_TARDA = "tinkazo:numero-tarda";

/** Avisa que el número tarda, con el texto que dice la línea de la página. */
export function avisarQueTarda(texto: string): void {
  document.dispatchEvent(new CustomEvent<string>(NUMERO_TARDA, { detail: texto }));
}
