/**
 * Quién puede usar las rutas de prueba del portero local (`/__prueba/...`: el emisor de tokens, las llaves de Google de
 * mentira, la retención de las confirmaciones, lo anotado de las salidas y los nombres del entorno). Lo usa `entrada.mjs`; se
 * prueba en Node (`guarda.test.mjs`).
 *
 * Atienden solo si se cumple todo:
 *  - El pedido llegó a un anfitrión de esta máquina (`127.0.0.1` o `localhost`), como las rutas de la llave en la red de
 *    prueba. Si trae la dirección de quien pide, también es de esta máquina.
 *  - El Worker corre con la configuración de la corrida local, que solo escribe el corredor: `LLAVE_PRUEBA` en "1" (no
 *    figura en ningún wrangler.toml), `RED` exactamente "testnet" (falta, vacía o con otro valor, no atiende) y la audiencia
 *    de Google de prueba (`*.invalid`).
 *  - No lo pide un navegador: sin `Origin` ni `Sec-Fetch-Site`, que todo navegador de hoy manda y un programa local no. Así
 *    una página abierta en esta máquina no puede pedirle tokens al portero local.
 * Si algo no se cumple, la entrada sigue de largo y contesta el portero de verdad (un 404, como cualquier ruta que no existe).
 */

export const PREFIJO_PRUEBA = "/__prueba/";
export const ANFITRIONES_LOCALES = Object.freeze(["127.0.0.1", "localhost"]);
const DIRECCIONES_LOCALES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/** Si el Worker corre con la configuración de la corrida local de prueba. */
export function esCorridaLocal(env) {
  return env?.LLAVE_PRUEBA === "1" && env?.RED === "testnet" && typeof env?.GOOGLE_CLIENT_ID === "string" && /\.invalid$/.test(env.GOOGLE_CLIENT_ID);
}

/** Si un pedido a `/__prueba/...` se atiende: `{ok: true}`, o `{ok: false, motivo}` con un nombre fijo. */
export function atiendePrueba(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PREFIJO_PRUEBA)) return { ok: false, motivo: "ruta" };
  if (!ANFITRIONES_LOCALES.includes(url.hostname)) return { ok: false, motivo: "anfitrion" };
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip !== null && !DIRECCIONES_LOCALES.has(ip)) return { ok: false, motivo: "direccion" };
  if (!esCorridaLocal(env)) return { ok: false, motivo: "configuracion" };
  if (request.headers.get("Origin") !== null || request.headers.get("Sec-Fetch-Site") !== null) return { ok: false, motivo: "navegador" };
  return { ok: true };
}
