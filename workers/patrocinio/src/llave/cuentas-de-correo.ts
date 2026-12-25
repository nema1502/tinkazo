/**
 * Las cuentas que nacieron con un código por correo (issue 854): lo que hace falta saber de su buzón para que un correo con muchas
 * direcciones no se lleve los sorteos gratis de los demás, y qué cuentas de antes ya se le preguntaron al proveedor.
 *
 * Con Google, cada persona es una cuenta de Google. Con un código, alcanza con una dirección, y un mismo buzón puede tener muchas:
 * `ana+1@…` y `ana+2@…`, o cualquiera de un dominio propio. Para entrar siguen siendo cuentas distintas (en algunos servicios lo son
 * de verdad). Para un cupón cuentan como una (`delMismoBuzon`), y para el regalo también: uno por buzón sin la etiqueta, unos pocos por dominio propio y día, y las nacidas con un código usan
 * solo una parte de los frenos de todos. Las demás cuentas siguen igual.
 *
 * Se guardan resúmenes con clave, nunca el correo ni el dominio. Lo que lee y escribe la base es síncrono. Sin sus tablas (el correo propio nunca se prendió),
 * cada consulta contesta que no hay nada.
 */
import type { Sql } from "../cupos";
import { hmacHex, huellaDeCorreo } from "./personas";

const DIA_MS = 86_400_000;
const HORA_MS = 3_600_000;

const TABLAS = [
  "CREATE TABLE IF NOT EXISTS cuentas_de_correo (persona TEXT PRIMARY KEY, buzon TEXT NOT NULL, dominio TEXT, creado INTEGER NOT NULL, regalo INTEGER)",
  "CREATE INDEX IF NOT EXISTS cuentas_de_correo_regalo ON cuentas_de_correo (regalo)",
  "CREATE INDEX IF NOT EXISTS cuentas_de_correo_buzon ON cuentas_de_correo (buzon)",
  "CREATE TABLE IF NOT EXISTS cuentas_miradas (usuario TEXT PRIMARY KEY, creado INTEGER NOT NULL)",
];
export const crearTablasDeCuentasDeCorreo = (sql: Sql): void => TABLAS.forEach((t) => void sql.exec(t));
const hayTabla = (sql: Sql): boolean => sql.exec("PRAGMA table_info(cuentas_de_correo)").toArray().length > 0;
const cuantas = (sql: Sql, consulta: string, ...enlaces: unknown[]): number => Number(sql.exec(consulta, ...enlaces).toArray()[0]?.n ?? 0);

// ---------- el buzón y el dominio ----------

/** La dirección (ya emprolijada) sin lo que va después de un `+`: el buzón al que llega. */
export function sinEtiqueta(direccion: string): string {
  const arroba = direccion.lastIndexOf("@");
  const local = direccion.slice(0, arroba);
  return `${local.split("+")[0] || local}${direccion.slice(arroba)}`;
}

const PROTON: ReadonlySet<string> = new Set(["proton.me", "protonmail.com", "pm.me"]);

/**
 * El buzón para contar cuántos correos le llegan a alguien. En Proton, los puntos y los guiones no cambian a quién le llega, y sus tres
 * dominios son el mismo. Solo para los topes: de quién es una cuenta lo sigue diciendo la dirección, y su regalo `sinEtiqueta`.
 */
export function buzonDeLosTopes(direccion: string): string {
  const buzon = sinEtiqueta(direccion);
  const arroba = buzon.lastIndexOf("@");
  if (!PROTON.has(buzon.slice(arroba + 1))) return buzon;
  return `${buzon.slice(0, arroba).replace(/[._-]/g, "")}@proton.me`;
}

/**
 * Los servicios de correo donde cada persona tiene su propia dirección, también los de proveedores de internet: ahí el dominio no dice nada
 * de quién es. No van los que dan muchas direcciones a una misma persona sin una etiqueta.
 */
const DE_TODOS: ReadonlySet<string> = new Set([
  ...["hotmail", "outlook", "live", "yahoo"].flatMap((n) => ["com", "es", "com.ar", "com.bo", "com.br", "com.co", "com.ec", "com.mx", "com.pe", "com.py", "com.uy", "com.ve", "cl", "ca", "co.uk", "fr", "it", "de"].map((fin) => `${n}.${fin}`)),
  ...["msn.com", "ymail.com", "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com", "pm.me", "aol.com", "gmx.com", "gmx.net", "gmx.de", "gmx.es", "gmx.at", "gmx.ch", "web.de", "t-online.de", "mail.com", "tuta.com", "tutanota.com", "yandex.com", "yandex.ru", "mail.ru", "rocketmail.com", "zoho.com"],
  ...["uol.com.br", "bol.com.br", "terra.com.br", "ig.com.br", "fibertel.com.ar", "arnet.com.ar", "speedy.com.ar", "libero.it", "orange.fr", "free.fr", "laposte.net"],
  ...["entelnet.bo", "cotas.com.bo", "cotas.net", "cotel.bo", "comteco.com.bo", "supernet.com.bo"],
]);

/** El dominio de quien tiene un dominio propio, sin sus partes de adelante (`a.empresa.com.bo` es `empresa.com.bo`), o null si es de un servicio de correo. */
export function dominioPropio(direccion: string): string | null {
  const dominio = direccion.slice(direccion.lastIndexOf("@") + 1);
  if (DE_TODOS.has(dominio)) return null;
  const partes = dominio.split(".");
  return partes.slice(partes.length > 2 && (partes.at(-2) as string).length <= 3 ? -3 : -2).join(".");
}

/** Los resúmenes de una cuenta: el del buzón, con la misma forma que la huella de un correo, y el del dominio propio. */
export interface BuzonDeLaCuenta {
  buzon: string;
  dominio: string | null;
}

/** Anota de qué buzón es una cuenta que nace con un código. */
export function anotarCuentaDeCorreo(sql: Sql, persona: string, b: BuzonDeLaCuenta, ahora: number): void {
  sql.exec("INSERT OR IGNORE INTO cuentas_de_correo (persona, buzon, dominio, creado, regalo) VALUES (?, ?, ?, ?, NULL)", persona, b.buzon, b.dominio, ahora);
}

/** Los resúmenes del buzón y del dominio de una dirección ya emprolijada. */
export async function buzonDeUnaDireccion(direccion: string, secreto: string): Promise<BuzonDeLaCuenta> {
  const propio = dominioPropio(direccion);
  return { buzon: (await huellaDeCorreo(sinEtiqueta(direccion), secreto)) as string, dominio: propio === null ? null : await hmacHex(secreto, `dominio:${propio}`) };
}

/** Ese buzón ya es de otra persona (`formas-a-mano.ts`): a la cuenta que lo pierde le queda un resumen propio, que no es el de ninguno. */
export const cambiarBuzon = (sql: Sql, persona: string, por: string): void => void sql.exec("UPDATE cuentas_de_correo SET buzon = ? WHERE persona = ?", por, persona);

/** El buzón de una cuenta que nació con un código, o null si es de otra clase. */
export function buzonDeLaCuenta(sql: Sql, persona: string): BuzonDeLaCuenta | null {
  if (!hayTabla(sql)) return null;
  const f = sql.exec("SELECT buzon, dominio FROM cuentas_de_correo WHERE persona = ?", persona).toArray()[0];
  return f ? { buzon: String(f.buzon), dominio: f.dominio === null || f.dominio === undefined ? null : String(f.dominio) } : null;
}

/**
 * Las otras personas del mismo buzón que esta, si alguna nació con un código: las nacidas con un código en ese buzón, con cualquier
 * etiqueta, y desde una de ellas también la de Google con ese correo. Dos cuentas de Google con el mismo correo siguen siendo dos.
 */
export function delMismoBuzon(sql: Sql, persona: string): string[] {
  if (!hayTabla(sql)) return [];
  const suyo = buzonDeLaCuenta(sql, persona)?.buzon ?? null;
  const buzon = suyo ?? sql.exec("SELECT huella_correo FROM personas WHERE persona = ?", persona).toArray()[0]?.huella_correo ?? null;
  if (buzon === null) return [];
  const otras = sql.exec("SELECT persona FROM cuentas_de_correo WHERE buzon = ?", buzon).toArray();
  if (suyo !== null) otras.push(...sql.exec("SELECT persona FROM personas WHERE huella_correo = ?", buzon).toArray());
  return [...new Set(otras.map((f) => String(f.persona)))].filter((p) => p !== persona);
}

// ---------- el regalo ----------

/** Cuántos primeros regalos por día se dan a las cuentas de un mismo dominio propio. */
export const REGALOS_POR_DOMINIO_DIA = 5;
/** De los frenos de todos, qué parte pueden usar las cuentas nacidas con un código: un tercio del día, la mitad de la hora y del mes. */
export const parteDelCorreo = (frenos: { dia: number; hora: number }): { dia: number; hora: number } => ({ dia: Math.max(1, Math.floor(frenos.dia / 3)), hora: Math.max(1, Math.floor(frenos.hora / 2)) });
export const parteDelMesDelCorreo = (tope: number): number => Math.ceil(tope / 2);

/** Qué freno propio del primer regalo está lleno para una cuenta nacida con un código, o null. */
export function frenoDelCorreo(sql: Sql, b: BuzonDeLaCuenta, frenos: { dia: number; hora: number }, ahora: number): "dia" | "hora" | null {
  const parte = parteDelCorreo(frenos);
  const desde = (ms: number) => cuantas(sql, "SELECT COUNT(*) AS n FROM cuentas_de_correo WHERE regalo > ?", ahora - ms);
  if (desde(DIA_MS) >= parte.dia) return "dia";
  if (b.dominio !== null && cuantas(sql, "SELECT COUNT(*) AS n FROM cuentas_de_correo WHERE regalo > ? AND dominio = ?", ahora - DIA_MS, b.dominio) >= REGALOS_POR_DOMINIO_DIA) return "dia";
  return desde(HORA_MS) >= parte.hora ? "hora" : null;
}

/** Cuántas de estas cuentas ya renovaron sus gratis en un mes, por el rango de `ref` de ese mes. */
export const renovaronConCorreo = (sql: Sql, [desde, hasta]: readonly [string, string]): number =>
  cuantas(sql, "SELECT COUNT(*) AS n FROM derechos WHERE ref >= ? AND ref < ? AND usuario IN (SELECT persona FROM cuentas_de_correo)", desde, hasta);

export const anotarRegaloDelCorreo = (sql: Sql, persona: string, ahora: number): void => void sql.exec("UPDATE cuentas_de_correo SET regalo = ? WHERE persona = ?", ahora, persona);

// ---------- las cuentas de antes ----------

/** Si ya se le preguntó al proveedor por esta cuenta y no se unía sola: no se vuelve a preguntar en cada entrada. */
export const yaMirada = (sql: Sql, usuario: string): boolean => cuantas(sql, "SELECT COUNT(*) AS n FROM cuentas_miradas WHERE usuario = ?", usuario) > 0;
export const recordarMirada = (sql: Sql, usuario: string, ahora: number): void => void sql.exec("INSERT OR IGNORE INTO cuentas_miradas (usuario, creado) VALUES (?, ?)", usuario, ahora);

/** Las cuentas nacidas con un código, para el exporte semanal, solo si hay alguna. */
export function exportarCuentasDeCorreo(sql: Sql): Record<string, Array<Record<string, unknown>>> {
  if (!hayTabla(sql) || cuantas(sql, "SELECT COUNT(*) AS n FROM cuentas_de_correo") === 0) return {};
  return { cuentas_de_correo: sql.exec("SELECT * FROM cuentas_de_correo ORDER BY creado, persona").toArray() };
}
