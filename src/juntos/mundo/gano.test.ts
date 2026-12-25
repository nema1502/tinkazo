// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Mandar mi foto: la ventana baja recién con el toque, y puede llegar cuando ya sale otro sorteo. */
const abre = vi.hoisted(() => vi.fn());
vi.mock("../../ui/compartir", () => ({ abrirSorteo: abre }));
vi.mock("../../ui/show/show", () => ({ gentioDe: () => ({ persona: (n: string) => n }), datosDeGano: () => ({}), medirTexto: () => 0, munecosDelFinal: () => ({ gana: null, dorados: null, llegaron: new Map(), gente: () => null }), traerLosDelFinal: async () => undefined, DORADO: 1 }));
const armar = vi.hoisted(() => vi.fn((_d: object) => ({})));
vi.mock("../../ui/show/escena", () => ({ armarEscena: armar, pintarGano: () => undefined }));
vi.mock("../../ui/show/ganaron", () => ({}));

import { app } from "../../state";
import { listaDeTexto, mandarMiFoto, pintarAQuienGano, type LoQueSalio } from "./gano";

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

describe("todos los que salieron, en el celular", () => {
  it("van como en la pantalla grande: con todos en un juego, el premio 1 primero, y si no, como siempre", () => {
    const poner = (enUnJuego: boolean): void => void (app.frozen = { enUnJuego } as unknown as typeof app.frozen);
    poner(true);
    const dice = (premio: string, vistos = [0, 1, 2]): (string | null)[] => [...listaDeTexto({ nombres: ["Ana Quispe", "Beto Rojas", "Nora Flores"], ganadores: [1, 2, 0], vistos, recien: null, total: 3, turnos: false, premio }, null).children].map((li) => li.textContent);
    try {
      // En lo sellado el premio 1 ocupa el último lugar (`orden-de-premios.ts`).
      const tres = "1.er premio: Termo, 2.º premio: Polera, 3.er premio: Bici";
      expect(dice(tres)).toEqual(["Ana Quispe Bici", "Nora Flores Polera", "Beto Rojas Termo"]);
      expect(dice("Termo")).toEqual(["Beto Rojas Termo", "Nora Flores Termo", "Ana Quispe Termo"]);
      poner(false);
      expect(dice(tres)).toEqual(["Beto Rojas Termo", "Nora Flores Polera", "Ana Quispe Bici"]);
    } finally {
      app.frozen = null;
    }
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

  it("sin dónde dibujarla lo dice, y no deja un lienzo vacío encima del nombre", async () => {
    const caja = document.createElement("div");
    document.body.append(caja);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    await expect(pintarAQuienGano(caja, s, 0, null, () => true)).rejects.toThrow(/lienzo/);
    expect(caja.querySelector("canvas")).toBeNull();
  });
});
