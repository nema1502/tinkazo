/**
 * Google de mentira para la corrida local del portero: las llaves públicas (JWKS) y los tokens de identidad firmados con la
 * llave RSA de la corrida, que el corredor genera al azar y no guarda (`correr.mjs`). Solo WebCrypto: corre igual en el Worker
 * local (`entrada.mjs`) y en Node (`google-falso.test.mjs`, que los pasa por el verificador de verdad del portero).
 *
 * Un token de acá solo lo acepta un portero que tome por llaves de Google las de esta corrida, y eso pasa únicamente en la
 * corrida local, donde `entrada.mjs` contesta la dirección de las llaves. El portero desplegado pide las de Google de verdad.
 *
 * Lo que se pide (`armarToken`) sale de una lista cerrada de campos: para las pruebas negativas se puede cambiar cualquier
 * reclamo, sacar alguno, cambiar la cabecera o firmar con una llave que no está en las llaves publicadas.
 */

export const EMISOR = "https://accounts.google.com";
/** La audiencia de los tokens de la corrida local: un dominio que no puede existir. */
export const AUDIENCIA_DE_PRUEBA = "prueba.tinkazo.invalid";
/** Lo que vive un token de mentira si no se pide otra cosa: una hora, como los de Google. */
export const VIDA_S = 3600;

const ALGORITMO = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const texto = new TextEncoder();

function aB64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function deB64url(s) {
  const b = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  return Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
}
const jsonB64url = (o) => aB64url(texto.encode(JSON.stringify(o)));

/** El identificador de la llave: 16 caracteres hex del sha256 de su módulo. */
async function kidDe(n) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", texto.encode(n)));
  return Array.from(h.subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * La llave de la corrida desde su JWK privada en base64url (como llega en `PRUEBA_GOOGLE_JWK`): para firmar, y su parte
 * pública con el `kid`, para publicar. Lanza si no es una llave RSA privada.
 */
export async function llaveDeLaCorrida(jwkB64url) {
  const jwk = JSON.parse(new TextDecoder().decode(deB64url(String(jwkB64url ?? ""))));
  if (jwk?.kty !== "RSA" || typeof jwk.n !== "string" || typeof jwk.e !== "string" || typeof jwk.d !== "string") throw new Error("PRUEBA_GOOGLE_JWK no es una llave RSA privada");
  const privada = await crypto.subtle.importKey("jwk", { ...jwk, alg: "RS256", ext: true }, ALGORITMO, false, ["sign"]);
  const kid = await kidDe(jwk.n);
  return { kid, privada, publica: { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", use: "sig", kid } };
}

/** Una llave RSA de 2048 bits al azar, fuera de las publicadas: firma tokens que el portero tiene que rechazar por la firma. */
export async function llaveAjena(kid) {
  const par = await crypto.subtle.generateKey({ ...ALGORITMO, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, false, ["sign", "verify"]);
  return { kid, privada: par.privateKey };
}

/** Las llaves publicadas, con la forma de las de Google. */
export const jwksDe = (llave) => ({ keys: [llave.publica] });

/** Un token firmado: cabecera, reclamos y firma RS256 con `llave`. */
export async function firmarToken(llave, cabecera, reclamos) {
  const h = jsonB64url(cabecera);
  const c = jsonB64url(reclamos);
  const firma = new Uint8Array(await crypto.subtle.sign(ALGORITMO, llave.privada, texto.encode(`${h}.${c}`)));
  return `${h}.${c}.${aB64url(firma)}`;
}

/** Los reclamos que se pueden pedir o sacar. */
export const RECLAMOS = Object.freeze(["iss", "aud", "azp", "sub", "email", "email_verified", "iat", "exp", "nonce", "name", "hd"]);
const CAMPOS = new Set(["reclamos", "quitar", "cabecera", "firma"]);

/** Por qué no se pudo armar un token: una de estas palabras, la primera del error que lanza `armarToken`. */
const MOTIVOS_DEL_TOKEN = ["pedido", "campo", "reclamos", "reclamo", "quitar", "cabecera", "firma", "sin-llave-ajena"];

/**
 * El motivo de un error de `armarToken`, para contestarlo: una palabra de `MOTIVOS_DEL_TOKEN`, u `otro`. Nunca el mensaje ni
 * el rastro del error, ni lo que vino en el pedido.
 */
export function motivoDelToken(error) {
  const mensaje = String(error?.message ?? "");
  return MOTIVOS_DEL_TOKEN.find((m) => mensaje === m || mensaje.startsWith(`${m} `)) ?? "otro";
}

/**
 * El token de un pedido de prueba: `{reclamos, quitar, cabecera, firma}`. `reclamos` cambia o agrega reclamos de la lista
 * (el `sub` y el `email` hacen a la persona; el `nonce` es el desafío), `quitar` saca reclamos, `cabecera` cambia la cabecera
 * (`alg`, `kid`, `typ`) y `firma: "ajena"` firma con una llave que no está publicada. Sin nada, un token bueno de una persona
 * nueva, de la audiencia de la corrida, emitido ahora y que vive una hora. Lanza ante un pedido fuera de la lista.
 */
export async function armarToken(pedido, { llave, ajena = null, audiencia, ahoraS = Math.floor(Date.now() / 1000), azar = () => crypto.getRandomValues(new Uint8Array(9)) }) {
  const p = pedido ?? {};
  if (typeof p !== "object" || Array.isArray(p)) throw new Error("pedido");
  for (const k of Object.keys(p)) if (!CAMPOS.has(k)) throw new Error(`campo ${k}`);
  const pedidos = p.reclamos ?? {};
  if (typeof pedidos !== "object" || Array.isArray(pedidos)) throw new Error("reclamos");
  for (const k of Object.keys(pedidos)) if (!RECLAMOS.includes(k)) throw new Error(`reclamo ${k}`);
  const quitar = p.quitar ?? [];
  if (!Array.isArray(quitar) || quitar.some((k) => !RECLAMOS.includes(k))) throw new Error("quitar");
  const cabeceraPedida = p.cabecera ?? {};
  if (typeof cabeceraPedida !== "object" || Array.isArray(cabeceraPedida) || Object.keys(cabeceraPedida).some((k) => !["alg", "kid", "typ"].includes(k))) throw new Error("cabecera");
  if (p.firma !== undefined && p.firma !== "buena" && p.firma !== "ajena") throw new Error("firma");
  const sub = typeof pedidos.sub === "string" ? pedidos.sub : `1${Array.from(azar(), (b) => String(b % 10)).join("")}`;
  const reclamos = {
    iss: EMISOR,
    azp: audiencia,
    aud: audiencia,
    sub,
    email: `prueba-${sub}@example.com`,
    email_verified: true,
    iat: ahoraS,
    exp: ahoraS + VIDA_S,
    ...pedidos,
  };
  for (const k of quitar) delete reclamos[k];
  const firmante = p.firma === "ajena" ? ajena : llave;
  if (!firmante) throw new Error("sin-llave-ajena");
  const cabecera = { alg: "RS256", kid: llave.kid, typ: "JWT", ...cabeceraPedida };
  return firmarToken(firmante, cabecera, reclamos);
}
