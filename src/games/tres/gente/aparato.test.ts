// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El aparato de mentira: si tiene WebGL y con qué calidad abriría un juego. */
const banco = vi.hoisted(() => ({ webgl: true, nivel: "media" }));
vi.mock("../../webgl", () => ({ hasWebGL: () => banco.webgl }));
vi.mock("../calidad", () => ({ entornoDelEquipo3D: () => ({}), nivelInicial3D: () => ({ nivel: banco.nivel, fijo: false }) }));

const conexion = (c: { saveData?: boolean; effectiveType?: string } | undefined): void => void Object.defineProperty(navigator, "connection", { configurable: true, value: c });
let vanLosRetratos: typeof import("./aparato").vanLosRetratos;

beforeEach(async () => {
  Object.assign(banco, { webgl: true, nivel: "media" });
  document.body.innerHTML = '<div id="stadium"></div>';
  conexion(undefined);
  vi.resetModules();
  ({ vanLosRetratos } = await import("./aparato"));
});
afterEach(() => conexion(undefined));
const juega = (motor: string): void => void ((document.getElementById("stadium") as HTMLElement).dataset.motor = motor);

describe("dónde van los retratos", () => {
  it("con una conexión buena y un aparato que puede, sí", () => {
    expect(vanLosRetratos()).toBe(true);
  });

  it("con ahorro de datos o una conexión lenta no se bajan, hasta que un juego en 3D ya los mostró", () => {
    for (const c of [{ saveData: true }, { effectiveType: "3g" }]) {
      conexion(c);
      expect(vanLosRetratos(), JSON.stringify(c)).toBe(false);
    }
    juega("2d");
    expect(vanLosRetratos()).toBe(false);
    juega("3d");
    expect(vanLosRetratos()).toBe(true);
    // Terminado el juego, el final y la foto siguen igual.
    document.body.innerHTML = "";
    expect(vanLosRetratos()).toBe(true);
  });

  it("donde los juegos abren en lo mínimo no van, tampoco después de uno", () => {
    banco.nivel = "minima";
    juega("3d");
    expect(vanLosRetratos()).toBe(false);
  });
});
