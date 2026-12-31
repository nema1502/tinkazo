/**
 * Desde qué día se ofrece el video del sorteo (#748), en AAAA-MM-DD. Los términos lo nombran, porque el navegador recuerda con qué juego
 * se vio cada uno. Si la salida se corre se cambia acá, y las pruebas dicen qué textos llevan el día. Fuera de `src/video/`, que no baja
 * al abrir ninguna página.
 */
export const DIA_DEL_VIDEO = "2026-12-24";

/**
 * Desde qué día el navegador recuerda los nombres completos de los premios que en lo sellado van más cortos (#854, `docs/premios.md`).
 * Los términos lo dicen. Si la salida se corre se cambia acá, en este solo renglón, y se corre `node scripts/fechas-del-mapa.mjs`, que lo
 * escribe en `terminos.html` y pone al día el mapa del sitio.
 */
export const DIA_DE_LOS_NOMBRES = "2026-12-25";
/** Ese día como lo dicen los términos. */
export const LOS_NOMBRES_DESDE = enPalabras(DIA_DE_LOS_NOMBRES);

/** Desde qué día la lista y los nombres de un sorteo sin terminar quedan hasta un día en el aparato (#744). Si la salida se corre, igual. */
export const DIA_DE_LO_DEL_APARATO = "2026-12-31";
export const LO_DEL_APARATO_DESDE = enPalabras(DIA_DE_LO_DEL_APARATO);

function enPalabras(dia: string): { es: string; en: string } {
  const en = (idioma: string): string => new Intl.DateTimeFormat(idioma, { dateStyle: "long", timeZone: "UTC" }).format(new Date(dia));
  return { es: en("es"), en: en("en-US") };
}
