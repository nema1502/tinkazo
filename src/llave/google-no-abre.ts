/**
 * La ventana de Google que no se abre (#793). Si el navegador la bloquea, Google no avisa nada a la página: el toque quedaba mudo. Se
 * reconoce porque la página sigue adelante: con la ventana de Google abierta, la que tiene el foco es ella (y en el celular la página
 * queda tapada). Ocho segundos seguidos así después del toque, y la pantalla dice qué hacer. No abre nada.
 *
 * Quien está eligiendo su cuenta no lo ve, tarde lo que tarde. Si cierra la ventana de Google sin elegir, los ocho segundos cuentan
 * desde que volvió.
 */
export const TOPE_SIN_GOOGLE_MS = 8_000;
const CADA_MS = 1_000;

/** Empieza a contar desde el toque en el botón de Google. Devuelve cómo dejar de contar. `alNoAbrir` se llama una sola vez. */
export function vigilarQueAbraGoogle(alNoAbrir: () => void, doc: Pick<Document, "visibilityState" | "hasFocus"> = document): () => void {
  let adelante = 0;
  const reloj = setInterval(() => {
    adelante = doc.visibilityState === "hidden" || !doc.hasFocus() ? 0 : adelante + CADA_MS;
    if (adelante < TOPE_SIN_GOOGLE_MS) return;
    clearInterval(reloj);
    alNoAbrir();
  }, CADA_MS);
  return () => clearInterval(reloj);
}
