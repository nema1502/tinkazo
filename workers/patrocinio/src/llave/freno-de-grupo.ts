/**
 * El grupo de dirección de quien pide y el día, como los guarda `frenos_ip`: los usan la creación de cuentas (`crear.ts`) y el
 * regalo de la llave (`rutas-identidad.ts`), para contar por conexión sin guardar ninguna dirección.
 */
import { grupoDeIp } from "../config";

/** La etiqueta con que se deriva de `SESION_SECRETO` la clave del freno por grupo de dirección. */
export const ETIQUETA_FRENO_IP = "tinkazo/llave/freno-ip/v1";

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/** El día UTC de un instante, `AAAA-MM-DD`: lo único del momento que guarda el freno por grupo. */
export const diaUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * El grupo de dirección de quien pide, como lo guarda `frenos_ip`: el HMAC (con una clave derivada de `SESION_SECRETO` con su
 * propia etiqueta) del prefijo /24 de una IPv4 o /64 de una IPv6, en hex y truncado a 16 bytes. Nunca la dirección.
 */
export async function grupoDeFreno(ip: string, secreto: string): Promise<string> {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(grupoDeIp(ip));
  const prefijo = v4 ? `${v4[1]}.${v4[2]}.${v4[3]}.0/24` : grupoDeIp(ip);
  const texto = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", texto.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derivada = new Uint8Array(await crypto.subtle.sign("HMAC", base, texto.encode(ETIQUETA_FRENO_IP)));
  const clave = await crypto.subtle.importKey("raw", derivada, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", clave, texto.encode(prefijo))).slice(0, 16));
}
