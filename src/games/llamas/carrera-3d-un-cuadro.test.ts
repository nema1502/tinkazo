import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const fuente = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");

/**
 * Con el show a horario (la sala y los celulares), un cuadro lento se reparte en varios pasos del juego (`en-hora.ts`).
 * Los juegos del kit dibujan el 3D una vez por cuadro gracias al enchufe (`tres/enchufe.ts`). La carrera habla con su 3D
 * sin el enchufe, así que lo cuida ella: si dibujara en cada paso, un aparato mediano pagaría el 3D hasta doce veces por
 * cuadro, y el gobernador (que mide entre un dibujo y el otro) vería pasos y no cuadros.
 */
describe("la carrera dibuja el 3D una vez por cuadro", () => {
  const carrera = fuente("./carrera.ts");

  it("cada llamada al dibujo del 3D salta los pasos de en medio", () => {
    const llamadas = carrera.split("\n").filter((l) => l.includes("tres.frame("));
    expect(llamadas.length).toBeGreaterThan(0);
    for (const l of llamadas) expect(l, l.trim()).toMatch(/if \(!pasoIntermedio\(\)\) tres\.frame\(/);
    expect(carrera).toMatch(/import \{[^}]*\bpasoIntermedio\b[^}]*\} from "\.\.\/en-hora";/);
  });

  it("si se va la placa, su lienzo se esconde como el del motor común, y lo muestra el cuadro que se dibuja después", () => {
    const tres = fuente("./carrera-3d.ts"), dibuja = tres.indexOf("renderer.render(escena, camara);");
    expect(tres).toContain("caja ? null : esconderSinPlaca(canvas)");
    expect(tres.indexOf("velo?.pintado();")).toBeGreaterThan(dibuja);
    // Antes de soltar la placa a propósito, que también avisa la pérdida.
    expect(tres.lastIndexOf("velo?.soltar();")).toBeLessThan(tres.lastIndexOf("renderer.forceContextLoss();"));
  });

  it("el gobernador de la carrera mide con la pestaña a la vista, como el de los demás juegos", () => {
    const tres = fuente("./carrera-3d.ts");
    expect(tres).toContain("medirCuadros(gobernador)");
    expect(tres).not.toMatch(/gobernador\.cuadro\(/);
    const motor = fuente("../tres/motor.ts");
    expect(motor).toContain("medirCuadros(gobernador)");
    expect(motor).not.toMatch(/gobernador\.cuadro\(/);
  });
});
