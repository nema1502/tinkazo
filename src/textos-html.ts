/**
 * Un texto del diccionario con marcas (`data-i-html`: una negrita, un enlace) puesto en la página sin leerlo como HTML.
 *
 * Los textos de las páginas de lectura viajan en su HTML (`<script type="application/json" id="textos">`) y se leen de
 * la página: si algo pudiera cambiarlos, lo que se ponía con `innerHTML` podía traer un `<img onerror>` o un enlace
 * `javascript:`. Acá se reconocen solo las marcas de `MARCAS`, escritas letra por letra como en los textos, y cada una
 * pone un elemento con los atributos que están en esa lista: del texto no sale ningún nombre, atributo ni destino, solo
 * texto. Lo que no es una de esas marcas queda a la vista tal cual, como texto, y no puede correr nada.
 */

/** Adónde puede llevar un enlace de un texto. Un destino nuevo en un texto se suma acá (lo exige `textos-html.test.ts`). */
export const ENLACES: readonly string[] = [
  "/terminos.html",
  "/como-funciona.html#que-se-guarda",
  "mailto:hola@tinkazo.app",
  "https://github.com/nema1502/tinkazo/blob/main/docs/deployments.md",
];

/** Cada marca como se escribe en un texto, con el elemento que pone y sus atributos. */
const MARCAS = new Map<string, readonly [string, ...(readonly [string, string])[]]>();
for (const m of ["b", "strong", "em"]) MARCAS.set(`<${m}>`, [m]);
// `sr-only` es lo que se dice solo al lector de pantalla: que un enlace abre en otra pestaña.
for (const c of ["hl", "hl-t", "sr-only"]) MARCAS.set(`<span class="${c}">`, ["span", ["class", c]]);
for (const e of ENLACES) {
  MARCAS.set(`<a href="${e}">`, ["a", ["href", e]]);
  MARCAS.set(`<a href="${e}" target="_blank" rel="noopener">`, ["a", ["href", e], ["target", "_blank"], ["rel", "noopener"]]);
}

/** Pone en `el` el texto con sus marcas, en lugar de lo que tenía. */
export function ponerHtml(el: Element, html: string): void {
  const doc = el.ownerDocument;
  const raiz = doc.createDocumentFragment();
  /** Las marcas abiertas, de afuera hacia adentro: lo que sigue va en la última. */
  const abiertas: Element[] = [];
  let texto = "";
  const soltar = (): void => {
    if (texto) (abiertas[abiertas.length - 1] ?? raiz).append(texto);
    texto = "";
  };
  for (let i = 0; i < html.length; ) {
    const fin = html[i] === "<" ? html.indexOf(">", i) : -1;
    const pieza = fin < 0 ? html.slice(i, i + 1) : html.slice(i, fin + 1);
    const marca = MARCAS.get(pieza);
    const ultima = abiertas[abiertas.length - 1];
    if (marca) {
      soltar();
      const [nombre, ...atributos] = marca;
      const nuevo = doc.createElement(nombre);
      for (const [a, v] of atributos) nuevo.setAttribute(a, v);
      (ultima ?? raiz).append(nuevo);
      abiertas.push(nuevo);
      i += pieza.length;
    } else if (ultima && pieza === `</${ultima.localName}>`) {
      soltar();
      abiertas.pop();
      i += pieza.length;
    } else {
      texto += html[i];
      i += 1;
    }
  }
  soltar();
  el.replaceChildren(raiz);
}
