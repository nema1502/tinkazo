/**
 * Lo que Ganaste suma en una campaña de personas con el premio en dólares, en español y en inglés: que ya vieron su código y el botón para
 * recibir su premio, que llega siempre a su cuenta de Tinkazo.
 *
 * Es un diccionario propio y no va con los de la página: se baja con lo de Ganaste (`premio.ts`), durante la espera, y la entrada
 * de la página no lo carga. No pasa por el armado del sitio, que mete en el HTML solo las claves que nombran los archivos de la
 * página: se lee desde acá, con `TEXTOS_GANASTE_DOLARES[idioma][clave]`.
 */

export const TEXTOS_GANASTE_DOLARES: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    // La marca escribió en su compu el código que le mostraron.
    gdVisto: "Listo, {empresa} ya vio tu código.",
    // Con la cuenta llegando sola a quien organiza (issue 584).
    gdRecibir: "Recibir mi premio",
  },
  en: {
    gdVisto: "Done, {empresa} has seen your code.",
    gdRecibir: "Get my prize",
  },
};
