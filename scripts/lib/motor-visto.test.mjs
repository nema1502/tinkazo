import { describe, expect, it } from "vitest";
import { JUEGOS_CON_3D } from "../../src/games/tres/ofrecidos";
import { juegosCon3D, problemaDelMotor } from "./motor-visto.mjs";

describe("los auditores miran lo que ve la gente, o fallan diciéndolo", () => {
  const con3D = juegosCon3D();

  it("la lista de juegos en 3D sale de la del sitio", () => {
    expect(con3D).toEqual([...JUEGOS_CON_3D]);
    expect(con3D.length).toBeGreaterThan(5);
  });

  it("el 3D está bien; las dos dimensiones, solo en un juego que no lo tiene", () => {
    expect(problemaDelMotor({ motor: "3d", juego: "sapo" }, { con3D })).toBe("");
    expect(problemaDelMotor({ motor: "2d", juego: "tombola" }, { con3D })).toBe("");
    expect(problemaDelMotor({ motor: "2d", juego: "sapo" }, { con3D })).toMatch(/^sapo: .*Lo medido no vale/);
  });

  it("el mundo sin WebGL solo vale si el auditor sacó WebGL a propósito", () => {
    expect(problemaDelMotor({ motor: "mundo", juego: "race" }, { con3D })).toMatch(/sin WebGL/);
    expect(problemaDelMotor({ motor: "mundo", juego: "race" }, { con3D, sinWebgl: true })).toBe("");
  });
});
