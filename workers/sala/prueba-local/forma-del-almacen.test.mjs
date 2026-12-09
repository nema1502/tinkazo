import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { comprobacionesDeLaFormaVieja } from "./forma-del-almacen.mjs";

const anterior = {
  columnas: ["evento", "dia", "sala", "huella", "reserva", "en_ms"],
  tablas: ["eventos_campana", "salas_por_dia"],
  salas: [{ fase: "sellada", sorteo: "7001" }],
};

const conTusCampanas = {
  columnas: [...anterior.columnas, "duena", "revisada"],
  tablas: [...anterior.tablas, "campanas_de_cuenta", "tomas", "eventos_sellados", "cuenta_ritmo"],
  salas: [{ ...anterior.salas[0], ronda_sello: "100000000" }],
};

describe("las comprobaciones que exigen la forma anterior del almacén", () => {
  it("aplican todas cuando todavía no existen las columnas, las tablas ni la ronda del sello", () => {
    expect(comprobacionesDeLaFormaVieja(anterior)).toEqual({
      eventosSinColumnasNuevas: true,
      tablasNuevasAusentes: true,
      salasSinRondaSello: true,
      eventosSinColumnaDuena: true,
    });
  });

  it("no aplican cuando la versión de partida ya traía Tus campañas y guardaba la ronda", () => {
    expect(comprobacionesDeLaFormaVieja(conTusCampanas)).toEqual({
      eventosSinColumnasNuevas: false,
      tablasNuevasAusentes: false,
      salasSinRondaSello: false,
      eventosSinColumnaDuena: false,
    });
  });

  it("decide las columnas por lo leído, sin confundir revisada con duena", () => {
    expect(comprobacionesDeLaFormaVieja({ ...anterior, columnas: [...anterior.columnas, "duena"] })).toEqual({
      eventosSinColumnasNuevas: false,
      tablasNuevasAusentes: true,
      salasSinRondaSello: true,
      eventosSinColumnaDuena: false,
    });
    expect(comprobacionesDeLaFormaVieja({ ...anterior, columnas: [...anterior.columnas, "revisada"] })).toEqual({
      eventosSinColumnasNuevas: false,
      tablasNuevasAusentes: true,
      salasSinRondaSello: true,
      eventosSinColumnaDuena: true,
    });
  });

  it("cualquiera de las tablas nuevas basta para no exigir su ausencia", () => {
    for (const tabla of ["campanas_de_cuenta", "tomas", "eventos_sellados", "cuenta_ritmo"]) {
      const decision = comprobacionesDeLaFormaVieja({ ...anterior, tablas: [...anterior.tablas, tabla] });
      expect(decision.tablasNuevasAusentes, tabla).toBe(false);
      expect(decision.eventosSinColumnasNuevas, tabla).toBe(true);
    }
  });

  it("la ronda guardada en cualquier sala decide solo las comprobaciones de la ronda", () => {
    const decision = comprobacionesDeLaFormaVieja({
      ...anterior,
      salas: [{ fase: "abierta" }, { fase: "sellada", ronda_sello: "100000000" }],
    });
    expect(decision.salasSinRondaSello).toBe(false);
    expect(decision.eventosSinColumnasNuevas).toBe(true);
    expect(decision.tablasNuevasAusentes).toBe(true);
    expect(decision.eventosSinColumnaDuena).toBe(true);
  });
});

describe("el recorrido local y su guía", () => {
  it("el segundo arranque registra una sesión con la forma de tres partes", () => {
    const guion = readFileSync(new URL("./almacen-viejo.mjs", import.meta.url), "utf8");
    const terceraParte = guion.split("== 3. Otro arranque").at(-1);
    expect(terceraParte).toBeDefined();
    expect(terceraParte).toContain('const S = sesionConForma("A")');
    expect(terceraParte).not.toContain("const S = `prueba-A-${nuevoToken()}`");
  });

  it("la guía distingue una comprobación que no aplica de una falla real", () => {
    const guia = readFileSync(new URL("../README.md", import.meta.url), "utf8").replace(/\s+/g, " ");
    expect(guia).toContain("salen como `NO APLICA`");
    expect(guia).toContain("Una falla real queda contada como `FALLA`");
  });
});
