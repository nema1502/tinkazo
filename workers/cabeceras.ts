/**
 * Las cabeceras de seguridad de los servicios de `workers/`, en un solo lugar (issue 269). Hoy las mandan cuenta, enlaces
 * y sala. Musica, vigilante y patrocinio todavía no.
 *
 * Los servicios atienden celulares en redes de eventos que nadie controla. Tres defensas baratas van en cada respuesta:
 * forzar HTTPS en el subdominio, no adivinar el tipo de un archivo y no mandarle a nadie de afuera la dirección de
 * donde se viene. Las respuestas JSON suman una política que no deja cargar nada ni meterlas en un marco.
 *
 * `conSeguridad` se aplica a la salida de cada servicio, así ninguna ruta que devuelve una respuesta se queda sin ellas.
 * Cuenta y enlaces atrapan lo que no esperaban y contestan un 500 con ellas. La sala todavía no: una excepción sin atrapar
 * ahí la contesta Cloudflare con su propio error, sin estas cabeceras. Lo que una respuesta ya trae no se pisa: la página
 * del celular de la sala conserva su propia política (`CABECERAS_PAGINA`).
 */

/** Las que van en toda respuesta. HSTS por dos años, con los subdominios y sin pedir la lista de precarga. */
export const CABECERAS_DE_SEGURIDAD: Readonly<Record<string, string>> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

/** La política de una respuesta JSON: no carga nada y no se deja meter en un marco. */
export const POLITICA_DE_JSON = "default-src 'none'; frame-ancestors 'none'";

/** El 101 de un WebSocket lleva el socket en la respuesta: copiarla lo perdería, así que pasa tal cual. */
const CAMBIO_DE_PROTOCOLO = 101;

/**
 * La misma respuesta con las cabeceras de seguridad que le falten. Se copia porque la de `Response.redirect` o la que
 * llega de un Durable Object traen las cabeceras inmutables.
 */
export function conSeguridad(respuesta: Response): Response {
  if (respuesta.status === CAMBIO_DE_PROTOCOLO) return respuesta;
  const segura = new Response(respuesta.body, respuesta);
  for (const [nombre, valor] of Object.entries(CABECERAS_DE_SEGURIDAD)) {
    if (!segura.headers.has(nombre)) segura.headers.set(nombre, valor);
  }
  const esJson = (segura.headers.get("Content-Type") ?? "").startsWith("application/json");
  if (esJson && !segura.headers.has("Content-Security-Policy")) segura.headers.set("Content-Security-Policy", POLITICA_DE_JSON);
  return segura;
}
