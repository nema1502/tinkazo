import { describe, expect, it } from "vitest";
import "../i18n";
import { sinSuCuenta, withRepeatCounts } from "./repeated-names";

/**
 * Los nombres juntos por persona (`repeated-names.ts`): quien sale más de una vez va una sola vez, con su
 * cuenta, en el orden de la primera salida. Sin repetidos, la lista no se toca.
 */
describe("los nombres repetidos, juntos por persona", () => {
  it("junta los repetidos respetando el orden de la primera vez, en los dos idiomas", () => {
    expect(withRepeatCounts("es", ["Ana", "Beto", "Ana"])).toEqual(["Ana (2 veces)", "Beto"]);
    expect(withRepeatCounts("en", ["Ana", "Beto", "Ana"])).toEqual(["Ana (2 times)", "Beto"]);
    expect(withRepeatCounts("es", ["Beto", "Ana", "Ana", "Beto", "Ana"])).toEqual(["Beto (2 veces)", "Ana (3 veces)"]);
  });

  it("sin repetidos la lista queda igual, y la vacía también", () => {
    expect(withRepeatCounts("es", ["Ana", "Beto"])).toEqual(["Ana", "Beto"]);
    expect(withRepeatCounts("en", [])).toEqual([]);
  });

  it("de lo que quedó junto se vuelve al nombre, y uno sin su cuenta queda como está", () => {
    for (const l of ["es", "en"] as const) for (const n of ["Ana", "Ana (2)", "Ana (2 veces)", "Beto (de Ana)"]) {
      expect(sinSuCuenta(l, withRepeatCounts(l, [n, n, n])[0] as string), `${l} ${n}`).toBe(n);
    }
    for (const n of ["Ana", "Ana (dos veces)", "(2 veces)", " (2 veces)", ""]) expect(sinSuCuenta("es", n)).toBe(n);
  });
});
