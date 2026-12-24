// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El aparato de mentira: si tiene WebGL y con qué calidad abriría un juego. */
const banco = vi.hoisted(() => ({ webgl: true, nivel: "media" }));
vi.mock("../../webgl", () => ({ hasWebGL: () => banco.webgl }));
vi.mock("../calidad", () => ({ entornoDelEquipo3D: () => ({}), nivelInicial3D: () => ({ nivel: banco.nivel, fijo: false }) }));

const conexion = (c: { saveData?: boolean; effectiveType?: string } | undefined): void => void Object.defineProperty(navigator, "connection", { configurable: true, value: c });
let vanLosRetratos: typeof import("./aparato").vanLosRetratos, enLoMinimo: typeof import("./aparato").enLoMinimo;

beforeEach(async () => {
  Object.assign(banco, { webgl: true, nivel: "media" });
  conexion(undefined);
  vi.resetModules();
  ({ vanLosRetratos, enLoMinimo } = await import("./aparato"));
});
afterEach(() => conexion(undefined));

describe("dónde van los retratos", () => {
  it("con una conexión buena y un aparato que puede, sí", () => {
    expect(vanLosRetratos()).toBe(true);
  });

  it("con una conexión lenta o con ahorro de datos también: el sorteo baja lo mismo, y nadie sale plano por eso", () => {
    for (const c of [{ effectiveType: "3g" }, { saveData: true }, { effectiveType: "3g", saveData: true }, { effectiveType: "2g" }, { effectiveType: "slow-2g" }]) {
      conexion(c);
      expect(vanLosRetratos(), JSON.stringify(c)).toBe(true);
    }
  });

  it("en un aparato flojo también van, y se sabe que lo es", () => {
    expect(enLoMinimo()).toBe(false);
    banco.nivel = "minima";
    expect(vanLosRetratos()).toBe(true);
  });

  it("si el 3D falló un momento, la próxima vez se vuelve a mirar", () => {
    banco.webgl = false;
    expect(vanLosRetratos()).toBe(false);
    banco.webgl = true;
    expect(vanLosRetratos()).toBe(true);
  });
});
