/**
 * Las reglas con que las páginas de lectura se adelantan (`<script type="speculationrules">`, ver `adelantarLectura` en
 * `vite.config.ts`). Viven acá porque las usan dos: el armado, que las pone en cada página, y la prueba de la política de
 * guiones (`politica-de-guiones.test.mjs`), que exige que la política de `vercel.json` traiga el hash de este mismo texto.
 * Cambiar la lista cambia el hash: la prueba dice cuál poner.
 *
 * JavaScript sin dependencias, para que lo lean `vite.config.ts` (con los tipos de `adelantar-lectura.d.mts`), Vitest y Node.
 */

/** Las páginas que se adelantan: son livianas y no tienen efectos. La herramienta no, que arranca audio y sesiones. */
export const PAGINAS_QUE_SE_ADELANTAN = [
  "juegos",
  "como-funciona",
  "historia",
  "seguridad",
  "precios",
  "terminos",
  "sorteo-para-meetup",
  "sorteo-en-clase",
  "sorteo-verificable",
  "ruleta-de-nombres",
  "sorteo-para-eventos",
];

/** El texto exacto que va adentro del `<script type="speculationrules">`: la política lleva su hash. */
export function textoDeLasReglas() {
  const reglas = {
    prerender: [{ where: { href_matches: PAGINAS_QUE_SE_ADELANTAN.map((p) => `/${p}.html`) }, eagerness: "moderate" }],
  };
  return JSON.stringify(reglas);
}
