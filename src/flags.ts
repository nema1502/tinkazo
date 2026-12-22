/**
 * Banderas del sitio, en un solo lugar.
 *
 * Cada bandera está apagada por defecto: sin la variable de construcción ni
 * el parámetro que la prende, la herramienta es la de siempre. El patrón es el
 * de `src/modos/bandera.ts`: una variable `VITE_*` para publicarla a propósito
 * y un parámetro de la dirección para probarla sin cambiar lo que ve todo el
 * mundo. No importa `state.ts` a propósito: ese módulo lee la dirección al
 * cargar y una bandera tiene que poder probarse sola.
 */

/** La parte de la dirección que trae los parámetros, o vacía si no hay dirección (pruebas). */
const currentSearch = (): string => (typeof location === "undefined" ? "" : location.search);

/**
 * La bandera del video del sorteo (`src/video/`, #31), que se arma en el aparato
 * de quien lo pide. Apagada por defecto. Se prende con `VITE_VIDEO_DESCARGA=1 pnpm build`
 * o, en la página de muestra, con `?video=medir` en la dirección: sin la variable,
 * el armado del sitio no trae el video y el parámetro no hace nada.
 */
export function videoDescarga(value: unknown = import.meta.env.VITE_VIDEO_DESCARGA, search: string = currentSearch()): boolean {
  if (value === "1") return true;
  return new URLSearchParams(search).get("video") === "medir";
}
