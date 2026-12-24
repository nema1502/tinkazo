import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nitidez } from "../../../ui/show/ritmo";

const fuente = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");

/** La carrera arma su 3D sin el enchufe: lo que la fiesta le pide a quien la dibuja va en los dos lados. */
describe("lo que la fiesta le pide a quien la dibuja", () => {
  const motor = fuente("../motor.ts"), carrera3d = fuente("../../llamas/carrera-3d.ts"), carrera = fuente("../../llamas/carrera.ts");

  it("los cuadros en que se arma algo no se le cuentan al aparato: si no, bajaba de calidad por la fiesta y no por él", () => {
    expect(motor).toContain("if (fiesta?.armando()) medidor.saltar();");
    expect(carrera3d).toContain("if (festejo?.armando()) medidor.saltar();");
  });

  it("queda abierta varios minutos: pasado lo mejor, los píxeles que se pintan tienen un tope", () => {
    expect(motor).toContain("nitidez(W, H, ajustes.pixelRatio)");
    expect(carrera3d).toContain("nitidez(W, H, ajustes3D(gobernador.nivel, equipo).pixelRatio)");
    // En un televisor 4K con pantalla fina se pintaban 33 millones de puntos en cada cuadro. Un celular queda igual.
    expect(3840 * 2160 * nitidez(3840, 2160, 2) ** 2).toBeLessThanOrEqual(3840 * 2160 + 1);
    expect(nitidez(390, 844, 2)).toBe(2);
  });

  it("en la carrera, a la placa la mira la vista y le avisa al huésped, y con el 3D ya suelto nadie más lo dibuja", () => {
    expect(carrera).toContain("if (!recibe.seCayo()) return false;");
    expect(carrera).toContain("recibe.llega(e) && viva === suya && suya.frame(e)");
    expect(carrera).toContain("viva === suya && suya.reconstruir(g)");
  });

  it("en la carrera la tarima va con la meta, también si se gira el celular en plena fiesta", () => {
    expect(carrera3d).toMatch(/get lugar\(\) \{\s+const g = geometriaDeAhora/);
  });
});
