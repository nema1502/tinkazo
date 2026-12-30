// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Mandar mi foto: la ventana baja recién con el toque, y puede llegar cuando ya sale otro sorteo. */
const { abre, datos } = vi.hoisted(() => ({ abre: vi.fn(), datos: vi.fn((): object => ({})) }));
vi.mock("../../ui/compartir", () => ({ abrirSorteo: abre }));
vi.mock("../../ui/show/show", () => ({ gentioDe: () => ({ persona: (n: string) => n }), datosDeGano: () => datos(), medirTexto: () => 0, munecosDelFinal: () => ({ gana: null, dorados: null, llegaron: new Map(), gente: () => null }), traerLosDelFinal: async () => undefined, DORADO: 1 }));
const armar = vi.hoisted(() => vi.fn((_d: object) => ({})));
vi.mock("../../ui/show/escena", () => ({ armarEscena: armar, pintarGano: () => undefined }));
vi.mock("../../ui/show/ganaron", () => ({}));

import { mandarMiFoto, pintarAQuienGano, pisaLaEscena, type LoQueSalio } from "./gano";

const s: LoQueSalio = { ronda: 1, nombres: ["Ana Quispe", "Beto Rojas"], ganadores: [0], vistos: [0], recien: 0, total: 2, turnos: false, premio: "Bici" };
beforeEach(() => abre.mockReset());

describe("mandar mi foto", () => {
  it("abre la ventana con quien ganó, y sin el enlace del sorteo", async () => {
    await mandarMiFoto(s, "Ana Quispe", "Bici", "testnet", () => true);
    expect(abre).toHaveBeenCalledTimes(1);
    expect(abre.mock.calls[0]?.[0]).toMatchObject({ enlace: "", ganadores: ["Ana Quispe"], premio: "Bici" });
  });

  it("si mientras bajaba empezó otro sorteo, no se abre encima", async () => {
    let sigue = true;
    const va = mandarMiFoto(s, "Ana Quispe", "Bici", "testnet", () => sigue);
    sigue = false;
    await va;
    expect(abre).not.toHaveBeenCalled();
  });
});

describe("la escena de quien ganó", () => {
  it("si mientras bajaba se pasó a otra cosa, no se pinta encima", async () => {
    const caja = document.createElement("div");
    document.body.append(caja);
    const lienzo = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as never);
    let sigue = true;
    const va = pintarAQuienGano(caja, s, 0, null, () => sigue);
    sigue = false;
    await va;
    expect(caja.querySelector("canvas")).toBeNull();
    lienzo.mockRestore();
  });

  it("en un teléfono con muesca, la escena sabe dónde empieza el renglón de arriba", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: () => undefined } as never);
    for (const [arriba, espera] of [["47px", 47], ["12px", 12], ["", 0]] as const) {
      document.body.innerHTML = `<main id="vivo"><div class="espera-top" style="position: fixed${arriba && `; top: ${arriba}`}"></div><div id="caja"></div></main>`;
      armar.mockClear();
      await pintarAQuienGano(document.getElementById("caja") as HTMLElement, s, 0, null, () => true);
      expect(armar.mock.calls[0]?.[0], arriba).toMatchObject({ muesca: espera });
    }
    vi.restoreAllMocks();
  });

  it("sin internet, lo que se dice en grande y quien ganó quedan debajo del aviso, y si no los pisa nada se mueve", async () => {
    const lienzo = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: () => undefined } as never);
    // Lo que baja la escena es lo que pide su `muesca`, como en `disposicion.ts`.
    armar.mockImplementation((d: object) => ({ donde: { titular: null, tarima: { x: 0, y: (d as { muesca: number }).muesca, w: 390, h: 300 }, figura: 3 } }));
    for (const [abajo, van] of [[0, 1], [12, 1], [101, 3]] as const) {
      document.body.innerHTML = `<main id="vivo"><div class="espera-top" style="position: fixed; top: 12px"><p class="jv-red"${abajo ? "" : " hidden"}></p></div><div id="caja"></div></main>`;
      (document.querySelector(".jv-red") as HTMLElement).getBoundingClientRect = () => ({ left: 14, right: 300, top: 0, bottom: abajo, height: abajo, width: 286 }) as DOMRect;
      armar.mockClear();
      await pintarAQuienGano(document.getElementById("caja") as HTMLElement, s, 0, null, () => true);
      expect(armar, String(abajo)).toHaveBeenCalledTimes(van);
      expect((armar.mock.lastCall?.[0] as { muesca: number }).muesca).toBeGreaterThanOrEqual(abajo);
    }
    armar.mockImplementation(() => ({}));
    lienzo.mockRestore();
  });

  it("el aviso pisa a quien ganó o a ¡Ganaste! solo si de verdad quedan debajo", () => {
    const aviso = { left: 14, right: 304, top: 68, bottom: 101 }, medir = (t: string, px: number): number => t.length * px * 0.5, tarima = { x: 0, y: 50, w: 390, h: 420 };
    expect(pisaLaEscena({ titular: null, tarima, figura: 4 }, aviso, medir)).toBe(true);
    expect(pisaLaEscena({ titular: null, tarima: { ...tarima, y: 104 }, figura: 4 }, aviso, medir)).toBe(false);
    expect(pisaLaEscena({ titular: { x: 195, y: 130, px: 60 }, tarima: { ...tarima, y: 140 }, figura: 3 }, aviso, medir)).toBe(true);
    // Acostado, ella va en el medio y lo que se le dice, a su derecha.
    expect(pisaLaEscena({ titular: { x: 640, y: 120, px: 50 }, tarima: { x: 17, y: 5, w: 810, h: 190 }, figura: 2 }, { left: 14, right: 304, top: 12, bottom: 45 }, medir)).toBe(false);
  });

  it("si ya no es de quien mira, la escena no se lo dice en grande", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: () => undefined } as never);
    datos.mockReturnValue({ titular: "¡Ganaste!", rotulo: "Ganaste" });
    for (const suya of [true, false]) {
      document.body.innerHTML = '<main id="vivo"><div id="caja"></div></main>';
      armar.mockClear();
      await pintarAQuienGano(document.getElementById("caja") as HTMLElement, s, 0, null, () => true, () => suya);
      const dice = armar.mock.calls[0]?.[0] as { titular?: string; rotulo: string };
      expect([dice.titular, dice.rotulo]).toEqual(suya ? ["¡Ganaste!", "Ganaste"] : [undefined, "Ganó"]);
    }
    datos.mockReturnValue({});
    vi.restoreAllMocks();
  });

  it("sin dónde dibujarla lo dice, y no deja un lienzo vacío encima del nombre", async () => {
    const caja = document.createElement("div");
    document.body.append(caja);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(pintarAQuienGano(caja, s, 0, null, () => true)).rejects.toThrow(/lienzo/);
    expect(caja.querySelector("canvas")).toBeNull();
  });
});
