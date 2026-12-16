/**
 * La puerta de entrada del portero SOLO para probarlo en esta máquina con `wrangler dev` (la levanta `correr.mjs`).
 *
 * No se despliega nunca: el despliegue usa `src/index.ts` por `wrangler.toml`, y nada de esta carpeta está en lo que ese
 * archivo importa (lo exigen `aislamiento.test.mjs` y el armado en seco de `armado.mjs`). Acá se reexportan el objeto
 * `Patrocinio` y el Worker sin tocar una línea del portero. Lo único distinto es lo que hay AFUERA:
 *
 *  - Las salidas (`salidas.mjs`): cada `fetch` del Worker y del objeto se anota. Solo la red de prueba sale de verdad, y sin
 *    seguir redirecciones: si contesta con una, se anota adónde mandaba y el pedido se rechaza. La dirección de las llaves de
 *    Google la contesta la imitación, con las llaves de la corrida. Todo lo demás se rechaza con 599, y el corredor falla si
 *    se anotó algo de la red principal, cualquier otra salida o una redirección, o si lo anotado se desbordó.
 *  - Google (`google-falso.mjs`): las llaves públicas salen de `PRUEBA_GOOGLE_JWK`, la llave RSA que genera el corredor en
 *    cada corrida, y `POST /__prueba/token` emite tokens firmados con ella.
 *  - La retención de las confirmaciones (`RetencionDeConfirmaciones` de `salidas.mjs`): con `POST /__prueba/retener
 *    {"confirmaciones": true}`, la consulta de una transacción a la red de prueba no sale y contesta 503. La prueba de la llave
 *    la pone para que su creación quede en el aire hasta el reinicio; `GET /__prueba/retener` dice si está puesta y cuántas
 *    retuvo. Vive en la memoria de este arranque: el portero que se levanta de nuevo nace sin ella.
 *
 * Las rutas de prueba (`/__prueba/token`, `/__prueba/google`, `/__prueba/retener`, `/__prueba/salidas` y
 * `/__prueba/entorno`) atienden solo lo que deja pasar `guarda.mjs`: un pedido a esta máquina, que no viene de un navegador,
 * con la configuración de la corrida local. Si no, el pedido sigue al portero de verdad y recibe su 404.
 */
import { env as entornoDelModulo } from "cloudflare:workers";
import real, { Patrocinio } from "../src/index.ts";
import { armarToken, jwksDe, llaveAjena, llaveDeLaCorrida } from "./google-falso.mjs";
import { PREFIJO_PRUEBA, atiendePrueba } from "./guarda.mjs";
import { RegistroDeSalidas, RetencionDeConfirmaciones, crearFetchDeLaGuarda } from "./salidas.mjs";

export { Patrocinio };

const fetchDeVerdad = globalThis.fetch;
const MAX_CUERPO_PRUEBA = 4096;

const registro = new RegistroDeSalidas();
const retencion = new RetencionDeConfirmaciones();
let googleCaido = false;
let llave = null;
let ajena = null;
let entornoDelPedido = null;

const json = (cuerpo, estado = 200, extra = {}) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra } });

/** Las variables del Worker: las del módulo (sirven también dentro del objeto) o, si no, las del último pedido. */
const entorno = () => entornoDelModulo ?? entornoDelPedido ?? {};

/** La llave de Google de la corrida, una vez por arranque. null si el corredor no la cargó. */
function llaveDeGoogle() {
  const jwk = entorno().PRUEBA_GOOGLE_JWK;
  if (!jwk) return Promise.resolve(null);
  llave ??= llaveDeLaCorrida(jwk);
  return llave;
}

globalThis.fetch = crearFetchDeLaGuarda({
  registro,
  retencion,
  deVerdad: fetchDeVerdad,
  llavesDeGoogle: async () => {
    const l = googleCaido ? null : await llaveDeGoogle().catch(() => null);
    if (!l) return json({ error: "sin-llaves" }, 503);
    return json(jwksDe(l), 200, { "Cache-Control": "public, max-age=300" });
  },
});

/** El cuerpo JSON de un pedido de prueba, con tope. null si no es un objeto JSON. */
async function cuerpoDe(request) {
  const t = await request.text();
  if (t.length > MAX_CUERPO_PRUEBA) return null;
  try {
    const o = JSON.parse(t || "{}");
    return o && typeof o === "object" && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
}

async function atenderPrueba(request, env, url) {
  const ruta = url.pathname.slice(PREFIJO_PRUEBA.length);
  if (ruta === "salidas" && request.method === "GET") return json(registro.resumen());
  if (ruta === "entorno" && request.method === "GET") return json({ nombres: Object.keys(env).sort() });
  if (ruta === "retener" && request.method === "GET") return json(retencion.resumen());
  if (ruta === "retener" && request.method === "POST") {
    const c = await cuerpoDe(request);
    if (!c || typeof c.confirmaciones !== "boolean" || Object.keys(c).length !== 1) return json({ error: "pedido" }, 400);
    retencion.poner(c.confirmaciones);
    return json(retencion.resumen());
  }
  if (ruta === "google" && request.method === "POST") {
    const c = await cuerpoDe(request);
    if (!c || typeof c.caidas !== "boolean") return json({ error: "pedido" }, 400);
    googleCaido = c.caidas;
    return json({ caidas: googleCaido });
  }
  if (ruta === "token" && request.method === "POST") {
    const c = await cuerpoDe(request);
    if (!c) return json({ error: "pedido" }, 400);
    const l = await llaveDeGoogle().catch(() => null);
    if (!l) return json({ error: "sin-llave" }, 503);
    ajena ??= llaveAjena(l.kid);
    try {
      return json({ token: await armarToken(c, { llave: l, ajena: await ajena, audiencia: env.GOOGLE_CLIENT_ID }) });
    } catch (e) {
      return json({ error: "pedido", detalle: String(e?.message ?? e).slice(0, 60) }, 400);
    }
  }
  return json({ error: "no-existe" }, 404);
}

export default {
  ...real,
  async fetch(request, env, ctx) {
    entornoDelPedido = env;
    const url = new URL(request.url);
    if (url.pathname.startsWith(PREFIJO_PRUEBA) && atiendePrueba(request, env).ok) return atenderPrueba(request, env, url);
    return real.fetch(request, env, ctx);
  },
};
