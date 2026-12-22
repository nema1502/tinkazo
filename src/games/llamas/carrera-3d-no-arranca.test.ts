// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Si el 3D de la carrera falla con su lienzo ya puesto, lo saca y suelta el contexto. El estadio mira ese lienzo para saber si hay
 * 3D (`pixi/stage.ts`): con uno vacío no ponía el mundo sin WebGL, y la carrera se veía en dos dimensiones sobre el negro.
 */
const m = vi.hoisted(() => ({ sueltos: [] as string[] }));
vi.mock("three", async (original) => {
  const de = await original<typeof import("three")>();
  return {
    ...de,
    WebGLRenderer: class {
      domElement = document.createElement("canvas");
      setPixelRatio(): void {}
      dispose(): void {
        m.sueltos.push("dispose");
      }
      forceContextLoss(): void {
        m.sueltos.push("contexto");
      }
    },
    Scene: class {
      constructor() {
        // Lo que pasa con la memoria justa: el lienzo ya está puesto y el mundo no se puede armar.
        expect(document.getElementById("tres-canvas")).not.toBeNull();
        throw new Error("sin memoria");
      }
    },
  };
});

afterEach(() => vi.unstubAllGlobals());

describe("la carrera, si su 3D no termina de armarse", () => {
  it("no deja su lienzo ni su contexto, y quien la llama se entera", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    HTMLCanvasElement.prototype.getContext = () => null;
    const pixi = document.body.appendChild(document.createElement("canvas"));
    const { crearVista3D } = await import("./carrera-3d");
    expect(() => crearVista3D({ lienzoPixi: pixi, tema: "oscuro", auditar: false, navidad: false } as never)).toThrow("sin memoria");
    expect(document.getElementById("tres-canvas")).toBeNull();
    expect(document.querySelectorAll("canvas")).toHaveLength(1);
    expect(m.sueltos).toEqual(["dispose", "contexto"]);
  });
});
