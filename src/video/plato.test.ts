import { DirectionalLight, PerspectiveCamera, Scene } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { conLienzosDePrueba, pincelDePrueba } from "./pincel-de-prueba";
import { abrirPlato } from "./plato";
import { MEDIDAS_DEL_VIDEO } from "./tipos";

const placa = { perdida: false, dibujados: 0, puntos: 1 };
vi.mock("three", async (original) => ({
  ...(await original<typeof import("three")>()),
  WebGLRenderer: class {
    domElement = {};
    shadowMap = {};
    setPixelRatio(r: number): void { placa.puntos = r; }
    setSize(): void {}
    getContext() { return { isContextLost: () => placa.perdida }; }
    render(): void { placa.dibujados++; }
    dispose(): void {}
    forceContextLoss(): void {}
  },
}));
beforeAll(conLienzosDePrueba);
afterAll(() => vi.unstubAllGlobals());

describe("el plató", () => {
  it("si la placa de video soltó la escena, falla en vez de seguir con cuadros en blanco", () => {
    const p = abrirPlato(MEDIDAS_DEL_VIDEO.vertical), { c } = pincelDePrueba();
    p.pintar(c, new Scene(), new PerspectiveCamera());
    expect(placa.dibujados).toBe(1);
    placa.perdida = true;
    expect(() => p.pintar(c, new Scene(), new PerspectiveCamera())).toThrow("soltó la escena");
    expect(placa.dibujados).toBe(1);
    placa.perdida = false;
  });

  it("aliviado va con menos puntos y sin sombras", () => {
    const p = abrirPlato(MEDIDAS_DEL_VIDEO.vertical), { c } = pincelDePrueba(), escena = new Scene(), sol = new DirectionalLight();
    sol.castShadow = true;
    escena.add(sol);
    p.pintar(c, escena, new PerspectiveCamera());
    expect([sol.castShadow, placa.puntos]).toEqual([true, 1]);
    p.aliviar();
    p.pintar(c, escena, new PerspectiveCamera());
    expect(sol.castShadow).toBe(false);
    expect(placa.puntos).toBeLessThan(1);
  });
});
