import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Por qué se pasa al 2D cambia lo que se recuerda (`anotarSalida`, `salida-2d.ts`): el 3D lento apaga el 3D por un día y
 * un solo corte del contexto no. Los motores (three.js, sin placa en Node) no se pueden armar acá: la prueba lee el código
 * y comprueba que cada uno dice el motivo, y que el enchufe y la carrera lo pasan a `anotarSalida`.
 */
const leer = (ruta: string): string => readFileSync(new URL(ruta, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("el motivo de la salida al 2D llega hasta lo que se recuerda", () => {
  for (const [nombre, ruta] of [["el motor del kit", "./motor.ts"], ["la carrera", "../llamas/carrera-3d.ts"]] as const) {
    it(`${nombre}: el contexto perdido avisa con su motivo y el gobernador, como lento`, () => {
      const codigo = leer(ruta);
      expect(codigo).toMatch(/vigilarContexto\(canvas, \(\) => avisar\("contexto"\)\)/);
      expect(codigo).toMatch(/if \(noAlcanza\) avisar\("lento"\);/);
      expect(codigo).not.toMatch(/vigilarContexto\(canvas, avisar\)/);
    });
  }

  it("el enchufe y la carrera 2D anotan la salida con el motivo, no siempre como lenta", () => {
    for (const ruta of ["./enchufe.ts", "../llamas/carrera.ts"]) {
      const codigo = leer(ruta);
      expect(codigo, ruta).toMatch(/anotarSalida\(motivo\)/);
      expect(codigo, ruta).not.toMatch(/recordarSin3D\(\)/);
    }
  });
});
