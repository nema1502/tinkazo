/**
 * El pase de quien entra con la huella para ver qué premios la esperan (#557). La sala contesta los premios de una persona si prueba quién es,
 * y quien entra con la huella no trae ningún token de Google (`src/ui/premio-esperando.ts`). Por eso el portero, que acaba de comprobar quién
 * es, lo firma con el secreto que ya comparte con la sala, y la sala lo acepta en `POST /v1/mis-premios` donde va su propio pase. No sirve para
 * nada más: ni para entrar, ni para dejar una cuenta, ni para ver un código.
 *
 *   `h1.{vence}.{sujeto}.{mac}`: hasta cuándo vale (ms, lo mismo que la sesión), el código del Google de la persona (`sujetoDeGoogle`, que su
 *   navegador ya tiene) y un HMAC-SHA256 de todo lo anterior, con una clave derivada de `SALA_SECRETO` con su propia etiqueta. El secreto
 *   tal cual viaja como cabecera entre los dos servicios: así un pase nunca se confunde con otra cosa firmada.
 */
import { aBase64url, deBase64url } from "../../../../src/entrar-con-la-huella/contrato";

const ETIQUETA = "tinkazo/sala/pase-del-premio/v1";
const ES_PASE = /^(h1\.(\d{13})\.([0-9a-f]{64}))\.([A-Za-z0-9_-]{43})$/;
/** `SALA_SECRETO_MINIMO` de `../config.ts` y `SESION_MS` de `./sesion.ts`, copiados: la sala usa este archivo sin traer los del portero. Una prueba los ata. */
export const SECRETO_MINIMO = 32;
export const VIDA_DEL_PASE_DEL_PREMIO_MS = 30 * 24 * 3_600_000;
const texto = new TextEncoder();
const HMAC = { name: "HMAC", hash: "SHA-256" } as const;

/** La clave de estos pases, o null sin un secreto que sirva. */
async function claveDe(secreto: string | undefined): Promise<CryptoKey | null> {
  if (!secreto || secreto.length < SECRETO_MINIMO) return null;
  const base = await crypto.subtle.importKey("raw", texto.encode(secreto), HMAC, false, ["sign"]);
  return crypto.subtle.importKey("raw", await crypto.subtle.sign("HMAC", base, texto.encode(ETIQUETA)), HMAC, false, ["sign", "verify"]);
}

/** El pase de ese Google, hasta `vence`, o null si este servicio no comparte el secreto con ninguna sala. */
export async function paseDelPremio(sujeto: string, vence: number, secreto: string | undefined): Promise<string | null> {
  const clave = await claveDe(secreto);
  if (clave === null) return null;
  const dice = `h1.${vence}.${sujeto}`;
  return `${dice}.${aBase64url(new Uint8Array(await crypto.subtle.sign("HMAC", clave, texto.encode(dice))))}`;
}

/** De qué Google es ese pase, o null si no lo firmó el portero, ya venció o dice una hora que ninguno puede decir. */
export async function sujetoDelPase(pase: string, ahora: number, secreto: string | undefined): Promise<string | null> {
  const partes = ES_PASE.exec(pase);
  const mac = deBase64url(partes?.[4]);
  const vence = Number(partes?.[2]);
  if (!partes || !mac || !(vence > ahora && vence <= ahora + VIDA_DEL_PASE_DEL_PREMIO_MS)) return null;
  const clave = await claveDe(secreto);
  return clave !== null && (await crypto.subtle.verify("HMAC", clave, mac, texto.encode(partes[1] as string))) ? (partes[3] as string) : null;
}
