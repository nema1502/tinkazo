/**
 * La portada con el ingreso propio (#557). El botón grande abre la ventana de entrar de Tinkazo, donde está el botón de Google tal
 * como lo dibuja Google: el botón de la portada no es el de Google. Por eso:
 * - No lleva la G ni dice Entrar con Google: dice Entrar y sortear gratis (Entrar, en el recuadro angosto del final de la demo).
 * - No lleva su línea de los términos. Tocarlo no acepta nada: lo que acepta es seguir con Google en la ventana, junto a su única línea.
 * - Al entrar desde ella, la dirección queda en la herramienta (`#sortear`): recargar no devuelve a la portada.
 *
 * Lo llama `main.ts` detrás del literal de la bandera, al empezar y cada vez que pinta el botón grande. Sin imports: los textos los
 * pasa quien llama, con el diccionario de la página.
 */

/** Lo que dice el botón grande en lugar de Entrar con Google: lo que hace, sin prometer Google. */
const SIN_GOOGLE: Readonly<Record<string, string>> = { ctaGoogle: "ctaHero", ctaGoogleCorto: "cuentaEntrar" };

export function portadaSinPrometerGoogle(doc: Document, t: (clave: string, donde: Element) => string): void {
  doc.body.dataset.google = "0";
  for (const el of doc.querySelectorAll<HTMLElement>("[data-cta-entrar] .cta-t")) {
    const otra = el.dataset.i ? SIN_GOOGLE[el.dataset.i] : undefined;
    if (!otra) continue;
    el.dataset.i = otra;
    el.textContent = t(otra, el);
  }
  for (const p of doc.querySelectorAll<HTMLElement>(".hero-terminos")) p.hidden = true;
}

/**
 * A dónde pasa la dirección al entrar desde la portada: la herramienta, si la dirección no dice otra cosa. Solo donde vale el ingreso
 * propio (`propio`, con `ingresoPropioEn` de la red de la página): en Prueba se entra por el proveedor, y la dirección no cambia (#647).
 */
export function direccionAlEntrar(hash: string, propio: boolean): "#sortear" | null {
  if (!propio) return null;
  return hash === "" || hash === "#" ? "#sortear" : null;
}
