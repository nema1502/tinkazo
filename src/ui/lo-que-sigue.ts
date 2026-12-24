/**
 * Después de quien ganó, `#btn-again-sin` hace una de dos cosas, y las dos son la principal (`showAgain` en `draw.ts`): con lugares del mismo
 * sorteo por mostrar es Siguiente premio, y con todos a la vista es Otro sorteo, que lleva además `otro-sorteo` (#854). Quien pregunta si
 * faltan premios, o los pasa con el control de presentación, mira esto: un sorteo nuevo no se empieza nunca con una tecla del control.
 */
export const SIGUIENTE_PREMIO = "#btn-again-sin.primary:not(.otro-sorteo)";

export const quedanPremios = (): boolean => document.querySelector(SIGUIENTE_PREMIO) !== null;

/** Los estados de `#grab-estado` en los que el sorteo no se guarda sin un toque de la persona. */
const ESPERA_UN_TOQUE: ReadonlySet<string> = new Set(["aprobar", "error", "en-la-pagina", "recuperar", "otra-cuenta"]);

/** Falta un toque para guardar este sorteo: empezar otro no puede ser lo que más se ve, porque deja este sin guardar. */
export const faltaTocarParaGuardar = (): boolean => ESPERA_UN_TOQUE.has(document.getElementById("grab-estado")?.dataset.grabacion ?? "");
