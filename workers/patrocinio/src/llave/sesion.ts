/**
 * La sesión propia del portero para quien organiza con la llave: `tk1.{carga}.{mac}`, sin estado.
 *
 *  - `carga`: base64url sin relleno del JSON `{v:1, p, i, e}`: la persona (`v1:…`), la hora de emisión y la de vencimiento, en
 *    milisegundos. Vive 30 días (18-dic; antes, 12 horas). Sin correo, nombre ni nada de Google. La emisión es la de lo que la
 *    autorizó (el token de Google o la sesión con que se creó), no la hora en que sale: crear con la sesión mira esa emisión.
 *  - `mac`: HMAC-SHA256 con `SESION_SECRETO` sobre el texto `tk1.` seguido de la carga, en base64url (43 caracteres). Se
 *    verifica con `crypto.subtle.verify`, que compara en tiempo constante.
 *
 * Una sesión vale si su mac es bueno, si no venció, si la persona existe y no está bloqueada, y si su emisión no es anterior a
 * `personas.sesion_desde`. Marcar una llave perdida y cerrar todas las sesiones suben esa hora: cortan todas las sesiones de la
 * persona sin una tabla de sesiones. Lo que no empiece con `tk1.` ni se parsea (`contrato-portero.ts`, `sesionDeCabecera`), y
 * nunca sale hacia el proveedor de cuentas (`pollar.ts`, `formaDeToken`).
 *
 * La lectura (con su espera para el mac) va aparte de mirar si sigue vigente (síncrono, con la fila de la persona): así cada
 * ruta mira la fila en el mismo tramo sin esperas en que escribe.
 */
import { PREFIJO_SESION, aBase64url, deBase64url, esSesion } from "../../../../src/llave/contrato-portero";

/** Cuánto vive una sesión: 30 días. Sortear no la necesita, y preparar un aparato con ella pide que sea de menos de 180 s. */
export const SESION_MS = 30 * 24 * 3_600_000;
/** Lo más vieja que puede ser la sesión con que se crea una cuenta, en lugar del token de Google: 180 s desde su emisión. */
export const SESION_PARA_CREAR_MS = 180_000;

const ES_PERSONA = /^v1:[0-9a-f]{64}$/;

/** Lo que lleva una sesión adentro. */
export interface CargaDeSesion {
  v: 1;
  /** La persona. */
  p: string;
  /** Cuándo se emitió, en ms. */
  i: number;
  /** Cuándo vence, en ms. */
  e: number;
}

export type RazonDeSesion = "forma" | "vencida" | "cortada";

const texto = new TextEncoder();

async function llaveDe(secreto: string, usos: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", texto.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, usos);
}

/** Una sesión nueva para `persona`, emitida en `desde` (ms) y que vence 30 días después. */
export async function emitirSesion(persona: string, desde: number, secreto: string): Promise<{ sesion: string; vence: number }> {
  if (!ES_PERSONA.test(persona) || !Number.isSafeInteger(desde) || desde < 0) throw new Error("sesion-forma");
  const vence = desde + SESION_MS;
  const carga = aBase64url(texto.encode(JSON.stringify({ v: 1, p: persona, i: desde, e: vence })));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await llaveDe(secreto, ["sign"]), texto.encode(`${PREFIJO_SESION}${carga}`)));
  return { sesion: `${PREFIJO_SESION}${carga}.${aBase64url(mac)}`, vence };
}

/**
 * La carga de una sesión con el mac bueno, o `forma` si no tiene la forma, si el mac no cierra con el secreto o si la carga no
 * es exactamente `{v:1, p, i, e}` con sus tipos. No mira si venció ni la persona: eso es `vigente`.
 */
export async function leerSesion(sesion: string, secreto: string): Promise<{ ok: true; carga: CargaDeSesion } | { ok: false; razon: "forma" }> {
  const mala = { ok: false, razon: "forma" } as const;
  if (!esSesion(sesion)) return mala;
  const partes = sesion.slice(PREFIJO_SESION.length).split(".");
  if (partes.length !== 2) return mala;
  const [carga, macTexto] = partes as [string, string];
  const mac = deBase64url(macTexto);
  if (mac === null || mac.length !== 32) return mala;
  let buena = false;
  try {
    buena = await crypto.subtle.verify("HMAC", await llaveDe(secreto, ["verify"]), new Uint8Array(mac), texto.encode(`${PREFIJO_SESION}${carga}`));
  } catch {
    buena = false;
  }
  if (!buena) return mala;
  const bytes = deBase64url(carga);
  if (bytes === null) return mala;
  let o: unknown;
  try {
    o = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return mala;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return mala;
  const c = o as Record<string, unknown>;
  const claves = Object.keys(c).sort();
  if (claves.join(",") !== "e,i,p,v" || c.v !== 1 || typeof c.p !== "string" || !ES_PERSONA.test(c.p)) return mala;
  if (!Number.isSafeInteger(c.i) || !Number.isSafeInteger(c.e) || (c.i as number) < 0 || (c.e as number) <= (c.i as number)) return mala;
  return { ok: true, carga: { v: 1, p: c.p, i: c.i as number, e: c.e as number } };
}

/** Lo que se mira de la fila de la persona para saber si su sesión sigue. */
export interface FilaParaSesion {
  sesion_desde: number;
  bloqueada: number | boolean;
}

/**
 * Si una sesión con el mac bueno sigue: `vencida` si pasó su hora, `cortada` si la persona no existe, está bloqueada o cortó
 * sus sesiones después de emitirla. Síncrono: se llama en el mismo tramo en que la ruta escribe.
 */
export function vigente(carga: CargaDeSesion, fila: FilaParaSesion | null, ahora: number): { ok: true } | { ok: false; razon: "vencida" | "cortada" } {
  if (carga.e <= ahora) return { ok: false, razon: "vencida" };
  if (!fila || Number(fila.bloqueada) !== 0 || carga.i < Number(fila.sesion_desde)) return { ok: false, razon: "cortada" };
  return { ok: true };
}
