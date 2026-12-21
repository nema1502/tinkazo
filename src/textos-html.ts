/**
 * Un texto del diccionario con marcas (`data-i-html`: una negrita, un enlace) puesto en la página sin `innerHTML`.
 *
 * Los textos de las páginas de lectura viajan en su HTML (`<script type="application/json" id="textos">`) y se leen de
 * la página: si algo pudiera cambiarlos, lo que se ponía con `innerHTML` podía traer un `<img onerror>` o un enlace
 * `javascript:`. Acá el texto se lee con `DOMParser`, que no corre nada, y se arma de nuevo con nodos: el texto como texto, y
 * de las marcas solo las de esta lista, con sus atributos de a uno. Un enlace va solo a uno de los destinos de
 * `ENLACES`, el que ya se usa en los textos: cualquier otro queda como texto sin enlace. Lo que no está en la lista se
 * cambia por lo que tiene adentro, salvo un script o un estilo, que no se ponen.
 */

/** Las marcas que puede traer un texto, por su nombre en el HTML leído. */
const MARCAS = new Map<string, string>([
  ["A", "a"],
  ["B", "b"],
  ["BR", "br"],
  ["CODE", "code"],
  ["EM", "em"],
  ["I", "i"],
  ["SPAN", "span"],
  ["STRONG", "strong"],
]);

/** Adónde puede llevar un enlace de un texto. Un destino nuevo en un texto se suma acá (lo exige `textos-html.test.ts`). */
export const ENLACES: readonly string[] = [
  "/terminos.html",
  "/como-funciona.html#que-se-guarda",
  "mailto:hola@tinkazo.app",
  "https://github.com/nema1502/tinkazo/blob/main/docs/deployments.md",
];

const SE_SACAN = new Set(["SCRIPT", "STYLE"]);

/** Copia en `hacia` lo de `desde`, con las marcas de la lista y nada más. */
function copiar(desde: Node, hacia: Node, doc: Document): void {
  for (const n of desde.childNodes) {
    if (n.nodeType === 3) {
      hacia.appendChild(doc.createTextNode(n.textContent ?? ""));
      continue;
    }
    if (n.nodeType !== 1) continue;
    const viejo = n as Element;
    if (SE_SACAN.has(viejo.tagName)) continue;
    const marca = MARCAS.get(viejo.tagName);
    if (marca === undefined) {
      copiar(viejo, hacia, doc);
      continue;
    }
    const nuevo = doc.createElement(marca);
    for (const { name, value } of viejo.attributes) {
      if (name === "class") nuevo.setAttribute("class", value);
      else if (name === "target" && value === "_blank") nuevo.setAttribute("target", "_blank");
      else if (name === "rel" && value === "noopener") nuevo.setAttribute("rel", "noopener");
      else if (name === "href") {
        const destino = ENLACES.find((e) => e === value);
        if (destino !== undefined) nuevo.setAttribute("href", destino);
      }
    }
    copiar(viejo, nuevo, doc);
    hacia.appendChild(nuevo);
  }
}

/** Pone en `el` el texto con sus marcas, en lugar de lo que tenía. */
export function ponerHtml(el: Element, html: string): void {
  const leido = new DOMParser().parseFromString(html, "text/html");
  const doc = el.ownerDocument;
  const fragmento = doc.createDocumentFragment();
  copiar(leido.body, fragmento, doc);
  el.replaceChildren(fragmento);
}
