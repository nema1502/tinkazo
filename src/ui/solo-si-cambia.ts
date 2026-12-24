/**
 * Escribir en la página solo lo que cambió (#851). Poner lo mismo que ya estaba también cuenta: el navegador rehace el estilo de lo que
 * lo rodea y despierta a quienes miran ese pedazo. Con la cuenta de la espera corriendo cuatro veces por segundo, en un celular eso
 * se comía el procesador entero.
 */
export function ponerTexto(el: Element | null | undefined, dice: string): void {
  if (el && el.textContent !== dice) el.textContent = dice;
}

/** Un atributo, o ninguno con `null`. */
export function ponerAtributo(el: Element, cual: string, vale: string | null): void {
  if (el.getAttribute(cual) === vale) return;
  if (vale === null) el.removeAttribute(cual);
  else el.setAttribute(cual, vale);
}

export function apagar(b: HTMLButtonElement, si: boolean): void {
  if (b.disabled !== si) b.disabled = si;
}
