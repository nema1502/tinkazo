export type NoEsta = ((k: number) => HTMLElement | null) | null;

/**
 * El botón de No está de cada quien. En el golpe del juego todavía no va: se suma cuando el resultado ya se puede tocar. Va
 * aparte de `ganaron.ts`, que con un solo premio no baja (`varios.ts`), y lo usan también las marcas (`marcas.ts`).
 */
export function ponerNoEsta(lista: Element | null, noEsta: NoEsta): void {
  if (!noEsta || !lista || lista.querySelector(".ausente")) return;
  for (const li of lista.children) {
    const falta = noEsta(Number((li as HTMLElement).dataset.k));
    if (falta) (lista.classList.contains("sg-bloques") ? li.querySelector(".sg-dice") : li)?.append(falta);
  }
}
