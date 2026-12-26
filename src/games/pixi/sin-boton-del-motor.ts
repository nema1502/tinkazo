/**
 * En los celulares PixiJS agrega a la página un botón suyo, invisible y en inglés, que ofrece activar una accesibilidad que los juegos no
 * usan: lo que pasa lo dice el relator (`#commentary`). El lector lo leía en pleno sorteo. Se esconde y no se saca: al terminar, el motor
 * lo busca donde lo dejó para sacarlo él.
 */
export function sinBotonDelMotor({ accessibility }: { accessibility: { readonly hookDiv: HTMLElement | null } }): void {
  if (accessibility.hookDiv) accessibility.hookDiv.style.display = "none";
}
