/**
 * Qué enlace lleva cada código a la vista. Lo anota quien lo dibuja (`qr.ts`), sin la marca `o=qr`, y lo lee quien lo agranda
 * (`qr-tocar.ts`): así el grande y lo que se manda llevan siempre lo mismo que el chico, también cuando el enlace corto llega después.
 */
export const loQueDice = new WeakMap<Element, string>();
