/**
 * El desafío de un solo uso de la llave de quien organiza (contrato de las rutas, ruta 1), sin escribir nada al emitirlo.
 *
 * Son 32 bytes, como pide el contrato (43 caracteres en base64url):
 *  - 16 al azar;
 *  - 4 con su vencimiento, en segundos desde 1970 (entero sin signo, el byte más grande primero);
 *  - 12 de un HMAC-SHA256 truncado sobre esos 20 bytes seguidos del propósito, con una clave derivada de `SESION_SECRETO`
 *    con su propia etiqueta (nunca la misma clave que firma las sesiones).
 *
 * Así `POST /v1/llave/desafio`, que no pide token ni sesión, no escribe en el objeto que paga los sellos: el Worker lo arma y
 * lo contesta solo. Lo que lo vuelve de un solo uso es la tabla `desafios`, donde se inserta en la misma transacción que acepta
 * el token que lo trae como nonce (`Personas.gastarDesafio`): un desafío que ya está en la tabla se gastó. Un desafío de otro
 * propósito, con un byte cambiado o firmado con otro secreto no pasa `leerDesafio`.
 */
import { type Proposito, aBase64url, deBase64url } from "../../../../src/llave/contrato-portero";

/** Para qué se emite: lo del contrato de las rutas y entrar con la huella, que tiene su propia ruta (`rutas-huella.ts`). */
export type PropositoDelDesafio = Proposito | "huella";

/** Lo que vive un desafío: 5 minutos. */
export const DESAFIO_S = 300;
/** La etiqueta con que se deriva la clave de los desafíos de `SESION_SECRETO`. Cambiarla invalida los desafíos vivos y nada más. */
export const ETIQUETA_DESAFIO = "tinkazo/llave/desafio/v1";
const AZAR = 16;
const VENCE = 4;
const MAC = 12;
const LARGO = AZAR + VENCE + MAC;

const texto = new TextEncoder();

/** La clave de los desafíos: el HMAC de la etiqueta con `SESION_SECRETO`, usado como clave de otro HMAC. */
async function claveDeDesafios(secreto: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", texto.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derivada = new Uint8Array(await crypto.subtle.sign("HMAC", base, texto.encode(ETIQUETA_DESAFIO)));
  return crypto.subtle.importKey("raw", derivada, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

/** Los 12 bytes del HMAC sobre los 20 primeros del desafío y el propósito. */
async function macDe(clave: CryptoKey, cuerpo: Uint8Array, proposito: PropositoDelDesafio): Promise<Uint8Array> {
  const p = texto.encode(proposito);
  const datos = new Uint8Array(AZAR + VENCE + p.length);
  datos.set(cuerpo.subarray(0, AZAR + VENCE), 0);
  datos.set(p, AZAR + VENCE);
  return new Uint8Array(await crypto.subtle.sign("HMAC", clave, datos)).slice(0, MAC);
}

/** Un desafío nuevo de un propósito, que vence 5 minutos después de `ahora` (ms). No escribe nada. */
export async function emitirDesafio(
  proposito: PropositoDelDesafio,
  ahora: number,
  secreto: string,
  azar: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): Promise<{ desafio: string; vence: number }> {
  const venceS = Math.floor(ahora / 1000) + DESAFIO_S;
  const bytes = new Uint8Array(LARGO);
  const alAzar = azar(AZAR);
  if (alAzar.length !== AZAR) throw new Error("desafio-azar");
  bytes.set(alAzar, 0);
  new DataView(bytes.buffer).setUint32(AZAR, venceS, false);
  bytes.set(await macDe(await claveDeDesafios(secreto), bytes, proposito), AZAR + VENCE);
  return { desafio: aBase64url(bytes), vence: venceS * 1000 };
}

/**
 * El vencimiento (ms) de un desafío emitido por el portero para este propósito, o null si no tiene la forma, si su firma no
 * cierra con el secreto o si es de otro propósito. No mira si venció ni si se usó: eso lo mira quien lo gasta, en su tramo.
 */
export async function leerDesafio(desafio: string, proposito: PropositoDelDesafio, secreto: string): Promise<{ vence: number } | null> {
  const bytes = deBase64url(desafio);
  if (bytes === null || bytes.length !== LARGO) return null;
  const esperado = await macDe(await claveDeDesafios(secreto), bytes, proposito);
  // Comparación sin cortar en la primera diferencia.
  let diferencia = 0;
  for (let i = 0; i < MAC; i++) diferencia |= (esperado[i] as number) ^ (bytes[AZAR + VENCE + i] as number);
  if (diferencia !== 0) return null;
  return { vence: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(AZAR, false) * 1000 };
}
