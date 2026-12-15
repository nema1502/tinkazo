import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cajaDe3D, carreraCuerpoGanador, carreraEstadoGanador } from "./carrera-cierre-auditor";

describe("lo que la carrera le dice al auditor del cierre", () => {
  it("el cierre se mide desde la corona, con el reloj del juego contado desde ahí", () => {
    expect(carreraEstadoGanador(19.5, 20)).toEqual({ activa: false, tiempo: -0.5, fase: "carrera-final" });
    expect(carreraEstadoGanador(20, 20)).toEqual({ activa: true, tiempo: 0, fase: "carrera-final" });
    expect(carreraEstadoGanador(23.25, 20)).toEqual({ activa: true, tiempo: 3.25, fase: "carrera-final" });
  });

  it("en 2D el cuerpo es lo dibujado de la llama ganadora; si no se ve, no hay medida", () => {
    const dibujo = { visible: true, bounds: { x: 10, y: 20, width: 30, height: 40 } };
    expect(carreraCuerpoGanador({ dibujo2D: dibujo, pantalla3D: undefined })).toEqual({ x: 10, y: 20, w: 30, h: 40 });
    expect(carreraCuerpoGanador({ dibujo2D: { ...dibujo, visible: false }, pantalla3D: undefined })).toBeNull();
    expect(carreraCuerpoGanador({ dibujo2D: null, pantalla3D: undefined })).toBeNull();
    expect(carreraCuerpoGanador({ dibujo2D: { visible: true, bounds: { x: 0, y: 0, width: 0, height: 5 } }, pantalla3D: undefined })).toBeNull();
  });

  it("con el 3D el cuerpo es la llama que dibuja su cámara, de la cabeza al pie, y no la del 2D", () => {
    const dibujo = { visible: true, bounds: { x: 10, y: 20, width: 30, height: 40 } };
    expect(carreraCuerpoGanador({ dibujo2D: dibujo, pantalla3D: { x: 100, y: 50, alto: 80 } })).toEqual({ x: 56, y: 50, w: 88, h: 80 });
    // El 3D está pero la llama no está en su cuadro: no se cae al 2D, que está apagado.
    expect(carreraCuerpoGanador({ dibujo2D: dibujo, pantalla3D: null })).toBeNull();
  });

  it("la caja 3D de una llama se escribe una sola vez, y la usan el auditor de emoción, el del encuadre y el del cierre", () => {
    expect(cajaDe3D({ x: 100, y: 50, alto: 80 })).toEqual({ x: 56, y: 50, w: 88, h: 80 });
    // La carrera se dibuja con WebGL y no corre en estas pruebas: se cuida sobre la fuente que nadie vuelva a copiar la fórmula.
    const carrera = readFileSync(new URL("./carrera.ts", import.meta.url), "utf8");
    expect(carrera).not.toMatch(/alto \* 0\.55|alto \* 1\.1/);
    expect(carrera).toContain("if (tres) return pan ? cajaDe3D(pan) : null;");
    expect(carrera).toMatch(/const pan = tres\.pantallaDe\(q\);\s*if \(!pan\) return null;\s*const c = cajaDe3D\(pan\);\s*return \[c\.x, c\.y, c\.w, c\.h\];/);
  });
});
