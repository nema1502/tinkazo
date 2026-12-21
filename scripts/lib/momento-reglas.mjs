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
  String.raw`sum[aá]r?\s+\S+(?:\s+\S+)*?\s+a\s+\S+|add\s+\S+(?:\s+\S+)*?\s+to\s+\S+|` +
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
