/**
 * Quién es cada persona, para quien entra con la huella (#557): ahí no hay un token de Google, y la página necesita los dos datos que
 * hoy saca de él. El código con que sabe qué es de cada uno en ese navegador (`sujeto`) y el nombre, de donde sale su personaje. Si ese
 * Google abre la cuenta de un correo, va también el código del Google (`deGoogle`): sin él, un aparato nuevo no sabe que los dos son la misma
 * persona, y al confirmar con su propio Google le diría que es de otra.
 *
 * Se guardan cifrados: AES-GCM con una clave derivada de `PERSONA_SECRETO_V1` con su propia etiqueta, 12 bytes al azar por fila, y atados a
 * esa persona (una fila copiada a otra no se abre). Nunca el correo, la foto ni el identificador de Google. No van en la copia semanal.
 *
 * `cuando` es la última vez que esa persona pasó por Google: después de cerrar todas las sesiones, la huella no abre hasta la siguiente.
 *
 * `llaves_piden_google` son las llaves que no abren aunque esa persona ya haya pasado por Google: las que tenía al cerrar todas las sesiones.
 * Cada una vuelve a abrir cuando firma junto con una sesión de esa persona de después del corte (`rutas-huella.ts`). Así, entrar con Google en
 * el celular no le abre la puerta a la compu prestada. La que se copia a otros aparatos no sale nunca de acá: es la misma en todos. Se anotan
 * también con la huella apagada, y al nacer la tabla se llena con las de quien ya había cerrado sus sesiones: si no, prenderla olvidaría esos cierres.
 *
 * Las dos tablas se crean al usarse. Si no se puede crear, leer o escribir, entrar con Google sigue igual y la huella pide Google.
 */
import type { Sql } from "../cupos";
import { aBase64url, deBase64url } from "../../../../src/entrar-con-la-huella/contrato";
import { esSujeto } from "../../../../src/llave/contrato-correo";
import { sujetoDeGoogle } from "./formas-de-entrar";

const TABLA = "CREATE TABLE IF NOT EXISTS quien_entra (persona TEXT PRIMARY KEY, quien TEXT NOT NULL, cuando INTEGER NOT NULL)";
const TABLA_DE_LAS_QUE_PIDEN = "CREATE TABLE IF NOT EXISTS llaves_piden_google (cuenta TEXT PRIMARY KEY)";
/** Cambiarla deja sin leer lo guardado: cada persona entra una vez más con Google. */
const ETIQUETA = "tinkazo/llave/quien-entra/v1";
const AZAR = 12;
/** Lo mismo que se queda el sitio (`src/ingreso/perfil.ts`): con otro largo, el personaje sería otro. */
const LARGO_DEL_NOMBRE = 200;

const texto = new TextEncoder();

export interface QuienEs {
  sujeto: string;
  nombre: string;
  /** El del Google con que entra, solo si abre otra cuenta que la suya (unida a la de un correo). */
  deGoogle?: string;
}

async function claveDe(secreto: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", texto.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derivada = await crypto.subtle.sign("HMAC", base, texto.encode(ETIQUETA));
  return crypto.subtle.importKey("raw", derivada, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function cifrarQuien(persona: string, q: QuienEs, secreto: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(AZAR));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: texto.encode(persona) }, await claveDe(secreto), texto.encode(JSON.stringify({ sujeto: q.sujeto, nombre: q.nombre, ...(q.deGoogle ? { deGoogle: q.deGoogle } : {}) }))));
  const todo = new Uint8Array(AZAR + cifrado.length);
  todo.set(iv, 0);
  todo.set(cifrado, AZAR);
  return aBase64url(todo);
}

/** null si no se puede abrir: otra persona, otro secreto o una fila rota. Nunca lanza. */
export async function descifrarQuien(persona: string, guardado: string, secreto: string): Promise<QuienEs | null> {
  const todo = deBase64url(guardado);
  if (todo === null || todo.length <= AZAR) return null;
  try {
    const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: todo.slice(0, AZAR), additionalData: texto.encode(persona) }, await claveDe(secreto), todo.slice(AZAR));
    const o = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(claro)) as Record<string, unknown>;
    return esSujeto(o.sujeto) && typeof o.nombre === "string" ? { sujeto: o.sujeto, nombre: o.nombre, ...(esSujeto(o.deGoogle) ? { deGoogle: o.deGoogle } : {}) } : null;
  } catch {
    return null;
  }
}

/** El nombre de un token que ya pasó `identidadDe`, o vacío. */
export function nombreDelToken(token: string): string {
  try {
    const carga = (token.split(".")[1] ?? "").replace(/=+$/, "");
    const bytes = Uint8Array.from(atob(carga.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const o = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as Record<string, unknown>;
    return typeof o.name === "string" ? o.name.trim().slice(0, LARGO_DEL_NOMBRE) : "";
  } catch {
    return "";
  }
}

/** Lo guardado de una persona, o null. Síncrono. Lanza si la tabla no está. */
export function filaDeQuien(sql: Sql, persona: string): { quien: string; cuando: number } | null {
  const f = sql.exec("SELECT quien, cuando FROM quien_entra WHERE persona = ?", persona).toArray()[0];
  return f ? { quien: String(f.quien), cuando: Number(f.cuando) } : null;
}

/** Borra lo guardado de una persona, si lo pide. Dice si había. Donde nunca se prendió no hay tabla, y no había nada. */
export function olvidarQuien(sql: Sql, persona: string): boolean {
  if (!hayTabla(sql, "quien_entra") || filaDeQuien(sql, persona) === null) return false;
  sql.exec("DELETE FROM quien_entra WHERE persona = ?", persona);
  return true;
}

const hayTabla = (sql: Sql, nombre: string): boolean => sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", nombre).toArray().length > 0;

/**
 * Crea la tabla de las llaves que piden Google y, al nacer, la llena con las de antes: toda llave preparada antes del último corte de sesiones
 * de su persona. De ese corte no quedó por qué fue: las de quien solo sacó un aparato se anotan igual. Si no se puede llenar no queda creada, así
 * la próxima vez lo intenta otra vez. Síncrono. Lanza.
 */
function crearLaDeLasQuePiden(sql: Sql): void {
  if (hayTabla(sql, "llaves_piden_google")) return;
  sql.exec(TABLA_DE_LAS_QUE_PIDEN);
  try {
    sql.exec("INSERT OR IGNORE INTO llaves_piden_google (cuenta) SELECT c.cuenta FROM cuentas_llave c JOIN personas p ON p.persona = c.persona WHERE c.creada < p.sesion_desde AND c.estado <> 'perdida'");
  } catch (e) {
    sql.exec("DROP TABLE llaves_piden_google");
    throw e;
  }
}

/** Crea las dos tablas si no están. Dice si se puede usar. */
export function tablaDeQuien(sql: Sql, registrar?: (evento: string, datos: Record<string, string | number>) => void): boolean {
  try {
    sql.exec(TABLA);
    crearLaDeLasQuePiden(sql);
    return true;
  } catch (e) {
    registrar?.("error-interno", { donde: "quien-entra-tabla", error: e instanceof Error ? e.name : "desconocido" });
    return false;
  }
}

type Registrar = (evento: string, datos: Record<string, string | number>) => void;

/**
 * Se cerraron todas las sesiones de esta persona, o dejó de abrirla un Google: cada llave que tiene pide Google otra vez, en su aparato.
 * Síncrono, en el mismo tramo que corta las sesiones. También con la huella apagada: el día que se prenda, ese cierre sigue valiendo. Nunca
 * lanza: cerrar las sesiones no depende de esto, y sin la marca la huella igual no abre hasta que la persona pase por Google.
 */
export function pedirGoogleEnCadaLlave(sql: Sql, persona: string, registrar?: Registrar): void {
  try {
    crearLaDeLasQuePiden(sql);
    sql.exec("INSERT OR IGNORE INTO llaves_piden_google (cuenta) SELECT cuenta FROM cuentas_llave WHERE persona = ? AND estado <> 'perdida'", persona);
  } catch (e) {
    registrar?.("error-interno", { donde: "llaves-piden-google", error: e instanceof Error ? e.name : "desconocido" });
  }
}

/** Si esta llave pide Google. Síncrono. Lanza si la tabla no está. */
export const pideGoogle = (sql: Sql, cuenta: string): boolean => sql.exec("SELECT 1 AS n FROM llaves_piden_google WHERE cuenta = ?", cuenta).toArray().length > 0;
/** Firmó junto con una sesión de su persona: vuelve a abrir sola. */
export const yaNoPideGoogle = (sql: Sql, cuenta: string): void => void sql.exec("DELETE FROM llaves_piden_google WHERE cuenta = ?", cuenta);

const nada = (): void => undefined;

/**
 * Lo que hay que anotar de quien acaba de pasar por Google, ya cifrado: devuelve la función que lo escribe, para llamarla en el tramo que
 * acepta ese Google, con su hora. Con la huella apagada, o si algo falla, no anota nada. Ninguna de las dos mitades lanza: entrar con
 * Google nunca depende de esto.
 */
export async function prepararQuienEntra(
  c: { sql: Sql; cfg: { llave: { huella: boolean } }; claves: { persona: string }; registrar?: (evento: string, datos: Record<string, string | number>) => void },
  id: { persona: string; google?: { usuario: string; unida: { sujeto: string } | null } },
  token: string,
): Promise<(cuando: number) => void> {
  if (!c.cfg.llave.huella || !id.google) return nada;
  const fallo = (e: unknown): void => c.registrar?.("error-interno", { donde: "quien-entra", error: e instanceof Error ? e.name : "desconocido" });
  try {
    const suyo = await sujetoDeGoogle(id.google.usuario);
    const quien = await cifrarQuien(id.persona, { sujeto: id.google.unida?.sujeto ?? suyo, nombre: nombreDelToken(token), ...(id.google.unida ? { deGoogle: suyo } : {}) }, c.claves.persona);
    if (!tablaDeQuien(c.sql, c.registrar)) return nada;
    return (cuando) => {
      try {
        // La hora nunca baja: dos entradas a la vez no dejan la más vieja.
        c.sql.exec("INSERT INTO quien_entra (persona, quien, cuando) VALUES (?, ?, ?) ON CONFLICT(persona) DO UPDATE SET quien = excluded.quien, cuando = MAX(quien_entra.cuando, excluded.cuando)", id.persona, quien, cuando);
      } catch (e) {
        fallo(e);
      }
    };
  } catch (e) {
    fallo(e);
    return nada;
  }
}
