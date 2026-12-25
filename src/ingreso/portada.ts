/**
 * La portada con el ingreso propio (#557). El botón grande abre la ventana de entrar de Tinkazo, donde está el botón de Google tal como lo
 * dibuja Google. No lleva su línea de los términos: tocarlo no acepta nada, lo que acepta es seguir en la ventana, junto a su única línea.
 *
 * Lo llama `main.ts` detrás del literal de la bandera, al empezar.
 */
export function portadaSinTerminos(doc: Document): void {
  for (const p of doc.querySelectorAll<HTMLElement>(".hero-terminos")) p.hidden = true;
}
