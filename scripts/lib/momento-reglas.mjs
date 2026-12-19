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
export const OFERTA_FUENTE = String.raw`(?<!\p{L})(compr[aá](?:r|s)?|pag[aáo](?:r|s)?|cup[oó]n(?:es)?|recib[ií]r? mis|sum[aá]r? (?:m[aá]s )?sorteos|recarg[aá]r?|planes|consegu[ií]r? m[aá]s sorteos|eleg[ií]r? un paquete|paquetes?|carg[aá]r? saldo|canje[aá]r?(?: (?:un |el )?c[oó]digo)?|suscrib[ií](?:te|rse|r)?|premium|buy|pay|coupon|get my|add draws|top[ -]?up|get more draws|subscribe|plans|redeem)(?!\p{L})`;
export const OFERTA_BANDERAS = "iu";

/**
 * Una pregunta a la persona que no viene en una ventana: un párrafo que empieza con ¿ o, en inglés, que termina con ?. Se mira
 * el texto entero del párrafo, ya sin espacios de más.
 */
export const PREGUNTA_FUENTE = String.raw`^¿|^[^¿]*\?$`;
export const PARRAFO = "p";
