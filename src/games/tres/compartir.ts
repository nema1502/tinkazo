/**
 * El modo para compartir pantalla, leído de la pestaña: lo mismo que `paraCompartir` (`state.ts`), que es lo que prende y
 * apaga el botón Para compartir y lo que mira el 2D. `?compartir=1` lo prende al abrir porque `state.ts` lo pasa a la
 * pestaña, así que acá no se lee la dirección: si se abrió con `?compartir=1` y después se apagó con el botón, está
 * apagado. Este archivo no trae `state.ts` (que lee la dirección y trae medio sitio al cargarse): la calidad del 3D y la
 * salida al 2D se prueban en Node sin eso. La clave es la misma, y una prueba lo comprueba (`tres.test.ts`).
 */
export const CLAVE_COMPARTIR = "tinkazo.compartir";

/** `true` si el modo para compartir está prendido en esta pestaña. Sin almacenamiento, apagado, como en el 2D. */
export function compartiendo(): boolean {
  try {
    return sessionStorage.getItem(CLAVE_COMPARTIR) === "1";
  } catch {
    return false;
  }
}
