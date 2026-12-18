import { app } from "../state";
import { txUrl } from "../stellar/config";

/**
 * Ver el sello en la cadena, con la lista cerrada y con el resultado (16 de diciembre de 2026).
 *
 * La línea que decía que la lista quedó grabada se va con la ficha al cerrar la lista: lo que se ve es la espera. El enlace al
 * sello no se pierde: queda como un botón con su ícono en Opciones, mientras se espera, y en Más, con el resultado, al lado de
 * Registro. Sin sello (el modo libre, la demo, un sello que no entró) no se ve.
 */
export const BOTONES_DEL_SELLO = ["btn-sello-espera", "btn-sello"] as const;

/** Pone el enlace del sello de la lista cerrada en sus botones, o los esconde si no hay sello. */
export function ponerVerSello(): void {
  const tx = app.frozen?.sealTx;
  for (const id of BOTONES_DEL_SELLO) {
    const a = document.getElementById(id);
    if (!(a instanceof HTMLAnchorElement)) continue;
    a.hidden = !tx;
    if (tx) a.href = txUrl(tx);
    else a.removeAttribute("href");
  }
}
