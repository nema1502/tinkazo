import { describe, expect, it } from "vitest";
import { HORA_MS, type Reglas } from "./config";
import { decidir, esperaCreciente, masComision, subir, topeDeHoy } from "./decidir";
import { DOLARES } from "./mundo-falso";
import { ORIGENES } from "./redes";

const reglas: Reglas = { junta: DOLARES(50), horasMs: 24 * HORA_MS, minimo: DOLARES(1), tope: DOLARES(300), topeDia: DOLARES(600) };
const AHORA = 1e12;
const con = (hay: number, o: { horas?: number; hoy?: number } = {}) => decidir({ hay: DOLARES(hay), vistoDesde: o.horas === undefined ? null : AHORA - o.horas * HORA_MS, salidoHoy: DOLARES(o.hoy ?? 0), ahora: AHORA, reglas });

describe("cuándo sale un pase y de cuánto", () => {
  it("sale al llegar a la junta, y un centavo antes no", () => {
    expect(con(50)).toEqual({ sale: DOLARES(50) });
    expect(con(49.999999)).toEqual({ espera: "junta-poco" });
  });

  it("sale a las 24 horas con al menos el mínimo", () => {
    expect(con(3, { horas: 23.9 })).toEqual({ espera: "junta-poco" });
    expect(con(3, { horas: 24 })).toEqual({ sale: DOLARES(3) });
    expect(con(1, { horas: 24 })).toEqual({ sale: DOLARES(1) });
    expect(con(0.999999, { horas: 500 })).toEqual({ espera: "junta-poco" });
    expect(con(0, { horas: 500 })).toEqual({ espera: "no-hay" });
    expect(con(-0.2)).toEqual({ espera: "no-hay" });
  });

  it("los topes recortan y lo que sobra espera", () => {
    expect(con(1_000)).toEqual({ sale: DOLARES(300) });
    expect(con(1_000, { hoy: 450 })).toEqual({ sale: DOLARES(150) });
    expect(con(1_000, { hoy: 600 })).toEqual({ espera: "tope-del-dia" });
    expect(con(1_000, { hoy: 599.5 })).toEqual({ espera: "tope-del-dia" });
  });
});

describe("la comisión", () => {
  const GWEI = 1_000_000_000n;

  it("la base de hoy de Polygon pasa con holgura, también después de varios reemplazos, y una locura no", () => {
    const tope = ORIGENES.polygon.topeDeComision;
    let c = { propina: 28n * GWEI, tope: topeDeHoy({ base: 250n * GWEI, propina: 28n * GWEI }) };
    expect(c.tope).toBe(3405n * GWEI / 10n);
    for (let i = 0; i < 6; i++) c = masComision(c, { base: 250n * GWEI, propina: 28n * GWEI });
    expect(c.tope < tope).toBe(true);
    expect(topeDeHoy({ base: 1_000n * GWEI, propina: 28n * GWEI }) > tope).toBe(true);
  });

  it("un reemplazo sube siempre más de un décimo en las dos partes", () => {
    for (const x of [1n, 7n, 8n, 10n, 999n, 28n * GWEI]) expect(subir(x) * 10n >= x * 11n).toBe(true);
    const c = masComision({ propina: 10n, tope: 100n }, { base: 1_000n, propina: 50n });
    expect(c).toEqual({ propina: 50n, tope: 1_300n });
  });

  it("la espera se duplica hasta su techo", () => {
    expect([0, 1, 2, 3, 50].map((n) => esperaCreciente(n, 5, 30))).toEqual([5, 10, 20, 30, 30]);
  });
});
