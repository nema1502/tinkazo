import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { lineaDePersona } from "../../workers/sala/src/linea-persona";
import { crearTablaDePerfiles } from "../../workers/sala/src/perfiles";
import {
  PAGINA_DE_PERFILES,
  TOPE_DE_PERFILES,
  buscarDuenos,
  correoTapado,
  crearTablaDePremiosDePersonas,
  premiosDeLaPersona,
  puestoDelCorreo,
} from "../../workers/sala/src/premios-de-personas";
import type { Ejecutar } from "../../workers/sala/src/registro";

/**
 * Buscar de quién es cada premio entre miles de perfiles inventados (issue 848): solo los que se tocaron desde que nació la sala, por un
 * índice y con un tope. La base es la de verdad, en memoria.
 */
const SAL = "5a".repeat(32);
const AHORA = Date.UTC(2026, 11, 24, 15, 0, 0);
const DIA = 86_400_000;

let db: DatabaseSync;
let leidas = 0;
const sql: Ejecutar = ((consulta: string, ...parametros: (string | number | null)[]) => {
  const filas = db.prepare(consulta).all(...parametros);
  if (consulta === PAGINA_DE_PERFILES) leidas += filas.length;
  return filas;
}) as Ejecutar;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  leidas = 0;
  crearTablaDePerfiles(sql);
  crearTablaDePremiosDePersonas(sql);
});

/** Perfiles inventados de `desde` a `hasta`, tocados uno por milisegundo a partir de `ms`. */
function perfiles(desde: number, hasta: number, ms: number): void {
  db.exec("BEGIN");
  const uno = db.prepare("INSERT INTO perfiles (id, correo, nombre, foto, primera_ms, ultima_ms, veces) VALUES (?, ?, '', '', ?, ?, 1)");
  for (let n = desde; n < hasta; n++) uno.run(`google:${n}`, `persona${n}@example.org`, ms, ms + n);
  db.exec("COMMIT");
}
const linea = (n: number): Promise<string> => lineaDePersona(SAL, `google:${n}`);
const buscar = (ganadoras: string[], cambios: { tope?: number } = {}) => buscarDuenos(sql, { sala: "sala0001", sal: SAL, ganadoras, desdeMs: AHORA, hastaMs: AHORA + 7 * DIA, ...cambios });

describe("buscar de quién es cada premio", () => {
  it("con miles de perfiles viejos mira solo los de esa sala, y anota solo a quienes ganaron", async () => {
    perfiles(0, 20_000, AHORA - 30 * DIA);
    perfiles(20_000, 20_300, AHORA);
    const r = await buscar([await linea(20_250), await linea(20_003)]);
    expect(r).toEqual({ puestos: [0, 1], mirados: 300 });
    expect(leidas).toBe(300);
    expect(sql("SELECT sala, puesto, perfil, hasta_ms FROM premios_de_personas ORDER BY puesto")).toEqual([
      { sala: "sala0001", puesto: 0, perfil: "google:20250", hasta_ms: AHORA + 7 * DIA },
      { sala: "sala0001", puesto: 1, perfil: "google:20003", hasta_ms: AHORA + 7 * DIA },
    ]);
  });

  it("corta apenas encontró a todas, sin leer el resto", async () => {
    perfiles(0, 5_000, AHORA);
    expect(await buscar([await linea(10)])).toEqual({ puestos: [0], mirados: 500 });
  });

  it("tiene un tope: quien queda después no se anota, y sigue con la llave de su celular", async () => {
    perfiles(0, 3_000, AHORA);
    expect(await buscar([await linea(2_900), await linea(5)], { tope: 1_200 })).toEqual({ puestos: [1], mirados: 1_200 });
    expect(leidas).toBe(1_200);
  });

  it("el peor caso, el tope entero sin encontrar a nadie, termina", async () => {
    perfiles(0, TOPE_DE_PERFILES + 1_000, AHORA);
    expect(await buscar([await linea(999_999)])).toEqual({ puestos: [], mirados: TOPE_DE_PERFILES });
  });

  it("la página sale entera del índice, sin leer correos ni nombres", () => {
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${PAGINA_DE_PERFILES}`).all(AHORA, "", 500) as { detail: string }[];
    expect(plan.map((p) => p.detail)).toEqual([expect.stringContaining("USING COVERING INDEX perfiles_por_ultima")]);
  });

  it("los perfiles que ya estaban guardados se conservan al sumar el índice y la tabla", async () => {
    db = new DatabaseSync(":memory:");
    // La tabla como la dejaba el código anterior.
    sql(
      "CREATE TABLE perfiles (id TEXT PRIMARY KEY, correo TEXT NOT NULL, nombre TEXT NOT NULL, foto TEXT NOT NULL, " +
        "primera_ms INTEGER NOT NULL, ultima_ms INTEGER NOT NULL, veces INTEGER NOT NULL)",
    );
    perfiles(0, 3, AHORA);
    crearTablaDePerfiles(sql);
    crearTablaDePremiosDePersonas(sql);
    crearTablaDePremiosDePersonas(sql);
    expect(await buscar([await linea(2)])).toEqual({ puestos: [0], mirados: 3 });
  });
});

describe("de quién es", () => {
  beforeEach(async () => {
    perfiles(0, 3, AHORA);
    await buscar([await linea(0), await linea(1)]);
  });

  it("compara el correo sin mayúsculas ni espacios, y a nadie más le dice nada", () => {
    expect(puestoDelCorreo(sql, "sala0001", " Persona1@Example.org ")).toBe(1);
    expect(puestoDelCorreo(sql, "sala0001", "persona2@example.org")).toBeNull();
    expect(puestoDelCorreo(sql, "sala0002", "persona1@example.org")).toBeNull();
    expect(premiosDeLaPersona(sql, { correo: "persona2@example.org" }, AHORA)).toEqual([]);
    expect(premiosDeLaPersona(sql, { perfil: "google:0" }, AHORA)).toEqual([{ sala: "sala0001", puesto: 0 }]);
  });

  it("pasado su plazo no queda nada anotado", () => {
    expect(premiosDeLaPersona(sql, { perfil: "google:0" }, AHORA + 7 * DIA)).toEqual([]);
    expect(sql("SELECT * FROM premios_de_personas")).toEqual([]);
  });

  it("el correo tapado muestra la primera letra y lo que va después de la arroba", () => {
    expect(correoTapado("nora.perez@example.org")).toBe("n...@example.org");
    expect(correoTapado("raro")).toBe("");
  });
});
