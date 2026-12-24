/**
 * Las palabras que la gente escribe en la barra y que no tienen una página con ese nombre: a dónde va cada una (`src/n.ts`).
 *
 * Ninguna es una dirección que se pueda elegir: están reservadas en `reglas.ts`, y una prueba lo cuida. Otra prueba mira que ningún
 * destino vuelva a caer en `n.html`, que es quien las lee: `/en` iba a `/en/`, que es ella misma, y la página se recargaba sin parar.
 */
export const PUERTAS: ReadonlyMap<string, string> = new Map([
  ["en", "/?lang=en"],
  ["es", "/?lang=es"],
  ["pt", "/?lang=pt"],
  ["empresas", "/crear-campana.html"],
  ["ayuda", "/#preguntas"],
  ["help", "/#preguntas"],
  ["contacto", "/terminos.html#contacto"],
  ["contact", "/terminos.html#contacto"],
  ["privacidad", "/terminos.html#privacidad"],
  ["privacy", "/terminos.html#privacidad"],
  ["terms", "/terminos.html"],
  ["pricing", "/precios.html"],
]);
