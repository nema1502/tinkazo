import { describe, expect, it } from "vitest";
import { TARDE_PARA_ARRANCAR_S } from "./en-hora";
import { TOPE_DEL_3D, topeDel3D } from "./tope-del-3d";

describe("topeDel3D: cuánto se espera al 3D", () => {
  it("sin una hora fija, el tope de siempre", () => {
    expect(topeDel3D(null, 5000)).toBe(TOPE_DEL_3D);
    expect(topeDel3D(undefined, 5000)).toBe(TOPE_DEL_3D);
  });

  it("con hora fija, hasta que todavía se pueda arrancar a horario con el mundo", () => {
    for (const falta of [0, 300, 4000, 20_000]) {
      const ahora = 100_000;
      const tarde = (ahora + topeDel3D({ inicio: ahora + falta }, ahora) - (ahora + falta)) / 1000;
      expect(tarde, `${falta}`).toBeGreaterThanOrEqual(0);
      expect(tarde, `${falta}`).toBeLessThan(TARDE_PARA_ARRANCAR_S);
    }
  });

  it("el celular que entra tarde no mira un escenario vacío ocho segundos, y un 3D ya bajado llega a abrirse", () => {
    const tope = topeDel3D({ inicio: 0 }, 60_000);
    expect(tope).toBeGreaterThanOrEqual(1000);
    expect(tope).toBeLessThan(2000);
  });
});
