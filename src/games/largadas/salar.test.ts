// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { InstancedMesh, Mesh, Scene } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Entrada3D, OpcionesFabrica3D } from "../llamas/carrera-3d-mapa";
import { ajustesDeLaCaja, type Caja3D } from "../tres/caja";
import type { ArmarLargada, Largada, Zona } from "./tipos";

/** La largada de la carrera de noche (#849) para la vitrina: la de la carrera, en el Salar. Nadie cambia de lugar y no baja nada de más. */

const COLORES = [0xe93d9c, 0xff7a1a, 0x00a896], ZONA: Zona = { x0: 40, y0: 20, x1: 320, y1: 200 };
const gente = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${"abcdefghijkl"[i]}n`);
afterEach(() => {
  vi.doUnmock("../llamas/carrera-3d");
  vi.resetModules();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("la largada de la carrera de noche", () => {
  it("cada llama está donde estaría en la carrera, a la misma hora y con la misma cámara, y nadie avanza", async () => {
    const pedidos: OpcionesFabrica3D[] = [], cuadros: Entrada3D[] = [];
    vi.doMock("../llamas/carrera-3d", () => ({
      crearVista3D: (o: OpcionesFabrica3D) => {
        pedidos.push(o);
        return { frame: (e: Entrada3D) => void cuadros.push(structuredClone(e)), pantallaDe: (i: number) => ({ x: 60 + i * 30, y: 60, alto: 40 }), destruir: () => undefined };
      },
    }));
    const noche = (await import("./salar")).largada, siempre = (await import("./carrera")).largada, { LUZ_SALAR } = await import("../llamas/carrera-salar");
    const fotos = (que: ArmarLargada, n: number): Entrada3D[] => {
      const l = que({ caja: { canvas: {} } as unknown as Caja3D, tema: "claro", personas: n, nombres: gente(n), colores: COLORES, navidad: que === noche }) as Largada;
      expect(l.figuras).toBe(n);
      return [0, 1.3, 7.7, 40].map((t) => (l.cuadro(t, 360, 250, ZONA), cuadros.at(-1) as Entrada3D));
    };
    for (const n of [2, 6, 12]) {
      const a = fotos(noche, n);
      expect(a).toEqual(fotos(siempre, n));
      expect(new Set(a.map((e) => JSON.stringify(e.gente.map((g) => [g.x, g.y])))).size).toBe(1);
      expect(a.every((e) => e.campeona === -1 && e.corona === -1)).toBe(true);
    }
    // Con su lugar y su ropa, y sin gorros de Navidad en diciembre: esa es de la carrera de siempre, como en el juego.
    const [suya, laOtra] = [pedidos[0], pedidos[1]] as [OpcionesFabrica3D, OpcionesFabrica3D];
    expect([suya.navidad, typeof suya.edicion?.mundo3D, typeof suya.edicion?.vestuario, laOtra.edicion]).toEqual([false, "function", "function", undefined]);
    expect(suya.geometria().zonas[0]?.color).toBe(LUZ_SALAR.terreno.corral);
  });

  it("se arma entera en una carta, liviana, con un farolito por llama", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      const puesto: Record<PropertyKey, unknown> = { canvas: this, measureText: () => ({ width: 200 }) };
      return new Proxy(puesto, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop: () => undefined })), set: (o, k, v) => ((o[k] = v), true) }) as never;
    });
    const { largada, antes } = await import("./salar");
    await antes(gente(6));
    const visto: { escena?: Scene } = {};
    const nada = (): undefined => undefined;
    const renderer = {
      domElement: {}, shadowMap: {}, setPixelRatio: nada, getPixelRatio: () => 1, setSize: nada, getContextAttributes: () => ({}), setRenderTarget: nada, compile: nada, initRenderTarget: nada,
      getClearColor: nada, getClearAlpha: () => 1, setClearColor: nada, clear: nada, getDrawingBufferSize: (v: { set(x: number, y: number): unknown }) => v.set(360, 250),
      render: (e: Scene) => void (e.children.length > 1 && (visto.escena = e)),
    };
    const caja = { renderer, canvas: {}, ajustes: ajustesDeLaCaja(2), limpiar: nada, soltar: nada } as unknown as Caja3D;
    const l = largada({ caja, tema: "claro", personas: 6, nombres: gente(6), colores: COLORES }) as Largada;
    l.cuadro(1, 360, 250, ZONA);
    let triangulos = 0, faroles = 0;
    visto.escena?.traverse((o) => {
      const m = o as InstancedMesh & Mesh, g = m.geometry;
      if (!g?.getAttribute("position") || !m.visible) return;
      const cuantos = Math.min(g.drawRange.count, g.getIndex()?.count ?? g.getAttribute("position").count) / 3;
      triangulos += cuantos * (m.isInstancedMesh ? m.count : 1);
      if (m.userData.que === "farolito") faroles = m.count;
    });
    expect(faroles).toBe(6);
    expect(triangulos).toBeGreaterThan(10_000);
    // El tope de la carrera de siempre con seis (`carrera-liviana.test.ts`), y lo que suma el Salar: medía 78.000.
    expect(triangulos).toBeLessThan(82_000);
    l.soltar();
  });

  it("no baja PixiJS ni la música de la edición, y la vitrina la ofrece solo con su llave", async () => {
    const trae = readFileSync(join(process.cwd(), "src/games/largadas/salar.ts"), "utf8").split("\n").filter((x) => x.startsWith("import ")).join("\n");
    expect(trae).not.toMatch(/sonidos|carrera-salar-2d|carrera-salar-edicion|pixi/);
    for (const [valor, hay] of [["", false], ["0", false], ["1", true]] as const) {
      vi.resetModules();
      vi.stubEnv("VITE_JUEGOS_DE_PREMIO", valor);
      const { CON_LARGADA } = await import("./indice"), { figurasPara } = await import("./topes");
      expect([CON_LARGADA.includes("salar"), figurasPara("salar", 40)], valor).toEqual([hay, hay ? 12 : 0]);
    }
  });
});
