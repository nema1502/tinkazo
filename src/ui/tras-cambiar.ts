/**
 * Lo que pasa después de Cambiar la lista, Devolver a la lista y Empezar con otra lista (issue 644).
 *
 * Cambiar la lista dejaba el foco en el cuadro, y en el celular eso abre el teclado, que tapa la nota de quiénes salieron, sus
 * botones y Sellar. En una pantalla táctil el foco va a Sellar si ya se puede sellar, y si no, a Pegar lista. Con teclado el
 * cuadro sigue con el foco y el cursor al final, como hasta ahora.
 *
 * Devolver a la lista y Empezar con otra lista mueven el foco a otro lado, y el lector de pantalla no oía qué cambió. Lo que
 * pasó se escribe en una región que está siempre en la página (`#cambio-dicho`), así el lector lo dice.
 */

/** Una pantalla táctil: el foco en un cuadro de texto abre el teclado. */
const tactil = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/**
 * El foco después de Cambiar la lista. Con teclado, el cuadro con el cursor al final y nada marcado. En una pantalla táctil, la
 * acción que sigue sin abrir el teclado: Sellar si se puede, o Pegar lista.
 */
export function enfocarTrasCambiar(cuadro: HTMLTextAreaElement): void {
  if (!tactil()) {
    cuadro.focus({ preventScroll: true });
    const fin = cuadro.value.length;
    cuadro.setSelectionRange(fin, fin);
    return;
  }
  const sellar = document.getElementById("btn-freeze");
  const sePuede = sellar instanceof HTMLButtonElement && !sellar.disabled && sellar.getAttribute("aria-disabled") !== "true";
  const destino = sePuede ? sellar : document.getElementById("btn-pegar");
  destino?.focus({ preventScroll: true });
}

/** Le dice al lector de pantalla lo que acaba de cambiar en la lista. Sin la región en la página, no hace nada. */
export function decirElCambio(texto: string): void {
  const region = document.getElementById("cambio-dicho");
  if (region) region.textContent = texto;
}
