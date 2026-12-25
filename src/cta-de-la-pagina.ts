/**
 * El botón de entrar del final de las páginas de lectura (como-funciona.html) dice lo mismo que el de la portada: con una sesión guardada,
 * "Ir a sortear", y si no, el texto de siempre, que no nombra a Google porque abre la ventana de entrar. La portada lo decide en `main.ts` con
 * la billetera cargada: acá la página no carga ninguna, así que se decide con la marca de la sesión guardada.
 */

export type ClaveDeLaCta = "ctaGo" | "ctaHero";

export const claveDeLaCta = (conSesion: boolean): ClaveDeLaCta => (conSesion ? "ctaGo" : "ctaHero");

/** Pone el texto de la clave en cada botón marcado con `data-cta-pagina`. */
export function pintarLaCtaDeLaPagina(doc: Document, clave: ClaveDeLaCta, tx: (clave: string) => string): void {
  for (const t of doc.querySelectorAll<HTMLElement>("[data-cta-pagina] .cta-t")) {
    t.dataset.i = clave;
    t.textContent = tx(clave);
  }
}
