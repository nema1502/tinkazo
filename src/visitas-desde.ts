import { diaEnPalabras } from "./fecha-de-los-terminos";

/**
 * Desde qué día podemos contar las visitas con nuestro propio contador (#855), en AAAA-MM-DD. Los términos lo dicen y
 * `visitas.ts` no cuenta antes. Si se corre, se cambia acá y se corre `node scripts/fechas-del-mapa.mjs`, que lo escribe en
 * `terminos.html` y pone al día el mapa del sitio.
 */
export const DIA_DE_LAS_VISITAS = "2027-01-04";
/** Ese día como lo dicen los términos. */
export const LAS_VISITAS_DESDE = /* @__PURE__ */ diaEnPalabras(DIA_DE_LAS_VISITAS);
