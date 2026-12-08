/**
 * Los sorteos cuyo `draw` reservó el servicio (`sorteos_conocidos`): se anotan aunque el `draw` no se pueda atar a un sello, y con
 * ellos el servicio reconoce en el acto un pedido repetido con la sorteadora tomada. Si falta una tabla, una lectura falla o una
 * escritura falló, no se puede saber (null) y el servicio no corta nada antes de leer. Nada de esto lanza.
 */
import { describe, expect, it } from "vitest";
import { DIA_MS } from "./config";
import { Cupos, PURGA_USO_MS } from "./cupos";
import { sqlDePrueba, sqlQueFallaEn } from "./sqlite-prueba";

const CONTRATO = "CONTRATO-DE-PRUEBA";
const T0 = 1_800_000_000_000;

/** Ata el sorteo `sorteo` a un sello, como lo deja `atarSorteo`, directo en la tabla. */
const atado = (sql: ReturnType<typeof sqlDePrueba>, sorteo: string) =>
  sql.exec("INSERT INTO sorteos_de_sellos (sello, contrato, sorteo, draw, ms) VALUES (?, ?, ?, ?, ?)", `sello-${sorteo}`, CONTRATO, sorteo, `draw-${sorteo}`, T0);

describe("los sorteos conocidos, con la base sana", () => {
  it("el anotado es conocido, uno que no está no, y el atado a un sello también cuenta", () => {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    expect(cupos.faltaSorteosConocidos()).toBe(false);
    expect(cupos.errorDeSorteosConocidos()).toBeNull();
    expect(cupos.sorteoConocido(CONTRATO, "7")).toBe(false);
    expect(cupos.anotarSorteoConocido(CONTRATO, "7", T0)).toBe(true);
    // Anotarlo otra vez no cambia nada.
    expect(cupos.anotarSorteoConocido(CONTRATO, "7", T0 + 1)).toBe(true);
    expect(cupos.sorteoConocido(CONTRATO, "7")).toBe(true);
    expect(cupos.sorteoConocido(CONTRATO, "8")).toBe(false);
    expect(cupos.sorteoConocido("OTRO-CONTRATO", "7")).toBe(false);
    atado(sql, "9");
    expect(cupos.sorteoConocido(CONTRATO, "9")).toBe(true);
    expect(cupos.exportar(true).sorteos_conocidos).toEqual([{ contrato: CONTRATO, sorteo: "7", ms: T0 }]);
    // Fuera de mainnet con altas el exporte es el de siempre.
    expect(cupos.exportar().sorteos_conocidos).toBeUndefined();
  });

  it("un objeto nuevo sobre la misma base lo sigue conociendo", () => {
    const sql = sqlDePrueba();
    new Cupos(sql).anotarSorteoConocido(CONTRATO, "7", T0);
    expect(new Cupos(sqlDePrueba(sql.db)).sorteoConocido(CONTRATO, "7")).toBe(true);
  });

  it("la purga se lleva lo de más de 35 días, como uso y reserva, y deja lo reciente", () => {
    const cupos = new Cupos(sqlDePrueba());
    cupos.anotarSorteoConocido(CONTRATO, "1", T0);
    cupos.anotarSorteoConocido(CONTRATO, "2", T0 + 30 * DIA_MS);
    cupos.purgar(T0 + PURGA_USO_MS - 1);
    expect(cupos.sorteoConocido(CONTRATO, "1")).toBe(true);
    cupos.purgar(T0 + PURGA_USO_MS + 1);
    expect(cupos.exportar(true).sorteos_conocidos).toEqual([{ contrato: CONTRATO, sorteo: "2", ms: T0 + 30 * DIA_MS }]);
    expect(cupos.sorteoConocido(CONTRATO, "1")).toBe(false);
    expect(cupos.sorteoConocido(CONTRATO, "2")).toBe(true);
  });
});

describe("los sorteos conocidos, cuando no se puede saber", () => {
  it("sin la tabla: el constructor no lanza, la falla queda anotada, anotar da false y lo que no se encuentra es null", () => {
    const falla = /CREATE TABLE IF NOT EXISTS sorteos_conocidos/;
    expect(() => new Cupos(sqlQueFallaEn(falla))).not.toThrow();
    const sql = sqlQueFallaEn(falla);
    const cupos = new Cupos(sql);
    expect(cupos.faltaSorteosConocidos()).toBe(true);
    expect(cupos.errorDeSorteosConocidos()).toBe("SQLITE_FULL: database or disk is full");
    expect(cupos.anotarSorteoConocido(CONTRATO, "7", T0)).toBe(false);
    expect(cupos.sorteoConocido(CONTRATO, "7")).toBeNull();
    // El atado a un sello se sigue encontrando.
    atado(sql, "9");
    expect(cupos.sorteoConocido(CONTRATO, "9")).toBe(true);
    // El exporte trae la tabla vacía y la purga no lanza.
    expect(cupos.exportar(true).sorteos_conocidos).toEqual([]);
    expect(() => cupos.purgar(T0)).not.toThrow();
  });

  it("sin la tabla de los sellos atados, lo que no está anotado tampoco se puede saber", () => {
    const cupos = new Cupos(sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS sorteos_de_sellos/));
    expect(cupos.anotarSorteoConocido(CONTRATO, "7", T0)).toBe(true);
    expect(cupos.sorteoConocido(CONTRATO, "7")).toBe(true);
    expect(cupos.sorteoConocido(CONTRATO, "8")).toBeNull();
  });

  it("una escritura que falla: false, y desde ahí lo que no se encuentra es null hasta que el objeto se reinicie", () => {
    const sql = sqlQueFallaEn(/INSERT OR IGNORE INTO sorteos_conocidos/);
    const cupos = new Cupos(sql);
    expect(cupos.sorteoConocido(CONTRATO, "8")).toBe(false);
    expect(cupos.anotarSorteoConocido(CONTRATO, "7", T0)).toBe(false);
    expect(cupos.sorteoConocido(CONTRATO, "7")).toBeNull();
    expect(cupos.sorteoConocido(CONTRATO, "8")).toBeNull();
    // Lo que sí está se sigue encontrando.
    atado(sql, "9");
    expect(cupos.sorteoConocido(CONTRATO, "9")).toBe(true);
    // Un objeto nuevo sobre la misma base ya no tiene la marca, que vivía en la memoria.
    expect(new Cupos(sqlDePrueba(sql.db)).sorteoConocido(CONTRATO, "8")).toBe(false);
  });

  it("una lectura que falla da null", () => {
    const cupos = new Cupos(sqlQueFallaEn(/SELECT 1 AS n FROM sorteos_conocidos/));
    expect(cupos.anotarSorteoConocido(CONTRATO, "7", T0)).toBe(true);
    expect(cupos.sorteoConocido(CONTRATO, "7")).toBeNull();
  });

  it("con la base rota, anotar y mirar no lanzan: anotar da false y mirar, null", () => {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    sql.exec = () => {
      throw new Error("SQLITE_CORRUPT: database disk image is malformed");
    };
    expect(() => cupos.anotarSorteoConocido(CONTRATO, "7", T0)).not.toThrow();
    expect(cupos.anotarSorteoConocido(CONTRATO, "7", T0)).toBe(false);
    expect(() => cupos.sorteoConocido(CONTRATO, "7")).not.toThrow();
    expect(cupos.sorteoConocido(CONTRATO, "7")).toBeNull();
  });
});
