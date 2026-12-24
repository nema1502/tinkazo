// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Mandar mi foto: la ventana baja recién con el toque, y puede llegar cuando ya sale otro sorteo. */
const abre = vi.hoisted(() => vi.fn());
vi.mock("../../ui/compartir", () => ({ abrirSorteo: abre }));
vi.mock("../../ui/show/show", () => ({ gentioDe: () => ({ persona: (n: string) => n }), datosDeGano: () => ({}), medirTexto: () => 0, munecosDelFinal: () => ({ gana: null, dorados: null, llegaron: new Map(), gente: () => null }), traerLosDelFinal: async () => undefined, DORADO: 1 }));
vi.mock("../../ui/show/escena", () => ({ armarEscena: () => ({}), pintarGano: () => undefined }));
vi.mock("../../ui/show/ganaron", () => ({}));

import { mandarMiFoto, pintarAQuienGano, type LoQueSalio } from "./gano";

const s: LoQueSalio = { nombres: ["Ana Quispe", "Beto Rojas"], ganadores: [0], vistos: [0], recien: 0, total: 2, turnos: false, premio: "Bici" };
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

  it("sin dónde dibujarla lo dice, y no deja un lienzo vacío encima del nombre", async () => {
    const caja = document.createElement("div");
    document.body.append(caja);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(pintarAQuienGano(caja, s, 0, null, () => true)).rejects.toThrow(/lienzo/);
    expect(caja.querySelector("canvas")).toBeNull();
  });
});
