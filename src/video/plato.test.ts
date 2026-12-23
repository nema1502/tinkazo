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

  it("lo de una escena se suelta con ella, con sus dibujos, y lo de las demás queda", () => {
    const p = abrirPlato(MEDIDAS_DEL_VIDEO.vertical), suyo = p.aparte(), sueltas: string[] = [], cosa = (nombre: string) => ({ dispose: () => void sueltas.push(nombre) });
    p.guardar(cosa("de todos"));
    suyo.guardar(cosa("de una"));
    const suya = suyo.textura(2048, 2048, () => undefined), otra = p.textura(64, 64, () => undefined), mide = (t: { image: unknown }): number => (t.image as HTMLCanvasElement).width;
    suyo.soltar();
    expect(sueltas).toEqual(["de una"]);
    expect([mide(suya), mide(otra)]).toEqual([0, 64]);
    // Soltarla dos veces no hace nada, y al final se va lo que quedaba.
    suyo.soltar();
    p.soltar();
    expect(sueltas).toEqual(["de una", "de todos"]);
    expect(mide(otra)).toBe(0);
    // Una escena que no se llegó a soltar se va con el plató.
    const q = abrirPlato(MEDIDAS_DEL_VIDEO.vertical);
    q.aparte().guardar(cosa("sin terminar"));
    q.soltar();
    expect(sueltas.at(-1)).toBe("sin terminar");
  });
});
