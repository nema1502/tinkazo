import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { personaDe } from "../src/llave/personas";
import { TABLAS_DE_LLAVE } from "../src/llave/tablas-llave";
import { archivoDelPortero, buscarEnElAlmacen, esperarAlmacenLibre, leerTablas, personaDeSub, sembrar } from "./almacen.mjs";

const carpetas = [];
afterEach(() => {
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});

/** Un almacén como el que deja wrangler dev: un SQLite del objeto, con las tablas de la llave, en una subcarpeta. */
function almacen() {
  const c = mkdtempSync(join(tmpdir(), "almacen-portero-"));
  carpetas.push(c);
  const d = join(c, "v3", "do", "tinkazo-patrocinio-prueba-local-Patrocinio");
  mkdirSync(d, { recursive: true });
  const bd = new DatabaseSync(join(d, "a1b2.sqlite"));
  for (const [, consulta] of TABLAS_DE_LLAVE) bd.exec(consulta);
  bd.close();
  // Otro SQLite que no es el del portero: no se tiene que confundir.
  new DatabaseSync(join(d, "metadatos.sqlite")).close();
  return c;
}

const SECRETO = "x".repeat(43);

describe("la persona, como la calcula el portero", () => {
  it("es la misma que da personaDe del portero", async () => {
    expect(personaDeSub("sub-prueba-123", SECRETO)).toBe(await personaDe("google:sub-prueba-123", SECRETO));
  });
});

describe("la siembra con el portero apagado", () => {
  it("encuentra el SQLite del portero y siembra una cuenta y una persona bloqueada", () => {
    const c = almacen();
    const bd = new DatabaseSync(archivoDelPortero(c));
    const a = personaDeSub("a", SECRETO);
    const e = personaDeSub("e", SECRETO);
    for (const p of [a, e]) bd.prepare("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, NULL, 1, 1)").run(p);
    bd.close();
    const fila = { credencial: "Y3JlZA", cuenta: "CA54T2CC533MRCLBWGRGSSGEZIRVPUJBB3BJ75TZZBCI2KULOHHJZXJK", persona: a, pub: "BAAA", rp_id: "localhost", estado: "creando", creada: 5, actualizada: 5, columnaQueNoExiste: "se ignora" };
    expect(sembrar(c, { cuentas: [fila], bloquear: [e] })).toBe(2);
    const t = leerTablas(c, ["cuentas_llave", "personas", "no_existe"]);
    expect(t.cuentas_llave).toHaveLength(1);
    expect(t.cuentas_llave[0]).toMatchObject({ cuenta: fila.cuenta, persona: a, estado: "creando", gastada: 0 });
    expect(t.personas.find((p) => p.persona === e).bloqueada).toBe(1);
    expect(t.no_existe).toBeNull();
  });

  it("no siembra para una persona que el portero no guardó, ni una fila sin sus columnas obligatorias, y no deja nada a medias", () => {
    const c = almacen();
    const bd = new DatabaseSync(archivoDelPortero(c));
    const a = personaDeSub("a", SECRETO);
    bd.prepare("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, NULL, 1, 1)").run(a);
    bd.close();
    expect(() => sembrar(c, { cuentas: [], bloquear: [personaDeSub("otra", SECRETO)] })).toThrow(/fórmula/);
    expect(() => sembrar(c, { cuentas: [{ cuenta: "C", persona: a }] })).toThrow(/obligatorias/);
    expect(leerTablas(c, ["cuentas_llave"]).cuentas_llave).toEqual([]);
  });

  it("sin el SQLite del portero, o con dos, no elige", () => {
    const vacia = mkdtempSync(join(tmpdir(), "almacen-vacio-"));
    carpetas.push(vacia);
    expect(() => archivoDelPortero(vacia)).toThrow(/0 objetos/);
  });
});

describe("lo que el almacén no puede guardar se busca en todas sus tablas y columnas", () => {
  const SESION = "tk1.eyJwIjoxfQ.mac-de-la-sesion";
  const TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.firma";
  const prohibidos = ["Ana.Perez@example.org", "sub-prueba-AbC_123", TOKEN, SESION];

  it("con las tablas de la llave limpias no encuentra nada, y dice cuánto recorrió", () => {
    const c = almacen();
    const bd = new DatabaseSync(archivoDelPortero(c));
    bd.prepare("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, ?, 1, 1)").run(`v1:${"a".repeat(64)}`, `c1:${"b".repeat(64)}`);
    bd.close();
    const r = buscarEnElAlmacen(c, prohibidos);
    expect(r.encontrados).toEqual([]);
    expect(r.archivos).toBe(2);
    expect(r.tablas).toBeGreaterThanOrEqual(TABLAS_DE_LLAVE.filter(([, c]) => /CREATE TABLE/.test(c)).length);
    expect(r.celdas).toBeGreaterThan(0);
  });

  it("encuentra un token en una columna que el exporte no muestra, y nombra la tabla y la columna, nunca el valor", () => {
    const c = almacen();
    const bd = new DatabaseSync(archivoDelPortero(c));
    bd.exec("ALTER TABLE personas ADD COLUMN token_crudo TEXT");
    bd.prepare("INSERT INTO personas (persona, huella_correo, creada, ultimo, token_crudo) VALUES (?, ?, 1, 1, ?)").run(`v1:${"a".repeat(64)}`, `c1:${"b".repeat(64)}`, `Bearer ${TOKEN}`);
    bd.close();
    const r = buscarEnElAlmacen(c, prohibidos);
    expect(r.encontrados).toEqual([{ archivo: expect.stringMatching(/a1b2\.sqlite$/), tabla: "personas", columna: "token_crudo", cual: "el buscado número 3" }]);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });

  it("encuentra un correo sin importar mayúsculas, una sesión en un blob y lo guardado en una tabla nueva de otro SQLite", () => {
    const c = almacen();
    const otro = new DatabaseSync(join(c, "v3", "do", "tinkazo-patrocinio-prueba-local-Patrocinio", "metadatos.sqlite"));
    otro.exec("CREATE TABLE _cf_KV (key TEXT, value BLOB)");
    otro.prepare("INSERT INTO _cf_KV VALUES (?, ?)").run("correo", "ana.perez@EXAMPLE.org");
    otro.prepare("INSERT INTO _cf_KV VALUES (?, ?)").run("ultima", Buffer.from(JSON.stringify({ s: SESION })));
    otro.close();
    const r = buscarEnElAlmacen(c, prohibidos);
    expect(r.encontrados.map((x) => [x.tabla, x.columna, x.cual]).sort()).toEqual([
      ["_cf_KV", "value", "el buscado número 1"],
      ["_cf_KV", "value", "el buscado número 4"],
    ]);
  });

  it("lee los enteros de 64 bits que deja una alarma pendiente (las tablas del objeto y de su programador), y sigue buscando al lado", () => {
    // Con una alarma pedida, el objeto y su programador guardan la hora en enteros que no caben en un número de JavaScript: leerlos
    // como número hacía que esas tablas no se pudieran leer (y la búsqueda, bien, fallaba cerrada).
    const c = almacen();
    const d = join(c, "v3", "do", "tinkazo-patrocinio-prueba-local-Patrocinio");
    const bd = new DatabaseSync(archivoDelPortero(c));
    bd.exec("CREATE TABLE _cf_METADATA (key INTEGER PRIMARY KEY, value BLOB)");
    bd.prepare("INSERT INTO _cf_METADATA VALUES (1, ?)").run(1_796_854_249_100_000_000n);
    bd.close();
    const metadatos = new DatabaseSync(join(d, "metadatos.sqlite"));
    metadatos.exec("CREATE TABLE _cf_ALARM (actor_id TEXT PRIMARY KEY, scheduled_time INTEGER, actor_name TEXT) WITHOUT ROWID");
    metadatos.prepare("INSERT INTO _cf_ALARM VALUES (?, ?, ?)").run("85296777b51d", 9_223_372_036_854_775_807n, `con ${SESION} al lado`);
    metadatos.close();
    const r = buscarEnElAlmacen(c, prohibidos);
    expect(r.encontrados).toEqual([{ archivo: expect.stringMatching(/metadatos\.sqlite$/), tabla: "_cf_ALARM", columna: "actor_name", cual: "el buscado número 4" }]);
  });

  it("una tabla que de verdad no se puede leer sigue siendo un hallazgo, con el código del error y nunca su contenido", () => {
    const c = almacen();
    const bd = new DatabaseSync(archivoDelPortero(c));
    // Una columna calculada con una función que solo existe en la conexión que la creó: quien busca no la puede leer.
    bd.function("solo_aca", { deterministic: true }, (x) => x);
    bd.exec("CREATE TABLE con_funcion (x TEXT, y TEXT GENERATED ALWAYS AS (solo_aca(x)) VIRTUAL)");
    bd.prepare("INSERT INTO con_funcion (x) VALUES (?)").run(SESION);
    bd.close();
    const r = buscarEnElAlmacen(c, prohibidos);
    expect(r.encontrados).toEqual([{ archivo: expect.stringMatching(/a1b2\.sqlite$/), tabla: "con_funcion", columna: null, cual: expect.stringMatching(/^la tabla no se pudo leer \(ERR_SQLITE_ERROR/) }]);
    expect(JSON.stringify(r)).not.toContain(SESION);
  });
});

describe("el almacén suelto antes de abrirlo", () => {
  it("con nadie tomándolo, sigue enseguida", async () => {
    expect(await esperarAlmacenLibre(almacen())).toBeLessThan(1_000);
  });

  it("espera mientras un archivo está tomado y sigue apenas se suelta", async () => {
    const c = almacen();
    const otro = new DatabaseSync(archivoDelPortero(c));
    otro.exec("BEGIN EXCLUSIVE");
    setTimeout(() => {
      otro.exec("COMMIT");
      otro.close();
    }, 400);
    const esperado = await esperarAlmacenLibre(c, { cadaMs: 50 });
    expect(esperado).toBeGreaterThanOrEqual(300);
    expect(esperado).toBeLessThan(5_000);
  });

  it("si sigue tomado pasado el tope, lanza sin abrir ni sembrar nada", async () => {
    const c = almacen();
    const otro = new DatabaseSync(archivoDelPortero(c));
    otro.exec("BEGIN EXCLUSIVE");
    try {
      await expect(esperarAlmacenLibre(c, { topeMs: 300, cadaMs: 50 })).rejects.toThrow(/sigue tomado después de 0 s \(1 archivos\)/);
    } finally {
      otro.exec("COMMIT");
      otro.close();
    }
  });

  it("otro error no se confunde con tomado: lanza enseguida", async () => {
    const c = almacen();
    writeFileSync(join(c, "roto.sqlite"), "esto no es una base de datos, y es más largo que un encabezado de SQLite: ".repeat(4));
    await expect(esperarAlmacenLibre(c, { topeMs: 5_000 })).rejects.toThrow(/not a database|file is not a database/i);
  });
});
