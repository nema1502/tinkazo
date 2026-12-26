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
export const LOS_NOMBRES_DESDE = { es: enPalabras("es", DIA_DE_LOS_NOMBRES), en: enPalabras("en-US", DIA_DE_LOS_NOMBRES) };

/**
 * Desde qué día, en un stand, los celulares de quienes se sumaron ven quiénes salieron (#593, `tmMoreSala`). Si la salida se corre se cambia
 * acá, igual que el de arriba.
 */
export const DIA_DEL_STAND = "2026-12-25";
export const EL_STAND_DESDE = { es: enPalabras("es", DIA_DEL_STAND), en: enPalabras("en-US", DIA_DEL_STAND) };

function enPalabras(idioma: string, dia: string): string {
  return new Intl.DateTimeFormat(idioma, { dateStyle: "long", timeZone: "UTC" }).format(new Date(dia));
}
