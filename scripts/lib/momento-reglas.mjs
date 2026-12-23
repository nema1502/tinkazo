/**
 * Lo que la guardia del momento del sorteo (`docs/ux.md`, principio 9) cuenta como algo nuevo, en un solo lugar: la de las
 * pruebas (`src/ui/ayuda-de-pruebas-momento.ts`) y la del auditor en Chrome (`scripts/lib/auditoria-momento.mjs`) miran con
 * las mismas reglas. JavaScript sin dependencias: el auditor lo mete tal cual en la página.
 */

/** Lo que el sitio usa como ventana de la página. */
export const VENTANAS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open], .modal-back';

/** Lo que se toca. */
export const TOCABLE = "button, a, [role='button']";

/**
 * Lo que es el show mismo: la espera en grande, la tarjeta del juego, la cortina, el estadio y el resultado en grande. Solo el
 * elemento que lo arma queda exento: una ventana, un fondo de ventana o un `role=dialog` metido adentro cuenta igual.
 */
export const SHOW = ".espera, .game-card, .cortina, .pantalla, #stadium";

/**
 * Lo único que el show escribe con una pregunta, y no es una pregunta a la persona: el relator, que habla solo durante el show,
 * y el título de la tarjeta de la historia (`#lore-box .lore-q`, "¿Por qué se llama Tinkazo?"), que sale con el resultado y se
 * lee o no. Es el elemento mismo o lo que cuelga de él. El resto de lo que cuelga de `SHOW` (una tarjeta, un cartel, un texto
 * de la pantalla grande) se mira igual que cualquier otro texto: si trae una pregunta, es una aparición.
 */
export const ESCRIBE_EL_SHOW = "#commentary, #commentary-sr, #lore-box .lore-q";

/**
 * Los botones que la escena de quien ganó (`src/ui/show/show.ts`) trae con el resultado: cerrarla, el premio que sigue, ver a todos,
 * compartir, el QR y No está. Son los únicos que pueden llegar mientras se arma. Un botón nuevo ahí se suma a esta lista a propósito,
 * después de preguntarse si alguien lo tiene que ver mientras la sala mira quién ganó.
 */
export const DEL_RESULTADO =
  "[data-cerrar], .sg-qr, #sg-ver-todos, #btn-again-sin, #btn-proof, #btn-again-nueva, #btn-whatsapp, #btn-otro-juego, .sg-ausente button";

/**
 * Lo que ofrece comprar, pagar, un cupón, un plan o más sorteos, en los dos idiomas. La fuente de la expresión, para que el
 * auditor la lleve a la página.
 */
export const OFERTA_FUENTE =
  String.raw`(?<!\p{L})(compr[aá](?:r|s)?|pag[aáo](?:r|s)?|cup[oó]n(?:es)?|recib[ií]r? mis|` +
  String.raw`sum[aá]r?(?:le|les)?\s+(?:m[aá]s(?:\s+sorteos?)?|(?:un|una|\p{N}+)\s+sorteos?|sorteos?)|` +
  String.raw`sum[aá]r?\s+(?!(?:una?\s+)?(?:participaci[oó]n|turno)\b)\S+(?:\s+\S+)*?\s+a\s+\S+|add\s+\S+(?:\s+\S+)*?\s+to\s+\S+|` +
  String.raw`add\s+(?:more\s+|a\s+|\p{N}+\s+)?draws?|recarg[aá]r?|plans?|planes|ver (?:los |el )?precios|` +
  String.raw`consegu[ií]r? m[aá]s sorteos|eleg[ií]r? un paquete|paquetes?|carg[aá]r? saldo|` +
  // Los botones de un paquete de sorteos con su precio: Organizá 3 sorteos oficiales por 3 dólares,
  // 3 sorteos oficiales por 3 dólares, Run 3 Live draws for US$3 y 3 Live draws for US$3.
  String.raw`(?:organiz[aá]|run)\s+\p{N}+\s+.*?\b(?:por|for)\s+(?:us\$|\$)?\d|` +
  String.raw`\p{N}+\s+(?:sorteos?|(?:live\s+)?draws?)\b.*?\b(?:por|for)\s+(?:us\$|\$)?\d|` +
  String.raw`canje[aá]r?(?: (?:un |el )?c[oó]digo)?|suscrib[ií](?:te|rse|r)?|premium|buy|pay|coupon|get my|` +
  String.raw`top[ -]?up|get more draws|subscribe|see (?:the )?(?:prices?|pricing)|redeem|upgrade)(?!\p{L})`;
export const OFERTA_BANDERAS = "iu";

/**
 * Una pregunta a la persona que no viene en una ventana: cualquier texto que tenga una pregunta en cualquier oración, en
 * español o en inglés. Se mira el texto propio de cada elemento, sin contar sus botones.
 */
export const PREGUNTA_FUENTE = String.raw`¿|[?？](?!\w)`;

/**
 * Dónde puede vivir un texto que se lee: cualquier elemento de la página con texto propio, no una lista cerrada de etiquetas.
 * Así entra una pregunta escrita directo en un aside, un main, un output, un code, un enlace o un elemento personalizado. Los
 * botones quedan afuera: sus textos los mira la regla de las ofertas. El texto directo del body también se mira.
 */
export const TEXTO = "body, body *";

// Lo que sigue son funciones que no usan nada de afuera: la página del auditor recibe su código tal cual (`toString`), así que la
// guardia de las pruebas y la del auditor miran con el mismo código y no con dos copias que se van separando.

/**
 * Las raíces que se miran desde `desde` (el documento, o un elemento o un shadow root de la página): él mismo y los shadow roots
 * abiertos que cuelgan de él, de cualquier profundidad. Un marco, una ventana o un texto metidos en uno cuentan igual que los de
 * la página.
 */
export function raices(desde = document) {
  const out = [desde];
  if (desde.shadowRoot) out.push(desde.shadowRoot);
  for (let i = 0; i < out.length; i++) {
    for (const el of out[i].querySelectorAll("*")) if (el.shadowRoot) out.push(el.shadowRoot);
  }
  return out;
}

/** Lo que cumple `sel` desde `desde` (él mismo si es un elemento) y en los shadow roots abiertos que cuelgan de él. */
export function todos(sel, desde = document) {
  const out = [];
  if (desde.nodeType === 1 && desde.matches(sel)) out.push(desde);
  for (const r of raices(desde)) out.push(...r.querySelectorAll(sel));
  return out;
}

/**
 * Si el elemento se ve: está en la página y ni él ni nadie arriba está escondido (`hidden`, `display`, `visibility`) ni tiene
 * `aria-hidden="true"` por encima, ni es lo de adentro de un `details` cerrado (mide, y no se ve). Con `medir` también tiene que ocupar lugar: en un navegador de verdad sí, en jsdom no se
 * puede. Sube también por los shadow roots, hasta la página.
 */
export function seVe(el, medir = false) {
  if (!el.isConnected) return false;
  if (medir) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
  }
  for (let e = el; e; e = e.parentElement || (e.getRootNode && e.getRootNode().host) || null) {
    if (e.hidden) return false;
    if (e !== el && e.getAttribute("aria-hidden") === "true") return false;
    const caja = e.parentElement;
    if (caja && caja.tagName === "DETAILS" && !caja.open && e.tagName !== "SUMMARY") return false;
    const estilo = getComputedStyle(e);
    if (estilo.display === "none" || estilo.visibility === "hidden") return false;
  }
  return true;
}

/** Lo que dice el elemento con sus propios nodos de texto, sin contar el texto de sus hijos ni de sus botones. */
export function textoPropio(el) {
  let s = "";
  for (const n of el.childNodes) if (n.nodeType === 3) s += n.textContent || "";
  return s.replace(/\s+/g, " ").trim();
}

/** Los elementos con un nodo de texto propio no vacío, desde `desde` y en los shadow roots abiertos que cuelgan de él. */
export function elementosConTexto(desde = document) {
  const out = new Set();
  const doc = desde.ownerDocument || desde;
  for (const r of raices(desde)) {
    const w = doc.createTreeWalker(r.body || r, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!(n.textContent || "").trim()) continue;
      const p = n.parentElement;
      if (!p || p.matches("script, style, noscript, textarea")) continue;
      out.add(p);
    }
  }
  return [...out];
}

/**
 * Si el texto del elemento es el rótulo de un `button` (lo mira la regla de las ofertas). El texto directo de un enlace o de un
 * `role=button` no está exento: es un texto como cualquier otro y la regla de las preguntas lo mira.
 */
export function esRotuloDeBoton(el) {
  return !!el.closest("button");
}

/** Si el texto es del relator del show: lo único del show que habla con preguntas. `escribe` es `ESCRIBE_EL_SHOW`. */
export function esDelRelator(el, escribe) {
  return !!el.closest(escribe);
}

/**
 * Si `ahora` es la traducción conocida de `antes`: cada uno es el texto de una de las dos lenguas de la misma clave del
 * diccionario (`traducciones` son los pares [español, inglés]). Los huecos y las etiquetas de un texto se saltan. Sin pares, no
 * hay traducción conocida.
 */
export function esTraduccionConocida(antes, ahora, traducciones) {
  const coincide = (texto, plantilla) => {
    const crudo = String(plantilla).replace(/\s+/g, " ").trim();
    const partes = crudo.split(/\{[^}]*\}|<[^>]*>/).map((p) => p.trim());
    const literales = partes.filter(Boolean);
    if (literales.join("").length < 4) return false;
    let desde = 0;
    for (const p of literales) {
      const i = texto.indexOf(p, desde);
      if (i < 0) return false;
      desde = i + p.length;
    }
    if (!/^[{<]/.test(crudo) && !texto.startsWith(literales[0])) return false;
    if (!/[}>]$/.test(crudo) && !texto.endsWith(literales[literales.length - 1])) return false;
    return true;
  };
  for (const par of traducciones || []) {
    const [es, en] = par;
    if ((coincide(antes, es) && coincide(ahora, en)) || (coincide(antes, en) && coincide(ahora, es))) return true;
  }
  return false;
}
