/**
 * Los textos del libro numerado que se leen con los ojos (docs/libro-numerado.md §2 y §3). La lista se publica, y quien la mira tiene
 * que ver lo que se selló. Dos renglones que se ven iguales y no lo son darían dos lugares a la misma persona.
 *
 * Los caracteres van uno por uno, y no por las categorías de Unicode, que cambian con cada versión: dos programas tienen que rechazar
 * los mismos.
 */

/** Los que no se ven, o se ven como un espacio. Tampoco los que dan vuelta el sentido de lo que sigue. */
const HIDDEN =
  /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0d\ufeff\uffa0\ufff0-\ufffc\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/u;
/**
 * Los cuatro que unen, separan o eligen la forma del carácter de al lado. Hacen falta en muchos emojis y en algunos idiomas. Después de
 * uno de ASCII no cambian nada a la vista, y ahí sirven para esconder un «(1/2)» o partir un nombre.
 */
const LOOSE_JOINER = /(?:^|[\0-\x7f])[\u200c\u200d\ufe0e\ufe0f]/u;
const JOINERS = /[\u200c\u200d\ufe0e\ufe0f]/gu;
const ODD_SPACES = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]| {2}/u;

/** Si lleva algo que no se ve. Va sobre el texto ya recortado. */
export const hasHidden = (text: string): boolean => HIDDEN.test(text) || LOOSE_JOINER.test(text);

/** Si lleva un espacio que no es el común, o dos seguidos: en una página se ven igual que uno. */
export const hasOddSpaces = (text: string): boolean => ODD_SPACES.test(text);

/** Cómo se ve: sin los cuatro que unen. Es para comparar, no para mostrar ni para sellar. */
export const lookOf = (text: string): string => text.replace(JOINERS, "").normalize("NFC");
