/**
 * El vale de la conexión IPv4: un papelito firmado que dice con qué dirección IPv4 sale la persona en este momento.
 *
 * Este servicio contesta por IPv6 y por IPv4, y el navegador elige IPv6 cuando la hay. Didit puede anotar la otra. Son la misma casa, pero no
 * se pueden comparar. El sitio publicado contesta solo por IPv4, así que él ve la que falta: la firma con un secreto que comparten los dos
 * (`IDENTIDAD_VALE_SECRETO`), el navegador trae el vale con su pedido y acá cuenta como una conexión más de esa persona.
 *
 * No dice quién es ni alcanza para nada solo: vale unos minutos, y nada más que junto a una sesión comprobada.
 */
import { firmaBuena } from "./aviso-firmado";

export const VIDA_DEL_VALE_MS = 5 * 60_000;
/** Los dos relojes pueden no ir iguales. */
const MARGEN_MS = 60_000;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/;
const VALE = /^(\d{13})_([\d.]{7,15})_([0-9a-f]{64})$/;

const texto = new TextEncoder();
const mensaje = (vence: string, ip: string) => texto.encode(`tinkazo/identidad/vale/v1:${vence}:${ip}`);
const llave = (secreto: string, uso: "sign" | "verify") => crypto.subtle.importKey("raw", texto.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, [uso]);

/** Lo que hace el sitio, con la dirección que le da su plataforma y nunca con una que mande el navegador. Null si no es IPv4. */
export async function firmarVale(ip: string, ahora: number, secreto: string): Promise<string | null> {
  if (!IPV4.test(ip)) return null;
  const vence = String(ahora + VIDA_DEL_VALE_MS);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await llave(secreto, "sign"), mensaje(vence, ip)));
  return `${vence}_${ip}_${Array.from(mac, (n) => n.toString(16).padStart(2, "0")).join("")}`;
}

/** La dirección de un vale bueno, o null. Uno vencido o mal hecho es como no traer ninguno. */
export async function leerVale(vale: unknown, ahora: number, secreto: string): Promise<string | null> {
  const partes = typeof vale === "string" && secreto !== "" ? VALE.exec(vale) : null;
  if (!partes) return null;
  const [, vence, ip, mac] = partes as unknown as [string, string, string, string];
  if (!IPV4.test(ip) || !(await firmaBuena(await llave(secreto, "verify"), mensaje(vence, ip), mac))) return null;
  const falta = Number(vence) - ahora;
  return falta > 0 && falta <= VIDA_DEL_VALE_MS + MARGEN_MS ? ip : null;
}
