import { describe, expect, it } from "vitest";
import { poseDelHecho, poseDeVineta } from "./instante";

/** Cómo entra, vive y se va la viñeta. */
const v = { abre: 10, cierra: 11.6 }, hecho = 10.8;

describe("la viñeta en cada instante", () => {
  it("entra, muestra la causa y se va", () => {
    expect(poseDeVineta(v, 9.99).alfa).toBe(0);
    expect(poseDeVineta(v, 10.3)).toMatchObject({ alfa: 1, globo: 1 });
    expect(poseDeVineta(v, 10.3).escala).toBeCloseTo(1);
    expect(poseDeVineta(v, 11.59).alfa).toBe(1);
    expect(poseDeVineta(v, 11.8).alfa).toBe(0);
  });
  it("se acerca justo en el hecho y se queda cerca hasta que se va", () => {
    expect(poseDelHecho(hecho, 10.6).cerca).toBe(0);
    expect(poseDelHecho(hecho, hecho).cerca).toBe(1);
    expect(poseDelHecho(hecho, 11.7).cerca).toBe(1);
  });
  it("la palabra cae con el hecho y ni un cuadro antes", () => {
    expect(poseDelHecho(hecho, hecho - 0.001)).toMatchObject({ palabra: 0, alfa: 0, paso: false });
    expect(poseDelHecho(hecho, hecho)).toMatchObject({ alfa: 1, paso: true });
    expect(poseDelHecho(hecho, hecho + 0.3).palabra).toBeCloseTo(1);
    expect(poseDelHecho(hecho, 11.6).alfa).toBe(0);
  });
  it("con menos movimiento no crece, no rebota ni se acerca", () => {
    for (let t = 9.9; t < 11.9; t += 0.01) {
      expect([0, 1]).toContain(poseDeVineta(v, t, true).escala);
      expect([0, 1]).toContain(poseDelHecho(hecho, t, true).palabra);
      expect(poseDelHecho(hecho, t, true).cerca).toBe(0);
    }
  });
});
