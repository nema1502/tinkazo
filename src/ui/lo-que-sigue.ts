/**
 * Después de quien ganó, `#btn-again-sin` hace una de dos cosas, y las dos son la principal (`showAgain` en `draw.ts`): con lugares del mismo
 * sorteo por mostrar es Siguiente premio, y con todos a la vista es Otro sorteo, que lleva además `otro-sorteo` (#854). Quien pregunta si
 * faltan premios, o los pasa con el control de presentación, mira esto: un sorteo nuevo no se empieza nunca con una tecla del control.
 */
export const SIGUIENTE_PREMIO = "#btn-again-sin.primary:not(.otro-sorteo)";

export const quedanPremios = (): boolean => document.querySelector(SIGUIENTE_PREMIO) !== null;

/** Los estados de `#grab-estado` en los que el sorteo no se guarda sin un toque de la persona. */
const ESPERA_UN_TOQUE: ReadonlySet<string> = new Set(["aprobar", "error", "en-la-pagina", "recuperar", "otra-cuenta"]);

/** Hay un premio en dinero en ese estado: lo dice su panel (`pagos-resultado.ts`), que lo lee de la red. */
function hayPremios(estados: string): boolean {
  const caja = document.getElementById("pagos-box");
  return caja !== null && caja.style.display !== "none" && !caja.hidden && caja.querySelector(`.gan-est:is(${estados})`) !== null;
}
/** A alguien le tocó un premio en dinero que todavía no se le pagó. */
export const faltaPagarPremios = (): boolean => hayPremios(".pendiente, .vencido");

/** Falta un toque para guardar este sorteo: empezar otro no puede ser lo que más se ve, porque deja este sin guardar. */
export const faltaTocarParaGuardar = (): boolean => ESPERA_UN_TOQUE.has(document.getElementById("grab-estado")?.dataset.grabacion ?? "");

/**
 * Queda algo por hacer con este sorteo que Otro sorteo suelta: guardarlo, o pagar un premio. Hasta entonces la acción principal no es esa.
 * Un pago que se está mirando, que no se pudo mirar o que salió sin confirmar tampoco se da por hecho.
 */
export const quedaAlgoDeEste = (): boolean => faltaTocarParaGuardar() || hayPremios(".pendiente, .vencido, .cargando, .sin-consulta");
