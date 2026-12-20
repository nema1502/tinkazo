import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EntradaBase, Montaje3D, OpcionesVista, Vista3D } from "./tipos";

const pedido = vi.hoisted(() => ({ motor: null as string | null }));
vi.mock("../../state", () => ({
  auditaCon: () => false,
  params: { get: (k: string) => (k === "motor" ? pedido.motor : null) },
}));
vi.mock("../en-hora", () => ({ pasoIntermedio: () => false }));

import { CLAVE_SIN_3D } from "../permite3d";
import { CLAVE_CONTEXTO_PERDIDO } from "./salida-2d";
import { enchufar3D, type EstadioEnchufe } from "./enchufe";

function estadio(): { S: EstadioEnchufe & { app: { renderer: { background: { alpha: number } } } }; cerrar(): void } {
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
  };
  return { S, cerrar: () => limpiezas.forEach((f) => f()) };
}

/** Una vista de mentira que cuenta lo que le piden, y las opciones con que se armó. */
function montajeFalso(): { montaje: Montaje3D<EntradaBase>; opciones: () => OpcionesVista | null; frames: () => number; destruidas: () => number } {
  let opciones: OpcionesVista | null = null;
  let frames = 0;
  let destruidas = 0;
  const montaje: Montaje3D<EntradaBase> = (_lienzo, o) => {
    opciones = o;
    const vista: Vista3D<EntradaBase> = {
      frame: () => void frames++,
      pantallaDe: () => ({ x: 1, y: 2, alto: 3 }),
      destruir: () => void destruidas++,
    };
    return vista;
  };
  return { montaje, opciones: () => opciones, frames: () => frames, destruidas: () => destruidas };
}

const entrada: EntradaBase = { t: 0, w: 800, h: 600, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 } };
/** Deja correr lo que quedó para después del cuadro. */
const despuesDelCuadro = (): Promise<void> => Promise.resolve();

describe("enchufar3D: la salida al 2D cuando el 3D no alcanza", () => {
  const guardado = new Map<string, string>();
  beforeEach(() => {
    pedido.motor = null;
    guardado.clear();
    vi.stubGlobal("localStorage", { setItem: (k: string, v: string) => void guardado.set(k, v), getItem: (k: string) => guardado.get(k) ?? null });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("después del cuadro suelta la vista, vuelve el lienzo a opaco, lo recuerda y le pide al juego volver al 2D", async () => {
    const { S, cerrar } = estadio();
    const f = montajeFalso();
    let vueltas = 0;
    const v3 = enchufar3D(S, f.montaje, () => vueltas++);
    expect(v3).not.toBeNull();
    const aviso = f.opciones()?.alNoAlcanzar;
    expect(aviso).toBeTypeOf("function");
    aviso?.();
    // Todavía dentro del cuadro: nada se suelta.
    expect(f.destruidas()).toBe(0);
    expect(vueltas).toBe(0);
    await despuesDelCuadro();
    expect(f.destruidas()).toBe(1);
    expect(vueltas).toBe(1);
    expect(S.app.renderer.background.alpha).toBe(1);
    expect(guardado.has(CLAVE_SIN_3D)).toBe(true);
    // Lo que quede llamando a la vista no dibuja ni ve a nadie.
    v3?.frame(entrada);
    expect(f.frames()).toBe(0);
    expect(v3?.pantallaDe(0)).toBeNull();
    // Un segundo aviso no hace nada, y el cierre no la suelta otra vez.
    aviso?.();
    await despuesDelCuadro();
    cerrar();
    expect(f.destruidas()).toBe(1);
    expect(vueltas).toBe(1);
  });

  it("en el mismo cuadro del aviso la vista sigue contestando: los nombres y las cajas de ese cuadro no se pierden", async () => {
    const { S } = estadio();
    const f = montajeFalso();
    const v3 = enchufar3D(S, f.montaje, () => undefined);
    f.opciones()?.alNoAlcanzar?.();
    expect(v3?.pantallaDe(0)).toEqual({ x: 1, y: 2, alto: 3 });
    await despuesDelCuadro();
    expect(v3?.pantallaDe(0)).toBeNull();
  });

  it("un solo corte del contexto pasa este show al 2D, pero no apaga el 3D de los que siguen", async () => {
    const { S } = estadio();
    const f = montajeFalso();
    let vueltas = 0;
    enchufar3D(S, f.montaje, () => vueltas++);
    f.opciones()?.alNoAlcanzar?.("contexto");
    await despuesDelCuadro();
    expect(vueltas).toBe(1);
    expect(f.destruidas()).toBe(1);
    expect(guardado.has(CLAVE_SIN_3D)).toBe(false);
    expect(guardado.has(CLAVE_CONTEXTO_PERDIDO)).toBe(true);
  });

  it("si el juego no sabe volver al 2D, el 3D sigue como antes: no hay aviso", () => {
    const { S } = estadio();
    const f = montajeFalso();
    const v3 = enchufar3D(S, f.montaje);
    expect(f.opciones()?.alNoAlcanzar).toBeUndefined();
    v3?.frame(entrada);
    expect(f.frames()).toBe(1);
  });

  it("con ?motor=3d no hay salida: quien prueba pidió el 3D a propósito", () => {
    pedido.motor = "3d";
    const { S } = estadio();
    const f = montajeFalso();
    enchufar3D(S, f.montaje, () => undefined);
    expect(f.opciones()?.alNoAlcanzar).toBeUndefined();
  });

  it("si el show cerró antes de terminar el cuadro, no vuelve a nada y suelta la vista una sola vez", async () => {
    const { S, cerrar } = estadio();
    const f = montajeFalso();
    let vueltas = 0;
    enchufar3D(S, f.montaje, () => vueltas++);
    f.opciones()?.alNoAlcanzar?.();
    cerrar();
    await despuesDelCuadro();
    expect(vueltas).toBe(0);
    expect(f.destruidas()).toBe(1);
  });
});
