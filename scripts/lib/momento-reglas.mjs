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
 * Lo que ofrece comprar, pagar, un cupón, un plan o más sorteos, en los dos idiomas. La fuente de la expresión, para que el
 * auditor la lleve a la página.
 */
export const OFERTA_FUENTE =
  String.raw`(?<!\p{L})(compr[aá](?:r|s)?|pag[aáo](?:r|s)?|cup[oó]n(?:es)?|recib[ií]r? mis|` +
  String.raw`sum[aá]r?(?:le|les)?\s+(?:m[aá]s(?:\s+sorteos?)?|(?:un|una|\p{N}+)\s+sorteos?|sorteos?)|` +
  String.raw`add\s+(?:more\s+|a\s+|\p{N}+\s+)?draws?|recarg[aá]r?|plan(?:es)?|ver (?:los |el )?precios|` +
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
export const PREGUNTA_FUENTE = String.raw`¿|\?(?=\s|$)`;

/**
 * Dónde puede vivir un texto que se lee: párrafos, bloques, rótulos y títulos. También las piezas que agrupan (section, article,
 * fieldset, figure, summary, option), porque la pregunta puede estar escrita directo adentro de ellas. Los botones quedan afuera:
 * sus textos los mira la regla de las ofertas.
 */
export const TEXTO =
  "p, div, span, h1, h2, h3, h4, h5, h6, label, legend, li, dt, dd, td, th, caption, figcaption, blockquote, strong, em, small, b, i, " +
  "section, article, fieldset, figure, summary, option";
