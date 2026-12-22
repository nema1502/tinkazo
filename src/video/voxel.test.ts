import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { clave } from "../personajes/clave";
import { medidas } from "../personajes/figuras";
import { ALTO_DE_PERSONA, cuerpo, cuerpoDelPremio, cuerpoDePersona, type Celdas } from "./voxel";

const dibujo = (filas: readonly string[]): Celdas => ({ ancho: filas[0]?.length ?? 0, alto: filas.length, en: (x, y) => (filas[y]?.[x] === "#" ? { color: "#ff0000", sale: 0 } : null) });
/** Lo que encierran todas las caras juntas, con el signo de para dónde miran: solo da el volumen si está cerrado y del derecho. */
function volumen(g: ReturnType<typeof cuerpo>): number {
  const p = g.getAttribute("position"), [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  return v;
}

describe("de un dibujo a un cuerpo", () => {
  it("queda cerrado, con todas las caras para afuera y el volumen justo", () => {
    expect(volumen(cuerpo(dibujo(["##", "#."]), 4, { borde: false }))).toBeCloseTo(12, 6);
    expect(volumen(cuerpo(dibujo(["###", "#.#", "###"]), 2, { borde: false }))).toBeCloseTo(16, 6);
  });

  it("está apoyado en el piso, al medio y mirando para adelante", () => {
    const g = cuerpo(dibujo(["##", "##"]), 4, { borde: false });
    g.computeBoundingBox();
    expect(g.boundingBox?.min.toArray()).toEqual([-1, 0, -2]);
    expect(g.boundingBox?.max.toArray()).toEqual([1, 2, 2]);
  });

  it("la persona chica y la grande miden lo mismo, y los premios también tienen cuerpo", () => {
    for (const nivel of ["chico", "grande"] as const) {
      const g = cuerpoDePersona(clave("Nora Flores"), nivel);
      g.computeBoundingBox();
      expect(g.boundingBox?.min.y, nivel).toBe(0);
      expect(Math.abs((g.boundingBox?.max.y ?? 0) - ALTO_DE_PERSONA), nivel).toBeLessThan(4);
    }
    expect(medidas("grande").alto).toBe(ALTO_DE_PERSONA);
    expect(volumen(cuerpoDelPremio("polera"))).toBeGreaterThan(200);
  });
});
