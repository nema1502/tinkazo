import { describe, expect, it } from "vitest";
import { TARDE_PARA_ARRANCAR_S } from "./en-hora";
import { TOPE_DEL_3D, TOPE_DEL_PLAN, topeDel3D, topeDelArmado, topeDelPlan } from "./tope-del-3d";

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

  it("el celular que entra tarde no mira un escenario vacío todo ese rato, y un 3D ya bajado llega a abrirse", () => {
    const tope = topeDel3D({ inicio: 0 }, 60_000);
    expect(tope).toBeGreaterThanOrEqual(1000);
    expect(tope).toBeLessThan(2000);
  });
});

describe("topeDelPlan: lo que el mundo sin WebGL espera al plan del juego", () => {
  it("sin una hora fija, el tope de siempre, y con la hora lejos también", () => {
    expect(topeDelPlan(null, 5000)).toBe(TOPE_DEL_PLAN);
    expect(topeDelPlan({ inicio: 60_000 }, 5000)).toBe(TOPE_DEL_PLAN);
  });

  it("si el 3D ya se comió su espera, el plan no la suma: la sala arranca a horario", () => {
    const inicio = 100_000;
    for (const falta of [0, 300, 4000]) {
      const vence = inicio - falta + topeDel3D({ inicio }, inicio - falta);
      expect((vence + topeDelPlan({ inicio }, vence) - inicio) / 1000, `${falta}`).toBeLessThan(TARDE_PARA_ARRANCAR_S);
    }
    // Un plan ya bajado alcanza a abrirse aunque la hora haya pasado hace rato.
    expect(topeDelPlan({ inicio }, inicio + 60_000)).toBeGreaterThan(0);
  });
});

describe("topeDelArmado: lo que un juego ya bajado espera a su escena", () => {
  it("sin una hora fija no hay tope", () => {
    expect(topeDelArmado(null, 5000)).toBeNull();
    expect(topeDelArmado(undefined, 5000)).toBeNull();
  });

  it("no se suma a la espera de bajarlo: con las dos, la sala todavía arranca a la par, y pasada la hora no espera más", () => {
    const inicio = 100_000;
    for (const falta of [0, 300, 4000]) {
      const bajo = inicio - falta + topeDel3D({ inicio }, inicio - falta), listo = bajo + (topeDelArmado({ inicio }, bajo) as number);
      expect((listo - inicio) / 1000, `${falta}`).toBeLessThan(TARDE_PARA_ARRANCAR_S);
    }
    expect(topeDelArmado({ inicio }, inicio + 60_000)).toBe(0);
  });
});
