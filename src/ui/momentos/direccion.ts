import { FICHA_MOMENTOS } from "./bandera";

/**
 * Las direcciones de los momentos (`#lista` y `#mesa`, y las de antes, `#premios` y `#listo`, que llevan a la mesa) son de la herramienta, igual que `#sortear`, pero solo
 * con la bandera prendida: sin ella no significan nada y la página queda como siempre. Lo miran quienes deciden qué hacer con
 * la dirección al recargar (el ensayo y el paso de la cuenta), sin cargar todo el armado de los momentos.
 */
const DE_LOS_MOMENTOS: readonly string[] = ["#lista", "#mesa", "#premios", "#listo"];

/** ¿La dirección es la de un momento, con la herramienta por momentos prendida? */
export function esDireccionDeMomento(hash: string): boolean {
  return typeof document !== "undefined" && document.body?.dataset.ficha === FICHA_MOMENTOS && DE_LOS_MOMENTOS.includes(hash);
}
