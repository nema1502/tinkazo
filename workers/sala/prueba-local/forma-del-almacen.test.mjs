import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLAS_NUEVAS, comprobacionesDeLaFormaVieja } from "./forma-del-almacen.mjs";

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
    for (const tabla of TABLAS_NUEVAS) {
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
  const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8");
  const terceraParte = () => leer("./almacen-viejo.mjs").split("== 3. Otro arranque").at(-1);

  it("el segundo arranque registra la sesión con la forma de tres partes y usa esa misma sesión", () => {
    const parte = terceraParte();
    expect(parte).toBeDefined();
    expect(parte).toMatch(/^\s*const S = sesionConForma\("A"\)/m);
    expect(parte).not.toMatch(/const S = `prueba-A-/);
    expect(parte).toMatch(/sesiones: \{ \[S\]:/);
    expect(parte).toMatch(/\{ sesion: S \}/);
  });

  it("el guion usa la misma lista de tablas nuevas que la decisión", () => {
    const guion = leer("./almacen-viejo.mjs");
    expect(guion).toMatch(/import \{ TABLAS_NUEVAS,/);
    expect(guion).not.toMatch(/\[\s*"campanas_de_cuenta"/);
    expect(guion).toMatch(/TABLAS_NUEVAS\.every\(\(t\) => !antes\.cupos\.tablas\.includes\(t\)\)/);
    expect(guion).toMatch(/TABLAS_NUEVAS\.every\(\(t\) => c\.tablas\.includes\(t\)\)/);
    expect(TABLAS_NUEVAS).toContain("campanas_de_cuenta");
  });

  it("el guion cuenta las que no aplican y avisa si ninguna de la forma vieja aplicó", () => {
    const guion = leer("./almacen-viejo.mjs");
    expect(guion).toMatch(/noAplican\+\+/);
    expect(guion).toContain("no aplican");
    expect(guion).toContain("no probó una migración desde un almacén de antes de Tus campañas");
  });

  it("redacción de la guía: distingue lo que no aplica de una falla real y dice que la decisión es por partes", () => {
    const guia = leer("../README.md").replace(/\s+/g, " ");
    expect(guia).toContain("salen como `NO APLICA`");
    expect(guia).toContain("Una falla real queda contada como `FALLA`");
    expect(guia).toContain("por partes");
    expect(guia).toContain("cuántas no aplican");
  });
});
