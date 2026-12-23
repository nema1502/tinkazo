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

/** Dónde recuerda la pestaña que se abrió el enlace para ver el video. */
const CLAVE_DEL_VIDEO = "tinkazo.video";

/**
 * La bandera del video del sorteo (`src/video/`, #31, y su botón, #748), que se arma en el
 * aparato de quien lo pide. Apagada por defecto: sin la variable, el armado del sitio no trae
 * el video y ningún parámetro lo prende. `VITE_VIDEO_DESCARGA` vale:
 *
 * - `1`: el botón está para todo el mundo.
 * - `enlace`: el video viaja en el armado y el botón aparece solo con `?video=1` en la
 *   dirección, que se recuerda en la pestaña porque entrar con la cuenta es irse y volver sin
 *   él. Cualquier otro valor de `?video=` lo apaga y lo olvida.
 *
 * En la página de muestra (`muestras/video.html`) se prende con `?video=medir`.
 */
export function videoDescarga(value: unknown = import.meta.env.VITE_VIDEO_DESCARGA, search: string = currentSearch()): boolean {
  if (value === "1") return true;
  const pedido = new URLSearchParams(search).get("video");
  if (pedido === "medir") return true;
  if (value !== "enlace") return false;
  try {
    if (pedido === "1") sessionStorage.setItem(CLAVE_DEL_VIDEO, "1");
    else if (pedido !== null) sessionStorage.removeItem(CLAVE_DEL_VIDEO);
    return pedido === "1" || (pedido === null && sessionStorage.getItem(CLAVE_DEL_VIDEO) === "1");
  } catch {
    /* sin almacenamiento, vale mientras la dirección lo trae */
    return pedido === "1";
  }
}
