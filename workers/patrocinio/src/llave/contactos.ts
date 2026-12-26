/**
 * El nombre y el correo de quien organiza (issue 861), para ayudarle con sus sorteos y, si dijo que sí, contarle novedades. En su propia
 * tabla, aparte de `personas`, y solo en la red principal.
 *
 * - Se guarda al entrar con Google o con un código, y solo si el sitio dijo qué renglón mostró (`src/contrato-contacto.ts`): el
 *   nombre, el correo, el idioma, si fue un celular o una compu, y la primera y la última vez. Nada más: ni la foto, ni el identificador de
 *   Google, ni la dirección de internet. Quien entra con el código del proveedor de cuentas no tiene persona acá: su fila lleva su `usuario`
 *   (`contacto-del-proveedor.ts`), y la persona cuando entra con el Google de Tinkazo y el mismo correo.
 * - El nombre y el correo van cifrados (AES-GCM), con una llave que sale por HKDF de `CORREO_SECRETO_V1`, que el Worker ya tiene y que no se
 *   rota: con otra, lo guardado no se puede leer. La base sola no los dice. Cada fila se encuentra por la huella del correo, la misma de
 *   `personas`.
 * - Las novedades piden su sí: cuándo lo dijo y qué frase leyó. Sin eso, el correo sirve solo para lo suyo. Al apagarlas queda la hora: un sí
 *   de antes que llega tarde, de este aparato o de otro, no las vuelve a prender (`juntarNovedades`).
 * - Borrar saca el nombre, el correo y lo demás, y deja la hora con los códigos que reconocen a la persona (la huella, `persona` y `usuario`).
 *   Desde ahí, entrar otra vez no alcanza para guardarlo, tampoco con otro correo en la misma cuenta: vuelve a guardarse solo si marca la
 *   casilla de novedades, que es aceptar a propósito.
 *
 * Nada de acá se anota, ni va al estado ni a un error. Al exporte semanal va como está en la base, cifrado. Lo ve solo quien opera:
 *
 *   GET  /v1/admin/contactos?desde=&cuantos=   200 {contactos: [...], siguiente, personas, esperan}   los más nuevos primero, de a 200 como mucho
 *   POST /v1/admin/contactos/borrar {correo}   200 {ok, habia}
 */
import { type CambioDeNovedades, type Novedades, type RenglonLeido, esVersion } from "../../../../src/contrato-contacto";
import { limpiarTexto } from "../correo-bienvenida";
import type { Sql } from "../cupos";
import type { Respuesta } from "../servicio";
import type { ContextoLlave } from "./index-llave";
import { delMismoCorreo } from "./mismo-correo";
import { huellaDeCorreo } from "./personas";
import { esGmail } from "./uniones";

export const TABLAS_DE_CONTACTOS: ReadonlyArray<readonly [nombre: string, consulta: string]> = [
  ["contactos", "CREATE TABLE IF NOT EXISTS contactos (id INTEGER PRIMARY KEY, huella TEXT NOT NULL UNIQUE, persona TEXT, usuario TEXT, nombre TEXT, correo TEXT, idioma TEXT, aparato TEXT, creado INTEGER, ultimo INTEGER, renglon TEXT, novedades INTEGER, frase TEXT, apagado INTEGER, borrado INTEGER)"],
  ["contactos_persona", "CREATE INDEX IF NOT EXISTS contactos_persona ON contactos (persona)"],
  ["contactos_usuario", "CREATE INDEX IF NOT EXISTS contactos_usuario ON contactos (usuario)"],
  // Quien entró con el código y espera que se lea su correo (`contactos-pendientes.ts`): sin su correo, y de paso.
  ["contactos_pendientes", "CREATE TABLE IF NOT EXISTS contactos_pendientes (usuario TEXT PRIMARY KEY, renglon TEXT NOT NULL, idioma TEXT NOT NULL, aparato TEXT NOT NULL, novedades INTEGER, frase TEXT, apagado INTEGER, leido INTEGER NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, proximo INTEGER NOT NULL DEFAULT 0)"],
];

/** Si las tablas están: sin ellas no se guarda a nadie y lo demás de la llave sigue. */
export const contactosListos = (t: { faltan: readonly string[] }): boolean => !TABLAS_DE_CONTACTOS.some(([n]) => t.faltan.includes(n));

const MAX_NOMBRE = 120;
/** Hasta cuánto después de su primera entrada alguien es nuevo para el aviso: quien ya usaba Tinkazo y se guarda recién ahora no lo es. */
export const RECIEN_LLEGA_MS = 10 * 60_000;
/** Lo más que se muestra por pedido. */
export const CONTACTOS_POR_PEDIDO = 200;

type Registrar = (evento: string, datos?: Record<string, string | number>) => void;

// ---------- el cifrado ----------

const texto = new TextEncoder();
const VERSION = "k1";
/** Lo que se cifra. Va en los datos asociados: un nombre no se puede hacer pasar por un correo. */
type Campo = "nombre" | "correo";
const etiqueta = (campo: Campo): Uint8Array<ArrayBuffer> => texto.encode(`tinkazo/contactos/${campo}/${VERSION}`);
const aB64 = (b: Uint8Array): string => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));
const deB64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** La llave de los contactos: sale del secreto de las huellas con su propia etiqueta, así no sirve para otra cosa ni otra sirve para esto. */
export async function llaveDeContactos(secreto: string): Promise<CryptoKey> {
  if (secreto.length < 32) throw new Error("contactos-secreto");
  const base = await crypto.subtle.importKey("raw", texto.encode(secreto), "HKDF", false, ["deriveKey"]);
  const de = { name: "HKDF", hash: "SHA-256", salt: texto.encode("tinkazo/contactos"), info: texto.encode(`tinkazo/contactos/${VERSION}`) };
  return crypto.subtle.deriveKey(de, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function cifrar(llave: CryptoKey, campo: Campo, valor: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: etiqueta(campo) }, llave, texto.encode(valor));
  return `${VERSION}.${aB64(iv)}.${aB64(new Uint8Array(c))}`;
}

/** Lo que dice, o null si no se puede leer. Nunca lanza: una fila rota no deja a quien opera sin las demás. */
export async function descifrar(llave: CryptoKey, campo: Campo, guardado: unknown): Promise<string | null> {
  const [version, iv, c, ...mas] = typeof guardado === "string" ? guardado.split(".") : [];
  if (version !== VERSION || !iv || !c || mas.length > 0) return null;
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(iv), additionalData: etiqueta(campo) }, llave, deB64(c)));
  } catch {
    return null;
  }
}

/** El nombre que trae un token de Google que ya se verificó (`identidad-google.ts`, que mira la firma y no lo devuelve), o null. */
export function nombreDelToken(token: string): string | null {
  try {
    const carga: unknown = JSON.parse(new TextDecoder().decode(deB64((token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/"))));
    return limpiarTexto((carga as { name?: unknown } | null)?.name, MAX_NOMBRE) || null;
  } catch {
    return null;
  }
}

// ---------- guardar al entrar ----------

/** Quien entró por primera vez a Tinkazo, para el aviso al equipo (`aviso-de-alta.ts`). */
export interface AltaNueva {
  nombre: string | null;
  correo: string;
  aparato: "celular" | "compu";
  /** Cuántas hay en la lista, con ella. */
  van: number;
}

export interface DependenciasDeContactos {
  sql: Sql;
  /** `CORREO_SECRETO_V1`: el de la huella y el del cifrado. */
  secreto: string;
  registrar?: Registrar | undefined;
}

export interface QuienEntro {
  /** null si entró con el código del proveedor de cuentas: ahí la reconoce `usuario`. */
  persona: string | null;
  usuario?: string;
  correo: string;
  nombre: string | null;
  leido: RenglonLeido;
  /**
   * Si esperaba su correo (`contactos-pendientes.ts`): lo que dijo de las novedades, y `tomar`, que la saca de la espera en el mismo tramo que
   * escribe y dice si lo leído sigue siendo eso.
   */
  esperaba?: LoDeLasNovedades & { tomar: () => boolean };
}

/** Lo que se sabe de su sí: cuándo lo dijo y con qué frase, y cuándo las apagó por última vez. */
export interface LoDeLasNovedades {
  novedades: number | null;
  frase: string | null;
  apagado: number | null;
}
/** Lo que dice una fila, de `contactos` o de quienes esperan. Sin fila, nada. */
export const novedadesDeLaFila = (f: Record<string, unknown> | undefined): LoDeLasNovedades => ({
  novedades: typeof f?.novedades === "number" ? f.novedades : null,
  frase: typeof f?.frase === "string" ? f.frase : null,
  apagado: typeof f?.apagado === "number" ? f.apagado : null,
});
/** Lo que dice quien leyó el renglón a esa hora: sin marcar no apaga nada. */
export const novedadesDeLoLeido = (l: RenglonLeido, leyo: number): LoDeLasNovedades => ({ novedades: l.novedades ? leyo : null, frase: l.novedades ? l.version : null, apagado: null });
/** Lo que queda de lo que ya se sabía y lo que llega: un sí de antes no se pisa, y uno anterior a la última vez que las apagó no vale. */
export function juntarNovedades(ya: LoDeLasNovedades, llega: LoDeLasNovedades): LoDeLasNovedades {
  const apagado = ya.apagado === null || llega.apagado === null ? (ya.apagado ?? llega.apagado) : Math.max(ya.apagado, llega.apagado);
  const vale = [ya, llega].find((x) => x.novedades !== null && (apagado === null || x.novedades > apagado));
  return { novedades: vale?.novedades ?? null, frase: vale?.frase ?? null, apagado };
}

const uno = (sql: Sql, consulta: string, ...enlaces: unknown[]): Record<string, unknown> | undefined => sql.exec(consulta, ...enlaces).toArray()[0];

/** Dónde queda algo de quien usa Tinkazo, con su hora: por su persona o por su cuenta del proveedor. */
const LO_QUE_DEJO = [
  "SELECT MIN(creada) AS desde FROM personas WHERE persona = ?",
  ...["creada|altas", "creado|derechos", "creado|canjes", "creada|ordenes", "creada|compras_qr", "creado|correo_probado", "creado|huellas_del_libro", "creado|uniones"].map((x) => {
    const [hora, tabla] = x.split("|");
    return `SELECT MIN(${hora}) AS desde FROM ${tabla} WHERE usuario = ?`;
  }),
  "SELECT MIN(creado) AS desde FROM regalos_unicos WHERE quien = ?",
];

/**
 * Si es su primera entrada: ni ella ni otra cuenta con su correo o unida a la suya (`mismo-correo.ts`) dejó nada antes. Quien usaba Tinkazo con
 * el proveedor y entra hoy por primera vez con Google no es alguien nuevo. Una tabla que falta no cuenta.
 */
function recienLlega(sql: Sql, q: Pick<QuienEntro, "persona" | "usuario">, huella: string, ahora: number): boolean {
  const yo = q.persona ?? q.usuario ?? "";
  const desde = (consulta: string, quien: string): unknown => {
    try {
      return uno(sql, consulta, quien)?.desde;
    } catch {
      return null;
    }
  };
  return ![yo, ...delMismoCorreo(sql, yo, [huella])].some((quien) =>
    LO_QUE_DEJO.some((consulta) => {
      const d = desde(consulta, quien);
      return typeof d === "number" && d <= ahora - RECIEN_LLEGA_MS;
    }),
  );
}

/** La persona a la que está unida esa cuenta del proveedor (`uniones.ts`), o null si el portero no sabe de ninguna. */
function personaUnida(sql: Sql, usuario: string): string | null {
  try {
    const p = uno(sql, "SELECT persona FROM uniones WHERE usuario = ?", usuario)?.persona;
    return typeof p === "string" ? p : null;
  } catch {
    return null;
  }
}

/**
 * Si la fila de un correo es de otra persona que quien entra hoy con él. Con otro código de la misma puerta, sí. Si entró por la otra (Google o
 * el código), no se sabe: Gmail no le da a nadie un correo que ya fue de otro, y ahí es la misma. Un correo de una empresa sí cambia de manos,
 * y sin una unión que las ate se toma por otra: se pierde un sí, que vuelve a dar cuando quiera, y nunca se le escribe a quien no lo dio.
 */
function esDeOtra(sql: Sql, fila: Record<string, unknown>, q: Pick<QuienEntro, "persona" | "usuario" | "correo">): boolean {
  const { persona, usuario = null } = q;
  const suPersona = typeof fila.persona === "string" ? fila.persona : null, suUsuario = typeof fila.usuario === "string" ? fila.usuario : null;
  if ((suPersona !== null && persona !== null && suPersona !== persona) || (suUsuario !== null && usuario !== null && suUsuario !== usuario)) return true;
  if ((suPersona !== null && suPersona === persona) || (suUsuario !== null && suUsuario === usuario)) return false;
  const u = suUsuario ?? usuario, p = suPersona ?? persona;
  return !esGmail(q.correo) && !(u !== null && p !== null && personaUnida(sql, u) === p);
}

/**
 * Guarda a quien acaba de entrar y devuelve su alta si es nueva en Tinkazo, o null. Primero lo que espera (la huella y el cifrado) y después,
 * en un solo tramo, mirar y escribir. Una persona tiene una sola fila: si cambió de correo, es la misma con el nuevo. Y un correo que pasó a
 * otra persona empieza de cero (`esDeOtra`): ni el nombre ni el sí a las novedades de quien lo tenía antes son suyos. `ahora` es cuándo leyó
 * el renglón: de quien esperaba su correo, antes de hoy.
 */
export async function guardarContacto(d: DependenciasDeContactos, q: QuienEntro, ahora: number): Promise<AltaNueva | null> {
  const correo = q.correo.trim();
  const huella = correo.length > 254 ? null : await huellaDeCorreo(correo, d.secreto);
  if (huella === null) return null;
  const llave = await llaveDeContactos(d.secreto);
  const [cCorreo, cNombre] = await Promise.all([cifrar(llave, "correo", correo), q.nombre === null ? null : cifrar(llave, "nombre", q.nombre)]);
  const { version, idioma, aparato } = q.leido;
  const dijo: LoDeLasNovedades = q.esperaba ?? novedadesDeLoLeido(q.leido, ahora);
  const { persona } = q, usuario = q.usuario ?? null;
  const nueva = d.sql.transaccion((): boolean => {
    if (q.esperaba && !q.esperaba.tomar()) return false;
    const pidio = uno(d.sql, "SELECT MAX(borrado) AS borrado FROM contactos WHERE borrado IS NOT NULL AND (huella = ? OR persona = ? OR usuario = ?)", huella, persona, usuario)?.borrado;
    if (typeof pidio === "number") {
      // Pidió que se borre: sin volver a aceptar a propósito, y después de pedirlo, no se guarda.
      if (dijo.novedades === null || dijo.novedades < pidio) {
        // Al borrar pudo no saberse de quién era ese correo: ahora sí, y tampoco se guarda con otro correo en esa cuenta.
        d.sql.exec("UPDATE contactos SET persona = COALESCE(persona, ?), usuario = COALESCE(usuario, ?) WHERE borrado IS NOT NULL AND huella = ?", persona, usuario, huella);
        return false;
      }
      d.sql.exec("DELETE FROM contactos WHERE borrado IS NOT NULL AND (huella = ? OR persona = ? OR usuario = ?)", huella, persona, usuario);
    }
    let suya = uno(d.sql, "SELECT * FROM contactos WHERE huella = ?", huella);
    if (suya && esDeOtra(d.sql, suya, q)) {
      d.sql.exec("DELETE FROM contactos WHERE id = ?", suya.id);
      suya = undefined;
    }
    suya ??= uno(d.sql, "SELECT * FROM contactos WHERE persona = ? OR usuario = ? ORDER BY id DESC LIMIT 1", persona, usuario);
    if (!suya) {
      d.sql.exec(
        "INSERT INTO contactos (huella, persona, usuario, nombre, correo, idioma, aparato, creado, ultimo, renglon, novedades, frase, apagado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        huella, persona, usuario, cNombre, cCorreo, idioma, aparato, ahora, ahora, version, dijo.novedades, dijo.frase, dijo.apagado,
      );
      return recienLlega(d.sql, q, huella, ahora);
    }
    // La misma persona en otra fila: queda una. Si ahí las había apagado, cuenta.
    const { id } = suya, enOtra = uno(d.sql, "SELECT MAX(apagado) AS apagado FROM contactos WHERE (persona = ? OR usuario = ?) AND id <> ?", persona, usuario, id);
    const queda = juntarNovedades(juntarNovedades(novedadesDeLaFila(suya), dijo), novedadesDeLaFila(enOtra));
    d.sql.exec("DELETE FROM contactos WHERE (persona = ? OR usuario = ?) AND id <> ?", persona, usuario, id);
    // Un código no trae nombre: queda el que ya estaba.
    d.sql.exec(
      "UPDATE contactos SET huella = ?, persona = COALESCE(?, persona), usuario = COALESCE(?, usuario), nombre = COALESCE(?, nombre), correo = ?, idioma = ?, aparato = ?, ultimo = MAX(ultimo, ?), renglon = ?, novedades = ?, frase = ?, apagado = ? WHERE id = ?",
      huella, persona, usuario, cNombre, cCorreo, idioma, aparato, ahora, version, queda.novedades, queda.frase, queda.apagado, id,
    );
    return false;
  });
  return nueva ? { nombre: q.nombre, correo, aparato, van: Number(uno(d.sql, "SELECT COUNT(*) AS n FROM contactos WHERE borrado IS NULL")?.n ?? 0) } : null;
}

/**
 * Quien vuelve a entrar con el código del proveedor: cambia lo de siempre (la última vez, el idioma, el aparato y su sí a las novedades) sin
 * leer otra vez su correo. true si no queda nada por hacer: ya estaba, o pidió que se borre y después no aceptó de nuevo. `leyo` es cuándo leyó
 * el renglón, que puede ser de antes de hoy.
 */
export function retocarContacto(sql: Sql, usuario: string, l: RenglonLeido, leyo: number): boolean {
  const f = uno(sql, "SELECT id, novedades, frase, apagado, borrado FROM contactos WHERE usuario = ? ORDER BY borrado IS NULL, id DESC LIMIT 1", usuario);
  if (!f) return false;
  if (f.borrado !== null) return !(l.novedades && leyo >= Number(f.borrado));
  const queda = juntarNovedades(novedadesDeLaFila(f), novedadesDeLoLeido(l, leyo));
  sql.exec(
    "UPDATE contactos SET idioma = ?, aparato = ?, ultimo = MAX(ultimo, ?), renglon = ?, novedades = ?, frase = ?, apagado = ? WHERE id = ?",
    l.idioma, l.aparato, leyo, l.version, queda.novedades, queda.frase, queda.apagado, f.id,
  );
  return true;
}

/** Si este portero guarda a quien entra: solo en la red principal, y con su tabla. */
export const guardaContactos = (c: Pick<ContextoLlave, "cfg" | "tablas">): boolean => c.cfg.red === "mainnet" && contactosListos(c.tablas);

/**
 * Lo que hacen las dos puertas (Google y el código) cuando alguien ya entró. Sin el renglón leído no guarda nada. Nunca lanza: si algo falla,
 * la persona entra igual y se guarda la próxima vez.
 */
export async function anotarContacto(c: ContextoLlave, q: Omit<QuienEntro, "leido">, leido: RenglonLeido | undefined): Promise<void> {
  if (!leido || !guardaContactos(c)) return;
  try {
    const alta = await guardarContacto({ sql: c.sql, secreto: c.claves.correo }, { ...q, leido }, c.reloj());
    if (alta) c.alEntrarAlguienNuevo?.(alta);
  } catch (e) {
    c.registrar?.("error-interno", { donde: "contactos", error: e instanceof Error ? e.name : "desconocido" });
  }
}

// ---------- las novedades, desde Tu cuenta ----------

/**
 * Si está guardada y si pidió novedades. Con `cambio`, primero lo cambia. Síncrono. `quien` es su persona o, en la columna `usuario`, su cuenta
 * del proveedor: ahí cuenta también lo guardado de la persona a la que está unida, y quien espera su correo (`contactos-pendientes.ts`), que ya
 * puede cambiar de idea.
 */
export function novedadesDe(sql: Sql, quien: string, ahora: number, cambio?: CambioDeNovedades, columna: "persona" | "usuario" = "persona"): Novedades {
  const usuario = columna === "usuario" ? quien : null, persona = usuario === null ? quien : personaUnida(sql, usuario);
  if (cambio?.novedades) sql.exec("UPDATE contactos SET novedades = ?, frase = ?, apagado = NULL WHERE (persona = ? OR usuario = ?) AND borrado IS NULL AND novedades IS NULL", ahora, cambio.frase, persona, usuario);
  else if (cambio) sql.exec("UPDATE contactos SET novedades = NULL, frase = NULL, apagado = ? WHERE (persona = ? OR usuario = ?) AND borrado IS NULL", ahora, persona, usuario);
  if (cambio && columna === "usuario") {
    if (cambio.novedades) sql.exec("UPDATE contactos_pendientes SET novedades = ?, frase = ?, apagado = NULL WHERE usuario = ? AND novedades IS NULL", ahora, cambio.frase, quien);
    else sql.exec("UPDATE contactos_pendientes SET novedades = NULL, frase = NULL, apagado = ? WHERE usuario = ?", ahora, quien);
  }
  const f = uno(sql, "SELECT novedades FROM contactos WHERE (persona = ? OR usuario = ?) AND borrado IS NULL ORDER BY novedades IS NULL, id DESC LIMIT 1", persona, usuario) ?? (columna === "usuario" ? uno(sql, "SELECT novedades FROM contactos_pendientes WHERE usuario = ?", quien) : undefined);
  return { guardado: f !== undefined, novedades: f !== undefined && f.novedades !== null };
}

/**
 * Al separar a mano con qué se entra a una cuenta (`formas-a-mano.ts`), lo guardado de esas cuentas y de ese correo puede ser de dos personas: el
 * nombre de una con el sí de la otra. Se saca, sin la marca de haberlo pedido: cada una empieza de cero la próxima vez que entra. Síncrono.
 */
export function olvidarAlSeparar(sql: Sql, personas: readonly string[], huella: string): void {
  try {
    sql.exec("DELETE FROM contactos WHERE huella = ? AND borrado IS NULL", huella);
    for (const p of personas) sql.exec("DELETE FROM contactos WHERE persona = ? AND borrado IS NULL", p);
  } catch {
    /* Sin su tabla no hay nada guardado, y separar sigue. */
  }
}

// ---------- para quien opera ----------

const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });
const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const fecha = (ms: unknown): string | null => (typeof ms === "number" ? new Date(ms).toISOString() : null);
/** Un número de la consulta: null si no vino, falso si no se entiende. */
const numero = (x: unknown): number | null | false => (x === null || x === undefined || x === "" ? null : typeof x === "string" && /^\d{1,15}$/.test(x) ? Number(x) : false);

/** `desde` es el `siguiente` de la lista anterior: sin él, desde la persona más nueva. */
export async function listarContactos(d: DependenciasDeContactos, datos: unknown): Promise<Respuesta> {
  const o = objeto(datos), desde = numero(o.desde), cuantos = numero(o.cuantos);
  if (desde === false || cuantos === false || cuantos === 0 || (cuantos ?? 0) > CONTACTOS_POR_PEDIDO) return r(400, { motivo: "cuerpo" });
  const limite = cuantos ?? CONTACTOS_POR_PEDIDO;
  const filas = d.sql
    .exec(
      "SELECT c.*, (SELECT creada FROM personas p WHERE p.persona = c.persona) AS entro, EXISTS (SELECT 1 FROM cuentas_llave l WHERE l.persona = c.persona AND l.estado = 'activa') AS prepara FROM contactos c WHERE c.borrado IS NULL AND c.id < ? ORDER BY c.id DESC LIMIT ?",
      desde ?? Number.MAX_SAFE_INTEGER, limite + 1,
    )
    .toArray();
  const personas = Number(uno(d.sql, "SELECT COUNT(*) AS n FROM personas")?.n ?? 0);
  const llave = await llaveDeContactos(d.secreto);
  const van = filas.slice(0, limite);
  const contactos = await Promise.all(
    van.map(async (f) => {
      const [nombre, correo] = await Promise.all([descifrar(llave, "nombre", f.nombre), descifrar(llave, "correo", f.correo)]);
      return {
        nombre,
        correo,
        // Lo que no se pudo leer se dice: nunca pasa por alguien sin correo.
        ...(correo === null ? { ilegible: true } : {}),
        idioma: f.idioma,
        aparato: f.aparato,
        entro: fecha(f.entro ?? f.creado),
        guardado: fecha(f.creado),
        ultimo: fecha(f.ultimo),
        preparaSuAparato: Number(f.prepara) === 1,
        novedades: f.novedades === null ? null : { desde: fecha(f.novedades), frase: esVersion(f.frase) ? f.frase : null },
      };
    }),
  );
  d.registrar?.("admin-contactos", { cuantos: contactos.length });
  const esperan = Number(uno(d.sql, "SELECT COUNT(*) AS n FROM contactos_pendientes")?.n ?? 0);
  return r(200, { contactos, siguiente: filas.length > limite ? Number(van.at(-1)?.id) : null, personas, esperan });
}

/**
 * Borra lo guardado de un correo y anota la hora con su huella, haya habido algo o no, y con los códigos de quien era: nunca se vuelve a
 * guardar sin que acepte otra vez, tampoco si esa cuenta cambia de correo. De quien todavía espera que se lea su correo no se sabe acá cuál es
 * su cuenta: cuando se lee, `guardarContacto` ve la marca, no la guarda y le suma su código. Un segundo pedido corre la hora: un sí dado entre
 * los dos, que quizá todavía está en camino, tampoco vale.
 */
export async function borrarContacto(d: DependenciasDeContactos, datos: unknown, ahora: number): Promise<Respuesta> {
  const o = objeto(datos);
  const huella = Object.keys(o).length === 1 && typeof o.correo === "string" && o.correo.length <= 254 ? await huellaDeCorreo(o.correo, d.secreto) : null;
  if (huella === null) return r(400, { motivo: "cuerpo" });
  const habia = d.sql.transaccion(() => {
    const f = uno(d.sql, "SELECT borrado, persona, usuario FROM contactos WHERE huella = ?", huella);
    if (f && f.borrado !== null) {
      d.sql.exec("UPDATE contactos SET borrado = ? WHERE huella = ?", ahora, huella);
      return false;
    }
    d.sql.exec("DELETE FROM contactos WHERE huella = ?", huella);
    d.sql.exec("INSERT INTO contactos (huella, persona, usuario, borrado) VALUES (?, ?, ?, ?)", huella, f?.persona ?? null, f?.usuario ?? null, ahora);
    return f !== undefined;
  });
  d.registrar?.("admin-contactos-borrar", { habia: habia ? 1 : 0 });
  return r(200, { ok: true, habia });
}
