/**
 * El almacén del portero local en disco, entre un arranque y otro de la corrida (`correr.mjs`): el SQLite del objeto que dejó
 * `wrangler dev` en la carpeta de la corrida. Se abre SOLO con el portero apagado.
 *
 * Sirve para tres cosas de la prueba:
 *  - Mirar que lo escrito antes de apagar quedó en disco (`leerTablas`).
 *  - Buscar en todas las tablas y columnas de todos los SQLite de la carpeta lo que el portero no puede guardar: correos,
 *    identificadores de Google, tokens y sesiones (`buscarEnElAlmacen`). Es la prueba de lo que guarda el almacén; la del
 *    exporte (que no lo muestre) es otra, en `probar-llave.mjs`.
 *  - Sembrar lo que todavía ninguna ruta escribe (`sembrar`): una fila de `cuentas_llave` como la dejaría la creación
 *    (paquete C), para probar marcar perdida y el estado con una cuenta, y una persona bloqueada. Inserta solo en las
 *    columnas que la tabla tiene, así que sigue andando si la tabla suma columnas.
 *
 * La persona se calcula como el portero (`v1:` y el HMAC-SHA256 con `PERSONA_SECRETO_V1` de `google:` y el sub), y antes de
 * escribir se exige que ya esté en `personas`: si la fórmula se separara de la del portero, la siembra falla en lugar de
 * escribir filas que nadie lee.
 */
import { createHmac } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** La persona de un sub de Google, como la arma el portero (`personaDe` en `src/llave/personas.ts`). */
export function personaDeSub(sub, secretoPersona) {
  return `v1:${createHmac("sha256", secretoPersona).update(`google:${sub}`).digest("hex")}`;
}

/** Cuánto espera una lectura si el archivo todavía está tomado (el portero recién apagado). */
const ESPERA_SI_ESTA_TOMADO_MS = 5_000;

/** Los archivos SQLite que dejó el portero en la carpeta del almacén. */
function sqlitesDe(carpeta) {
  const salida = [];
  const recorrer = (d) => {
    for (const f of readdirSync(d)) {
      const ruta = join(d, f);
      if (statSync(ruta).isDirectory()) recorrer(ruta);
      else if (f.endsWith(".sqlite")) salida.push(ruta);
    }
  };
  if (existsSync(carpeta)) recorrer(carpeta);
  return salida;
}

/**
 * Los errores de SQLite que dicen que un archivo todavía está tomado: BUSY, LOCKED y cualquier IOERR. En Windows, un proceso
 * que ya terminó suelta su memoria compartida (el `-shm`) un momento después, y mientras tanto abrir el archivo da un error
 * de disco (SQLITE_IOERR_TRUNCATE).
 */
const TOMADO = new Set([5, 6, 10]);
const esTomado = (e) => TOMADO.has(Number(e?.errcode) & 0xff);

/**
 * Espera que el almacén quede suelto después de apagar el portero: que cada SQLite de la carpeta se abra y se lea. Reintenta
 * mientras alguno esté tomado, hasta `topeMs`, y lanza si sigue tomado (nombra cuántos, nunca su contenido). Otro error lanza
 * enseguida. Devuelve cuánto esperó.
 */
export async function esperarAlmacenLibre(carpeta, { topeMs = 15_000, cadaMs = 200 } = {}) {
  const inicio = Date.now();
  for (;;) {
    let tomados = 0;
    for (const ruta of sqlitesDe(carpeta)) {
      try {
        const bd = new DatabaseSync(ruta, { readOnly: true });
        try {
          bd.prepare("SELECT count(*) AS n FROM sqlite_master").get();
        } finally {
          bd.close();
        }
      } catch (e) {
        if (!esTomado(e)) throw e;
        tomados++;
      }
    }
    if (tomados === 0) return Date.now() - inicio;
    if (Date.now() - inicio > topeMs) throw new Error(`el almacén sigue tomado después de ${Math.round(topeMs / 1000)} s (${tomados} archivos): no se abre ni se siembra`);
    await new Promise((listo) => setTimeout(listo, cadaMs));
  }
}

/** El SQLite del objeto del portero: el que tiene la tabla `personas`. Lanza si no hay uno solo. */
export function archivoDelPortero(carpeta) {
  const con = sqlitesDe(carpeta).filter((ruta) => {
    const bd = new DatabaseSync(ruta, { readOnly: true, timeout: ESPERA_SI_ESTA_TOMADO_MS });
    try {
      return bd.prepare("SELECT 1 AS n FROM sqlite_master WHERE type = 'table' AND name = 'personas'").all().length > 0;
    } finally {
      bd.close();
    }
  });
  if (con.length !== 1) throw new Error(`en el almacén hay ${con.length} objetos con la tabla personas (se esperaba uno)`);
  return con[0];
}

/** Las tablas y sus filas, de las que se pidan. */
export function leerTablas(carpeta, tablas) {
  const bd = new DatabaseSync(archivoDelPortero(carpeta), { readOnly: true, timeout: ESPERA_SI_ESTA_TOMADO_MS });
  try {
    const hay = new Set(bd.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
    return Object.fromEntries(tablas.map((t) => [t, hay.has(t) ? bd.prepare(`SELECT * FROM "${t.replace(/"/g, "")}"`).all() : null]));
  } finally {
    bd.close();
  }
}

/**
 * Siembra, con el portero apagado: `cuentas` son filas de `cuentas_llave` (con `persona` ya calculada) y `bloquear` personas
 * que pasan a bloqueadas. Cada persona tiene que existir. Devuelve cuántas filas escribió.
 */
export function sembrar(carpeta, { cuentas = [], bloquear = [] }) {
  const bd = new DatabaseSync(archivoDelPortero(carpeta), { timeout: ESPERA_SI_ESTA_TOMADO_MS });
  try {
    const existe = (p) => bd.prepare("SELECT 1 AS n FROM personas WHERE persona = ?").all(p).length > 0;
    for (const p of [...cuentas.map((c) => c.persona), ...bloquear]) if (!existe(p)) throw new Error("una persona a sembrar no está en personas: la fórmula de la persona no es la del portero");
    const columnas = bd.prepare("PRAGMA table_info(cuentas_llave)").all();
    const nombres = new Set(columnas.map((c) => c.name));
    let escritas = 0;
    bd.exec("BEGIN");
    for (const fila of cuentas) {
      const faltan = columnas.filter((c) => c.notnull && c.dflt_value === null && !(c.name in fila)).map((c) => c.name);
      if (faltan.length) throw new Error(`a la fila sembrada le faltan columnas obligatorias: ${faltan.join(", ")}`);
      const claves = Object.keys(fila).filter((k) => nombres.has(k));
      bd.prepare(`INSERT INTO cuentas_llave (${claves.join(", ")}) VALUES (${claves.map(() => "?").join(", ")})`).run(...claves.map((k) => fila[k]));
      escritas++;
    }
    for (const p of bloquear) escritas += Number(bd.prepare("UPDATE personas SET bloqueada = 1 WHERE persona = ?").run(p).changes);
    bd.exec("COMMIT");
    return escritas;
  } catch (e) {
    try {
      bd.exec("ROLLBACK");
    } catch {
      /* no había transacción abierta */
    }
    throw e;
  } finally {
    bd.close();
  }
}

/**
 * Siembra para la prueba de la renta (paquete G), con el portero apagado: `personas` (nuevas, cada una con su `v1:`), `cuentas`
 * (filas de `cuentas_llave`, como en `sembrar`) y `derechos` (sorteos del camino de la llave de una persona: `{persona, sorteos,
 * vence}`). Todo en una transacción. Devuelve cuántas filas escribió.
 */
export function sembrarParaLaRenta(carpeta, { personas = [], cuentas = [], derechos = [], ahora = Date.now() }) {
  const bd = new DatabaseSync(archivoDelPortero(carpeta), { timeout: ESPERA_SI_ESTA_TOMADO_MS });
  try {
    for (const p of [...personas, ...derechos.map((d) => d.persona)]) if (!/^v1:[0-9a-f]{64}$/.test(p)) throw new Error("una persona a sembrar no tiene la forma v1: más 64 hex");
    const columnas = bd.prepare("PRAGMA table_info(cuentas_llave)").all();
    const nombres = new Set(columnas.map((c) => c.name));
    let escritas = 0;
    bd.exec("BEGIN");
    for (const p of personas) escritas += Number(bd.prepare("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 0)").run(p, ahora, ahora).changes);
    for (const fila of cuentas) {
      const faltan = columnas.filter((c) => c.notnull && c.dflt_value === null && !(c.name in fila)).map((c) => c.name);
      if (faltan.length) throw new Error(`a la fila sembrada le faltan columnas obligatorias: ${faltan.join(", ")}`);
      const claves = Object.keys(fila).filter((k) => nombres.has(k));
      bd.prepare(`INSERT INTO cuentas_llave (${claves.join(", ")}) VALUES (${claves.map(() => "?").join(", ")})`).run(...claves.map((k) => fila[k]));
      escritas++;
    }
    for (const d of derechos) {
      bd.prepare("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES (?, NULL, 'gratis', ?, ?, 0, ?, ?, 'portero')").run(d.persona, `llave-gratis:${d.persona}`, d.sorteos, ahora, d.vence);
      escritas++;
    }
    bd.exec("COMMIT");
    return escritas;
  } catch (e) {
    try {
      bd.exec("ROLLBACK");
    } catch {
      /* no había transacción abierta */
    }
    throw e;
  } finally {
    bd.close();
  }
}

/** Un valor de una celda como texto, en minúsculas, para buscar adentro: el texto tal cual, y un blob como bytes. */
function textoDeCelda(v) {
  if (typeof v === "string") return v.toLowerCase();
  if (v instanceof Uint8Array) return Buffer.from(v).toString("latin1").toLowerCase();
  return null;
}

/**
 * Busca `prohibidos` (sin importar mayúsculas) en todas las celdas de todas las tablas de todos los SQLite de la carpeta del
 * almacén, con el portero apagado. Devuelve `{ archivos, tablas, celdas, encontrados }`: lo recorrido, y por cada hallazgo el
 * archivo, la tabla, la columna y cuál de la lista apareció (su número, nunca el valor). Una tabla que no se puede leer es un
 * hallazgo: lo que no se miró no cuenta como limpio.
 */
export function buscarEnElAlmacen(carpeta, prohibidos) {
  const buscados = [...new Set(prohibidos.filter((p) => typeof p === "string" && p.length > 0).map((p) => p.toLowerCase()))];
  const r = { archivos: 0, tablas: 0, celdas: 0, encontrados: [] };
  for (const ruta of sqlitesDe(carpeta)) {
    r.archivos++;
    const archivo = ruta.slice(carpeta.length).split("\\").join("/");
    const bd = new DatabaseSync(ruta, { readOnly: true, timeout: ESPERA_SI_ESTA_TOMADO_MS });
    try {
      for (const { name: tabla } of bd.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
        r.tablas++;
        let filas;
        try {
          const consulta = bd.prepare(`SELECT * FROM "${String(tabla).replace(/"/g, '""')}"`);
          // Los enteros, como enteros grandes: con una alarma pendiente, el objeto y su programador guardan su hora en enteros de
          // 64 bits que como número de JavaScript no se pueden leer, y la tabla entera quedaba sin mirar.
          consulta.setReadBigInts(true);
          filas = consulta.all();
        } catch (e) {
          // El código del error y nada de su mensaje, que puede traer un valor de la celda.
          r.encontrados.push({ archivo, tabla, columna: null, cual: `la tabla no se pudo leer (${String(e?.code ?? e?.name ?? "error")}${e?.errcode !== undefined ? ` ${e.errcode}` : ""})` });
          continue;
        }
        for (const fila of filas) {
          for (const [columna, v] of Object.entries(fila)) {
            r.celdas++;
            const t = textoDeCelda(v);
            if (t === null) continue;
            buscados.forEach((b, i) => {
              if (t.includes(b)) r.encontrados.push({ archivo, tabla, columna, cual: `el buscado número ${i + 1}` });
            });
          }
        }
      }
    } finally {
      bd.close();
    }
  }
  return r;
}
