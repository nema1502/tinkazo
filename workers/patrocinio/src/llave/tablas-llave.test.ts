import { describe, expect, it } from "vitest";
import { Cupos } from "../cupos";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { SIN_CONCILIAR } from "./personas";
import { ultimaSecuenciaUsada } from "./sellar";
import { ESTADOS_DE_INTENCION_VIVA, TABLAS_DE_LLAVE, TABLAS_OPCIONALES_DE_LLAVE, crearTablasDeLlave, exportarTablasDeLlave, unionesListas } from "./tablas-llave";

/** Las tablas de la llave: nacen sin tumbar el objeto, con las claves del contrato y una sola intención viva por vez. */

const nombres = (sql: ReturnType<typeof sqlDePrueba>, tipo: "table" | "index") =>
  sql
    .exec("SELECT name FROM sqlite_master WHERE type = ? ORDER BY name", tipo)
    .toArray()
    .map((f) => String(f.name));

const TABLAS = ["canjes_correo", "conciliacion", "contactos", "contactos_pendientes", "correo_probado", "cuentas_llave", "desafios", "frenos_ip", "huellas_del_libro", "personas", "regalos_pendientes", "regalos_unicos", "selladoras", "sellos_llave", "uniones"];
const INDICES = [
  "canjes_correo_huella",
  "contactos_persona",
  "contactos_usuario",
  "cuentas_llave_persona",
  "desafios_vence",
  "huellas_del_libro_usuario",
  "personas_huella",
  "regalos_pendientes_proximo",
  "regalos_unicos_camino_creado",
  "regalos_unicos_ref",
  "sellos_llave_hash",
  "sellos_llave_intencion",
  "sellos_llave_intencion_viva",
  "uniones_persona",
];

function cuenta(sql: ReturnType<typeof sqlDePrueba>, credencial: string, pub: string, cuenta: string): void {
  sql.exec(
    "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    credencial,
    cuenta,
    "v1:ana",
    pub,
    "tinkazo.app",
    "creando",
    1,
    1,
  );
}

function sello(sql: ReturnType<typeof sqlDePrueba>, nonce: string, intencion: string, estado: string, cuentaC = "CA"): void {
  sql.exec(
    "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, estado, creado, actualizado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    cuentaC,
    nonce,
    "v1:ana",
    "r".repeat(64),
    intencion,
    100,
    "h".repeat(64),
    50,
    estado,
    1,
    1,
  );
}

describe("crearTablasDeLlave", () => {
  it("crea las tablas y los índices del contrato, y dos veces no cambia nada", () => {
    const sql = sqlDePrueba();
    expect(crearTablasDeLlave(sql)).toEqual({ sinLlaves: false, sinCierre: false, faltan: [], error: null });
    expect(nombres(sql, "table")).toEqual(TABLAS);
    expect(nombres(sql, "index").filter((n) => !n.startsWith("sqlite_"))).toEqual(INDICES);
    expect(crearTablasDeLlave(sql)).toEqual({ sinLlaves: false, sinCierre: false, faltan: [], error: null });
    expect(nombres(sql, "table")).toEqual(TABLAS);
    expect(TABLAS_DE_LLAVE.map(([n]) => n).sort()).toEqual([...TABLAS, ...INDICES].sort());
    // Las opcionales: las de las cuentas de antes, las del correo de los canjes y las de los contactos, todas entre las de la llave.
    expect([...TABLAS_OPCIONALES_DE_LLAVE].sort()).toEqual(["canjes_correo", "canjes_correo_huella", "contactos", "contactos_pendientes", "contactos_persona", "contactos_usuario", "correo_probado", "huellas_del_libro", "huellas_del_libro_usuario", "uniones", "uniones_persona"]);
  });

  it("una consulta que falla no lanza: queda anotada, sinLlaves en verdadero y las demás se crean", () => {
    const sql = sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS personas/);
    const estado = crearTablasDeLlave(sql);
    expect(estado.sinLlaves).toBe(true);
    // Sin una tabla, tampoco corre el cierre de lo ya reservado.
    expect(estado.sinCierre).toBe(true);
    // El índice de personas también falta: su tabla no está.
    expect(estado.faltan).toEqual(["personas", "personas_huella"]);
    expect(estado.error).toMatch(/SQLITE_FULL/);
    expect(nombres(sql, "table")).toEqual(TABLAS.filter((t) => t !== "personas"));
  });

  it("sin las tablas de las cuentas de antes, se apagan solo las uniones: lo demás de la llave sigue", () => {
    const sql = sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS uniones/);
    const estado = crearTablasDeLlave(sql);
    expect(estado.faltan).toEqual(["uniones", "uniones_persona"]);
    expect(estado.sinLlaves).toBe(false);
    expect(estado.sinCierre).toBe(false);
    expect(unionesListas(estado)).toBe(false);
    expect(unionesListas(crearTablasDeLlave(sqlDePrueba()))).toBe(true);
  });

  it("sin el correo de los canjes (opcional) no se apaga nada: ni las rutas, ni la alarma, ni las uniones, y las demás se crean", () => {
    const sql = sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS canjes_correo/);
    const estado = crearTablasDeLlave(sql);
    // El índice también falta: su tabla no está.
    expect(estado.faltan).toEqual(["canjes_correo", "canjes_correo_huella"]);
    expect(estado.sinLlaves).toBe(false);
    expect(estado.sinCierre).toBe(false);
    expect(unionesListas(estado)).toBe(true);
    expect(nombres(sql, "table")).toEqual(TABLAS.filter((t) => t !== "canjes_correo"));
  });

  it("al crear las tablas no se marca como probado a nadie del índice de antes, ni en el primer arranque ni en el segundo", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES ('c1:h', 'pollar-1', NULL, 1)");
    sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES ('c1:h', 'cuenta:GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', NULL, 1)");
    sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES ('sin-correo', 'pollar-2', NULL, 1)");
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('c1:h', 'proveedor-repetido', 'pollar-3', 'gratis:pollar-3', 1)");
    const anotado: Array<[string, Record<string, string | number>]> = [];
    expect(crearTablasDeLlave(sql, { registrar: (e, d) => void anotado.push([e, d]) })).toEqual({ sinLlaves: false, sinCierre: false, faltan: [], error: null });
    expect(sql.exec("SELECT usuario FROM correo_probado").toArray()).toEqual([]);
    expect(crearTablasDeLlave(sql, { registrar: (e, d) => void anotado.push([e, d]) })).toMatchObject({ sinLlaves: false, faltan: [] });
    expect(sql.exec("SELECT usuario FROM correo_probado").toArray()).toEqual([]);
    expect(anotado).toEqual([]);
  });

  it("junto a las tablas de hoy: Cupos sigue igual y su exporte no suma nada", () => {
    const sql = sqlDePrueba();
    const antes = new Cupos(sql).exportar(true);
    crearTablasDeLlave(sql);
    const despues = new Cupos(sql).exportar(true);
    expect(despues).toEqual(antes);
    for (const t of TABLAS) expect(Object.keys(despues), t).not.toContain(t);
  });
});

describe("exportarTablasDeLlave: cada tabla con su try/catch", () => {
  const NOMBRES = ["personas", "cuentas_llave", "regalos_unicos", "sellos_llave", "selladoras", "huellas_del_libro", "uniones", "correo_probado", "canjes_correo", "contactos"];

  it("el correo probado va en la copia, con su usuario y cuándo se marcó", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sql.exec("INSERT INTO correo_probado (usuario, creado) VALUES ('usr_2', 5), ('usr_1', 3)");
    const r = exportarTablasDeLlave(sql, false);
    expect(r.tablas.correo_probado).toEqual([{ usuario: "usr_1", probado: 1, creado: 3 }, { usuario: "usr_2", probado: 1, creado: 5 }]);
    expect(r.incompleto).toEqual([]);
  });

  it("apagada, legibles y vacías no suman nada; prendida, van todas aunque estén vacías; con algo guardado, también", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    expect(exportarTablasDeLlave(sql, false)).toEqual({ tablas: {}, incompleto: [] });
    expect(Object.keys(exportarTablasDeLlave(sql, true).tablas)).toEqual(NOMBRES);
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('c1:x', 'proveedor', 'usr_1', 'gratis:usr_1', 1)");
    const r = exportarTablasDeLlave(sql, false);
    expect(Object.keys(r.tablas)).toEqual(NOMBRES);
    expect(r.tablas.regalos_unicos).toEqual([{ huella: "c1:x", camino: "proveedor", quien: "usr_1", ref: "gratis:usr_1", creado: 1 }]);
    expect(r.incompleto).toEqual([]);
  });

  it("una tabla que no se puede leer no deja afuera a las demás: va en incompleto y queda anotada con su nombre", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('c1:x', 'proveedor', 'usr_1', 'gratis:usr_1', 1)");
    const anotado: Array<[string, Record<string, string | number>]> = [];
    const r = exportarTablasDeLlave(sqlQueFallaEn(/FROM cuentas_llave/, sql), false, (e, d) => void anotado.push([e, d]));
    expect(Object.keys(r.tablas)).toEqual(NOMBRES.filter((n) => n !== "cuentas_llave"));
    expect(r.tablas.regalos_unicos).toHaveLength(1);
    expect(r.incompleto).toEqual(["cuentas_llave"]);
    expect(anotado).toEqual([["error-interno", { donde: "exportar-llave", tabla: "cuentas_llave", error: "Error" }]]);
  });

  it("con la llave apagada y nada suyo guardado, una tabla que no se creó no cambia la forma del exporte ni se anota", () => {
    const sql = sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS (personas|sellos_llave) /);
    expect(crearTablasDeLlave(sql).sinLlaves).toBe(true);
    const anotado: unknown[] = [];
    expect(exportarTablasDeLlave(sql, false, (e, d) => void anotado.push([e, d]))).toEqual({ tablas: {}, incompleto: [] });
    expect(anotado).toEqual([]);
    // Con algo de la llave guardado, sí: salen las que existen y dice cuáles faltan.
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('c1:x', 'proveedor', 'usr_1', 'gratis:usr_1', 1)");
    const r = exportarTablasDeLlave(sql, false, (e, d) => void anotado.push([e, d]));
    expect(Object.keys(r.tablas)).toEqual(["cuentas_llave", "regalos_unicos", "selladoras", "huellas_del_libro", "uniones", "correo_probado", "canjes_correo", "contactos"]);
    expect(r.incompleto).toEqual(["personas", "sellos_llave"]);
    expect(anotado).toHaveLength(2);
    // Y con la llave prendida, aunque esté todo vacío.
    const prendida = sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS sellos_llave /);
    crearTablasDeLlave(prendida);
    expect(exportarTablasDeLlave(prendida, true).incompleto).toEqual(["sellos_llave"]);
  });

  it("con la llave apagada y las demás vacías, una tabla que existe y no se pudo leer va en incompleto y se anota", () => {
    // Las huellas del relleno, guardadas antes de prender la llave, y justo esa lectura falla: las otras están vacías.
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('c1:x', 'proveedor', 'usr_1', 'gratis:usr_1', 1)");
    const anotado: Array<[string, Record<string, string | number>]> = [];
    const r = exportarTablasDeLlave(sqlQueFallaEn(/FROM regalos_unicos/, sql), false, (e, d) => void anotado.push([e, d]));
    expect(r.incompleto).toEqual(["regalos_unicos"]);
    expect(Object.keys(r.tablas)).toEqual(NOMBRES.filter((n) => n !== "regalos_unicos"));
    expect(anotado).toEqual([["error-interno", { donde: "exportar-llave", tabla: "regalos_unicos", error: "Error" }]]);
    // Si tampoco se puede saber si la tabla existe, cuenta como una que existe: nunca se calla.
    const ciega = sqlDePrueba();
    crearTablasDeLlave(ciega);
    const sinSaber = exportarTablasDeLlave(sqlQueFallaEn(/FROM selladoras|PRAGMA table_info/, ciega), false);
    expect(sinSaber.incompleto).toEqual(["selladoras"]);
    expect(Object.keys(sinSaber.tablas)).toEqual(NOMBRES.filter((n) => n !== "selladoras"));
  });
});

describe("desafios: solo los usados, y la purga va por su índice", () => {
  it("borrar los vencidos busca por el índice del vencimiento, sin recorrer la tabla", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    const plan = sql.db
      .prepare("EXPLAIN QUERY PLAN DELETE FROM desafios WHERE vence <= ?")
      .all(1)
      .map((f) => String((f as { detail: unknown }).detail));
    expect(plan.join(" | ")).toMatch(/SEARCH desafios USING (COVERING )?INDEX desafios_vence/);
  });

  it("la cuenta de los sin conciliar recorre solo lo nuevo, por el id de derechos; los frenos del regalo de la llave, por camino y hora", () => {
    const sql = sqlDePrueba();
    new Cupos(sql);
    crearTablasDeLlave(sql);
    const plan = (consulta: string, ...enlaces: unknown[]) =>
      sql.db
        .prepare(`EXPLAIN QUERY PLAN ${consulta}`)
        .all(...(enlaces as never[]))
        .map((f) => String((f as { detail: unknown }).detail))
        .join(" | ");
    const nuevos = plan(
      "SELECT d.id FROM derechos d WHERE d.id > ? AND d.id <= ? AND d.origen = 'gratis' AND substr(d.ref, 1, 7) = 'gratis:' AND NOT EXISTS (SELECT 1 FROM regalos_unicos r WHERE r.ref = d.ref) ORDER BY d.id",
      0,
      10,
    );
    expect(nuevos).toMatch(/SEARCH d USING INTEGER PRIMARY KEY \(rowid>\? AND rowid<\?\)/);
    expect(nuevos).toMatch(/SEARCH r USING (COVERING )?INDEX regalos_unicos_ref/);
    expect(plan("SELECT COUNT(*) AS n FROM regalos_unicos WHERE camino = 'llave' AND creado > ?", 0)).toMatch(/SEARCH regalos_unicos USING (COVERING )?INDEX regalos_unicos_camino_creado/);
    expect(plan("SELECT ref FROM regalos_pendientes WHERE proximo <= ? ORDER BY proximo, id LIMIT 1", 0)).toMatch(/SEARCH regalos_pendientes USING (COVERING )?INDEX regalos_pendientes_proximo/);
  });

  it("los regalos del proveedor sin conciliar, contados de una vez (solo en las pruebas), por índices", () => {
    const sql = sqlDePrueba();
    new Cupos(sql);
    crearTablasDeLlave(sql);
    const plan = sql.db
      .prepare(`EXPLAIN QUERY PLAN SELECT 1 AS n ${SIN_CONCILIAR} LIMIT 1`)
      .all()
      .map((f) => String((f as { detail: unknown }).detail))
      .join(" | ");
    expect(plan).toMatch(/SEARCH d USING INDEX sqlite_autoindex_derechos/);
    expect(plan).toMatch(/SEARCH r USING (COVERING )?INDEX regalos_unicos_ref/);
  });
});

describe("cuentas_llave: la clave es el par credencial y llave", () => {
  it("la misma credencial con otra llave es otra fila; el mismo par, no; y una cuenta no se repite", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    cuenta(sql, "cred", "pub-a", "C1");
    cuenta(sql, "cred", "pub-b", "C2");
    expect(() => cuenta(sql, "cred", "pub-a", "C3")).toThrow(/UNIQUE|PRIMARY/i);
    expect(() => cuenta(sql, "otra", "pub-c", "C1")).toThrow(/UNIQUE/i);
    expect(sql.exec("SELECT COUNT(*) AS n FROM cuentas_llave").toArray()).toEqual([{ n: 2 }]);
  });
});

describe("sellos_llave: una sola intención viva", () => {
  it("con una intención viva, otro nonce con la misma intención y un estado vivo no entra", () => {
    for (const vivo of ESTADOS_DE_INTENCION_VIVA) {
      for (const otroVivo of ESTADOS_DE_INTENCION_VIVA) {
        const sql = sqlDePrueba();
        crearTablasDeLlave(sql);
        sello(sql, "1", "intencion-x", vivo);
        expect(() => sello(sql, "2", "intencion-x", otroVivo), `${vivo} y ${otroVivo}`).toThrow(/UNIQUE/i);
      }
    }
  });

  it("con devuelto o fallo sí entra, y una intención que dejó de estar viva se puede volver a pedir", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sello(sql, "1", "intencion-x", "enviado");
    sello(sql, "2", "intencion-x", "devuelto");
    sello(sql, "3", "intencion-x", "fallo");
    sql.exec("UPDATE sellos_llave SET estado = 'devuelto' WHERE nonce = '1'");
    sello(sql, "4", "intencion-x", "reservado");
    expect(() => sello(sql, "5", "intencion-x", "ok")).toThrow(/UNIQUE/i);
    // Otra intención no choca con nada.
    sello(sql, "6", "intencion-y", "reservado");
    expect(sql.exec("SELECT COUNT(*) AS n FROM sellos_llave").toArray()).toEqual([{ n: 5 }]);
  });

  it("pasar a vivo una fila muerta cuando ya hay otra viva con la misma intención tampoco entra", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sello(sql, "1", "intencion-x", "devuelto");
    sello(sql, "2", "intencion-x", "enviado");
    expect(() => sql.exec("UPDATE sellos_llave SET estado = 'reservado' WHERE nonce = '1'")).toThrow(/UNIQUE/i);
  });

  it("el mismo nonce de la misma cuenta no entra dos veces, aunque sea otra intención", () => {
    const sql = sqlDePrueba();
    crearTablasDeLlave(sql);
    sello(sql, "1", "intencion-x", "fallo");
    expect(() => sello(sql, "1", "intencion-y", "fallo")).toThrow(/UNIQUE|PRIMARY/i);
    sello(sql, "1", "intencion-y", "fallo", "CB");
  });
});

describe("sellos_llave de antes, sin la columna entro (paquete D)", () => {
  it("crearTablasDeLlave se la suma con 0, y sus sellos ok y fallo siguen contando para la secuencia de su selladora", () => {
    const sql = sqlDePrueba();
    // La forma de antes, como la dejó una corrida local con su almacén.
    sql.exec(
      [
        "CREATE TABLE sellos_llave (cuenta TEXT NOT NULL, nonce TEXT NOT NULL, persona TEXT NOT NULL, raiz TEXT NOT NULL, intencion TEXT NOT NULL,",
        "ronda INTEGER NOT NULL, huella_lista TEXT NOT NULL, vence_ledger INTEGER NOT NULL, max_time INTEGER, selladora TEXT, secuencia TEXT,",
        "hash_interno TEXT, hash_externo TEXT, xdr_bump TEXT, estado TEXT NOT NULL, sorteo TEXT, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL,",
        "PRIMARY KEY (cuenta, nonce))",
      ].join(" "),
    );
    const viejo = (nonce: string, estado: string, secuencia: string) =>
      sql.exec(
        "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, selladora, secuencia, estado, creado, actualizado) VALUES ('CA', ?, 'v1:ana', 'r', ?, 1, 'h', 9, 'GSELLADORA', ?, ?, 1, 1)",
        nonce,
        `i${nonce}`,
        secuencia,
        estado,
      );
    viejo("1", "ok", "601");
    viejo("2", "fallo", "602");
    viejo("3", "devuelto", "650");
    expect(crearTablasDeLlave(sql)).toMatchObject({ sinLlaves: false, faltan: [] });
    const columnas = sql.exec("PRAGMA table_info(sellos_llave)").toArray();
    expect(columnas.find((c) => c.name === "entro")).toMatchObject({ notnull: 1, dflt_value: "0" });
    expect(sql.exec("SELECT nonce, entro FROM sellos_llave ORDER BY nonce").toArray()).toEqual([
      { nonce: "1", entro: 0 },
      { nonce: "2", entro: 0 },
      { nonce: "3", entro: 0 },
    ]);
    // El devuelto nunca entró: no cuenta. Los ok y fallo, sí.
    expect(ultimaSecuenciaUsada(sql, "GSELLADORA")).toBe(602n);
    // Y otra vez no cambia nada.
    expect(crearTablasDeLlave(sql)).toMatchObject({ sinLlaves: false, faltan: [] });
  });

  it("si la columna no se puede sumar, la llave queda sin tablas (sinLlaves): ni la ruta ni la alarma tocan una tabla sin entro", () => {
    const sql = sqlQueFallaEn(/ALTER TABLE sellos_llave ADD COLUMN entro/);
    sql.exec(
      [
        "CREATE TABLE sellos_llave (cuenta TEXT NOT NULL, nonce TEXT NOT NULL, persona TEXT NOT NULL, raiz TEXT NOT NULL, intencion TEXT NOT NULL,",
        "ronda INTEGER NOT NULL, huella_lista TEXT NOT NULL, vence_ledger INTEGER NOT NULL, max_time INTEGER, selladora TEXT, secuencia TEXT,",
        "hash_interno TEXT, hash_externo TEXT, xdr_bump TEXT, estado TEXT NOT NULL, sorteo TEXT, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL,",
        "PRIMARY KEY (cuenta, nonce))",
      ].join(" "),
    );
    expect(crearTablasDeLlave(sql)).toMatchObject({ sinLlaves: true, sinCierre: true, faltan: ["sellos_llave.entro"] });
  });
});

describe("sellos_llave de antes, sin la columna contrato (paquete D, vuelta 6)", () => {
  /** La forma de antes de `contrato`, con `entro`, `revisado` y `visto`, como la dejó una corrida con su almacén. */
  const tablaVieja = (sql: ReturnType<typeof sqlDePrueba>) =>
    sql.exec(
      [
        "CREATE TABLE sellos_llave (cuenta TEXT NOT NULL, nonce TEXT NOT NULL, persona TEXT NOT NULL, raiz TEXT NOT NULL, intencion TEXT NOT NULL,",
        "ronda INTEGER NOT NULL, huella_lista TEXT NOT NULL, vence_ledger INTEGER NOT NULL, max_time INTEGER, selladora TEXT, secuencia TEXT,",
        "hash_interno TEXT, hash_externo TEXT, xdr_bump TEXT, estado TEXT NOT NULL, sorteo TEXT, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL,",
        "entro INTEGER NOT NULL DEFAULT 0, revisado INTEGER, visto INTEGER, PRIMARY KEY (cuenta, nonce))",
      ].join(" "),
    );
  const ESTADOS = ["reservado", "enviado", "ajeno-por-ver", "ok", "fallo", "devuelto", "ajeno"];
  const contratos = (sql: ReturnType<typeof sqlDePrueba>) => sql.exec("SELECT estado, contrato FROM sellos_llave ORDER BY nonce").toArray();

  it("crearTablasDeLlave la suma y pone el contrato de la configuración solo en las filas vivas, y lo anota", () => {
    const sql = sqlDePrueba();
    tablaVieja(sql);
    ESTADOS.forEach((estado, i) => sello(sql, String(i), `i${i}`, estado));
    const anotado: Array<[string, Record<string, string | number>]> = [];
    const registrar = (e: string, d: Record<string, string | number>) => void anotado.push([e, d]);
    expect(crearTablasDeLlave(sql, { contrato: "CDELACONFIGURACION", registrar })).toEqual({ sinLlaves: false, sinCierre: false, faltan: [], error: null });
    expect(contratos(sql)).toEqual([
      { estado: "reservado", contrato: "CDELACONFIGURACION" },
      { estado: "enviado", contrato: "CDELACONFIGURACION" },
      { estado: "ajeno-por-ver", contrato: "CDELACONFIGURACION" },
      { estado: "ok", contrato: null },
      { estado: "fallo", contrato: null },
      { estado: "devuelto", contrato: null },
      { estado: "ajeno", contrato: null },
    ]);
    expect(anotado).toEqual([["llave-migracion", { columna: "sellos_llave.contrato", filas: 3 }]]);
    // Otra vez (un reinicio): ninguna fila viva sin contrato, no se toca nada ni se anota de nuevo.
    expect(crearTablasDeLlave(sql, { contrato: "COTRO", registrar })).toMatchObject({ sinLlaves: false, faltan: [] });
    expect(contratos(sql).slice(0, 3).every((f) => f.contrato === "CDELACONFIGURACION")).toBe(true);
    expect(anotado).toHaveLength(1);
  });

  it("sin el contrato de la configuración en el arranque que la suma, la rellena el primer arranque que lo tiene, y después ya no hay nada que rellenar", () => {
    const sql = sqlDePrueba();
    tablaVieja(sql);
    ESTADOS.forEach((estado, i) => sello(sql, String(i), `i${i}`, estado));
    const anotado: Array<[string, Record<string, string | number>]> = [];
    const registrar = (e: string, d: Record<string, string | number>) => void anotado.push([e, d]);
    // Sin contrato: la columna se suma vacía y no se anota nada.
    expect(crearTablasDeLlave(sql, { registrar })).toMatchObject({ sinLlaves: false, faltan: [] });
    expect(contratos(sql).every((f) => f.contrato === null)).toBe(true);
    expect(anotado).toEqual([]);
    // El arranque siguiente trae el contrato: las vivas lo toman, una nota.
    expect(crearTablasDeLlave(sql, { contrato: "CDELACONFIGURACION", registrar })).toMatchObject({ sinLlaves: false, faltan: [] });
    expect(contratos(sql).map((f) => f.contrato)).toEqual(["CDELACONFIGURACION", "CDELACONFIGURACION", "CDELACONFIGURACION", null, null, null, null]);
    expect(anotado).toEqual([["llave-migracion", { columna: "sellos_llave.contrato", filas: 3 }]]);
    // Y otro más: ya no queda ninguna viva sin contrato.
    crearTablasDeLlave(sql, { contrato: "COTRO", registrar });
    expect(anotado).toHaveLength(1);
  });

  it("si la columna contrato no se puede sumar, se apagan las rutas (sinLlaves) pero no el cierre de lo ya reservado (sinCierre)", () => {
    const sql = sqlQueFallaEn(/ALTER TABLE sellos_llave ADD COLUMN contrato/);
    tablaVieja(sql);
    sello(sql, "1", "i1", "enviado");
    expect(crearTablasDeLlave(sql, { contrato: "CDELACONFIGURACION" })).toMatchObject({ sinLlaves: true, sinCierre: false, faltan: ["sellos_llave.contrato"] });
  });
});

describe("frenos_ip de antes, sin la columna regalos", () => {
  const tablaVieja = (sql: ReturnType<typeof sqlDePrueba>) => {
    sql.exec("CREATE TABLE frenos_ip (grupo TEXT NOT NULL, dia TEXT NOT NULL, creaciones INTEGER NOT NULL DEFAULT 0, entradas INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (grupo, dia))");
    sql.exec("INSERT INTO frenos_ip (grupo, dia, creaciones, entradas) VALUES ('g', '2026-12-16', 2, 0)");
  };

  it("crearTablasDeLlave se la suma con 0 sin perder lo contado, y el código de antes sigue escribiendo igual", () => {
    const sql = sqlDePrueba();
    tablaVieja(sql);
    expect(crearTablasDeLlave(sql)).toEqual({ sinLlaves: false, sinCierre: false, faltan: [], error: null });
    // Lo que escribe la versión de antes: no nombra la columna nueva.
    sql.exec("INSERT INTO frenos_ip (grupo, dia, creaciones, entradas) VALUES ('g', '2026-12-16', 1, 0) ON CONFLICT(grupo, dia) DO UPDATE SET creaciones = creaciones + 1");
    expect(sql.exec("SELECT * FROM frenos_ip").toArray()).toEqual([{ grupo: "g", dia: "2026-12-16", creaciones: 3, entradas: 0, regalos: 0 }]);
  });

  it("si no se puede sumar, se apagan las rutas pero no el cierre de lo ya reservado", () => {
    const sql = sqlQueFallaEn(/ALTER TABLE frenos_ip ADD COLUMN regalos/);
    tablaVieja(sql);
    expect(crearTablasDeLlave(sql)).toMatchObject({ sinLlaves: true, sinCierre: false, faltan: ["frenos_ip.regalos"] });
  });
});
