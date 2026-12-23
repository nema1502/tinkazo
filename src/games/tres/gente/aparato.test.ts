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
  document.body.innerHTML = '<div id="stadium"></div>';
  conexion(undefined);
  delete document.documentElement.dataset.tres;
  vi.resetModules();
  ({ vanLosRetratos, enLoMinimo } = await import("./aparato"));
});
afterEach(() => conexion(undefined));
const juega = (motor: string): void => void ((document.getElementById("stadium") as HTMLElement).dataset.motor = motor);

describe("dónde van los retratos", () => {
  it("con una conexión buena y un aparato que puede, sí", () => {
    expect(vanLosRetratos()).toBe(true);
  });

  it("con 3G también: el show baja lo mismo", () => {
    conexion({ effectiveType: "3g" });
    expect(vanLosRetratos()).toBe(true);
  });

  it("con ahorro de datos o una conexión muy lenta no se bajan, hasta que un juego en 3D ya los mostró", () => {
    for (const c of [{ saveData: true }, { effectiveType: "3g", saveData: true }, { effectiveType: "2g" }, { effectiveType: "slow-2g" }]) {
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

  it("apenas baja el 3D del sorteo que viene, tampoco esperan más por la conexión", () => {
    conexion({ saveData: true });
    expect(vanLosRetratos()).toBe(false);
    document.documentElement.dataset.tres = "1";
    expect(vanLosRetratos()).toBe(true);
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
