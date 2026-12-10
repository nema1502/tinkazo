import { Container, Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import { cajaVisible, elementosDelCierre } from "./carrera-zoom-final";

// Transformaciones y cajas reales de Pixi; no son pruebas de navegador, letra ni dibujo.
describe("el cierre de la carrera mide lo que se ve de la ganadora", () => {
  it("la caja visible es la de la pantalla, con la cámara aplicada, y une cuerpo y ficha", () => {
    const escena = new Container();
    const llama = new Graphics().rect(10, 20, 30, 40).fill(0xffffff);
    escena.addChild(llama);
    expect(cajaVisible([llama])).toEqual({ x: 10, y: 20, w: 30, h: 40 });
    escena.scale.set(2.4);
    escena.position.set(-345, 73);
    expect(cajaVisible([llama])).toEqual({ x: -321, y: 121, w: 72, h: 96 });
    const ficha = new Graphics().rect(0, 0, 50, 10).fill(0xffff00);
    escena.addChild(ficha);
    const ambas = cajaVisible([llama, ficha]);
    expect(ambas.x).toBeCloseTo(-345);
    expect(ambas.y).toBeCloseTo(73);
    // La ficha mide 50 × 10 a escala 2,4 (120 × 24); llega más a la derecha que la llama y arriba de ella.
    expect(ambas.w).toBeCloseTo(120);
    expect(ambas.h).toBeCloseTo(121 + 96 - 73);
    escena.destroy({ children: true });
  });

  it("solo desde la corona, solo en el 2D y solo con la ganadora a la vista; la ficha cuenta mientras se ve", () => {
    const cuerpo = new Container(), ficha = new Container();
    const ganadora = { raiz: { visible: true }, llama: { root: cuerpo }, etiqueta: { raiz: ficha } };
    expect(elementosDelCierre({ t: 20, tCrown: 20, con3D: false, ganadora })).toEqual([cuerpo, ficha]);
    ficha.visible = false;
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora })).toEqual([cuerpo]);
    expect(elementosDelCierre({ t: 19.9, tCrown: 20, con3D: false, ganadora })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: true, ganadora })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora: undefined })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora: { ...ganadora, raiz: { visible: false } } })).toBeNull();
  });
});
