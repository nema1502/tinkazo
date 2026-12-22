import { describe, expect, it, vi } from "vitest";
import type { EntradaBase, Montaje3D, OpcionesVista, Vista3D } from "./tipos";

vi.mock("../../state", () => ({ auditaCon: () => false }));
vi.mock("../en-hora", () => ({ pasoIntermedio: () => false }));

import { enchufar3D, type EstadioEnchufe } from "./enchufe";

function estadio(): { S: EstadioEnchufe & { app: { renderer: { background: { alpha: number } } }; sinTres: number }; cerrar(): void } {
  const limpiezas: (() => void)[] = [];
  const S = {
    view: {} as HTMLCanvasElement,
    app: { renderer: { background: { alpha: 0 } } },
    dark: false,
    scene: { pivot: { x: 0, y: 0 }, position: { x: 400, y: 300 }, scale: { x: 1 }, rotation: 0 },
    sw: () => 800,
    sh: () => 600,
    u: () => 1,
    onCleanup: (fn: () => void) => void limpiezas.push(fn),
    sinTres: 0,
    sin3D: () => void S.sinTres++,
  };
  return { S, cerrar: () => limpiezas.forEach((f) => f()) };
}

/** Una vista de mentira que cuenta lo que le piden, y las opciones con que se armó. Arranca `veces` veces. */
function montajeFalso(veces = Infinity): { armadas: () => number; montaje: Montaje3D<EntradaBase>; opciones: () => OpcionesVista | null; frames: () => number; destruidas: () => number } {
  let opciones: OpcionesVista | null = null;
  let frames = 0;
  let destruidas = 0;
  let armadas = 0;
  const montaje: Montaje3D<EntradaBase> = (_lienzo, o) => {
    if (armadas >= veces) return null;
    armadas++;
    opciones = o;
    const vista: Vista3D<EntradaBase> = {
      frame: () => void frames++,
      pantallaDe: () => ({ x: 1, y: 2, alto: 3 }),
      destruir: () => void destruidas++,
    };
    return vista;
  };
  return { armadas: () => armadas, montaje, opciones: () => opciones, frames: () => frames, destruidas: () => destruidas };
}

const entrada: EntradaBase = { t: 0, w: 800, h: 600, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 } };
/** Deja correr lo que quedó para después del cuadro. */
const despuesDelCuadro = (): Promise<void> => Promise.resolve();

describe("enchufar3D: si se pierde el contexto de WebGL, el show sigue", () => {
  it("la primera vez rearma la vista en un lienzo nuevo, al terminar el cuadro, y el juego ni se entera", async () => {
    const { S, cerrar } = estadio();
    const f = montajeFalso();
    const v3 = enchufar3D(S, f.montaje);
    expect(f.opciones()?.veniaDe).toBeUndefined();
    f.opciones()?.alNoAlcanzar?.("contexto", "media");
    // Todavía dentro del cuadro: nada se suelta, y los nombres de ese cuadro no se pierden.
    expect(f.destruidas()).toBe(0);
    expect(v3?.pantallaDe(0)).toEqual({ x: 1, y: 2, alto: 3 });
    await despuesDelCuadro();
    expect(f.armadas()).toBe(2);
    // La nueva sabe en qué calidad iba la que se perdió: no vuelve a pedir lo mismo (`nivelInicial3D`).
    expect(f.opciones()?.veniaDe).toBe("media");
    expect(f.destruidas()).toBe(1);
    expect(S.sinTres).toBe(0);
    v3?.frame(entrada);
    expect(f.frames()).toBe(1);
    expect(v3?.pantallaDe(0)).toEqual({ x: 1, y: 2, alto: 3 });
    cerrar();
    expect(f.destruidas()).toBe(2);
  });

  it("la segunda, o si no se puede rearmar, le pasa el show al mundo sin WebGL: la vista no dibuja ni ve a nadie", async () => {
    for (const segunda of [true, false]) {
      const { S, cerrar } = estadio();
      const f = montajeFalso(segunda ? 9 : 1);
      const v3 = enchufar3D(S, f.montaje);
      f.opciones()?.alNoAlcanzar?.("contexto");
      await despuesDelCuadro();
      if (segunda) {
        expect(S.sinTres).toBe(0);
        f.opciones()?.alNoAlcanzar?.("contexto");
        await despuesDelCuadro();
      }
      expect(S.sinTres).toBe(1);
      const antes = f.frames();
      v3?.frame(entrada);
      expect(f.frames()).toBe(antes);
      expect(v3?.pantallaDe(0)).toBeNull();
      const sueltas = f.destruidas();
      cerrar();
      expect(f.destruidas()).toBe(sueltas);
    }
  });

  it("nunca llama a la vuelta al dibujo en dos dimensiones", async () => {
    const { S } = estadio();
    const f = montajeFalso(1);
    let vueltas = 0;
    enchufar3D(S, f.montaje, () => vueltas++);
    f.opciones()?.alNoAlcanzar?.("contexto");
    await despuesDelCuadro();
    expect(vueltas).toBe(0);
  });

  it("si el show cerró antes de terminar el cuadro, no rearma nada y suelta la vista una sola vez", async () => {
    const { S, cerrar } = estadio();
    const f = montajeFalso();
    enchufar3D(S, f.montaje);
    f.opciones()?.alNoAlcanzar?.("contexto");
    cerrar();
    await despuesDelCuadro();
    expect(f.armadas()).toBe(1);
    expect(f.destruidas()).toBe(1);
    expect(S.sinTres).toBe(0);
  });

  it("si el 3D no arranca de entrada, devuelve null: el estadio pone el mundo encima", () => {
    const { S } = estadio();
    expect(enchufar3D(S, montajeFalso(0).montaje)).toBeNull();
    expect(enchufar3D(S, () => { throw new Error("sin memoria"); })).toBeNull();
    expect(enchufar3D(S, null)).toBeNull();
  });
});
