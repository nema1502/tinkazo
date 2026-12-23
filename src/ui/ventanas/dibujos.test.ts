// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";

/** La gente de las ventanas es el muñeco de cada quien (#773): primero su figura, y su retrato la cambia. */
const pedidos = vi.hoisted((): { quien: string; op: Record<string, unknown> }[] => []);
vi.mock("../../personajes/retrato", () => ({
  retratoListo: () => null,
  retratoDeLaLista: () => null,
  hayRetratos: () => true,
  cuandoSePuede: () => undefined,
  pedirRetratos: async ([quien]: string[], op: Record<string, unknown> = {}) => {
    pedidos.push({ quien: quien ?? "", op });
    return [Object.assign(document.createElement("canvas"), { width: 256, height: 256 })];
  },
}));
const { alguien, carita, ponerMunecos } = await import("./dibujos");
const ana = clave("Ana Quispe");

beforeEach(() => {
  pedidos.length = 0;
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  document.documentElement.dataset.mov = "apagado";
});

describe("quien está en una ventana", () => {
  it("saluda con su muñeco, y con algo en alto levanta las manos sin perder lo que sostiene", async () => {
    document.body.innerHTML = alguien(ana) + alguien(ana, { cosa: "<b>llave</b>" });
    expect(document.querySelectorAll("svg.fig")).toHaveLength(2);
    ponerMunecos(document.body);
    await vi.waitFor(() => expect(document.querySelectorAll("canvas.fig")).toHaveLength(2));
    expect(pedidos.map(({ quien, op }) => [quien, op.vista, op.pose, op.oro])).toEqual([[ana, "entero", "saluda", false], [ana, "entero", "gana", false]]);
    expect(document.querySelector(".vn-lleva b")?.textContent).toBe("llave");
    expect(document.querySelector("svg.fig")).toBeNull();
  });

  it("el dorado es solo de quien ganó", async () => {
    document.body.innerHTML = alguien(ana, { cosa: "<b></b>", oro: true });
    ponerMunecos(document.body, true);
    await vi.waitFor(() => expect(document.querySelector("canvas.fig")).not.toBeNull());
    expect(pedidos[0]?.op).toMatchObject({ oro: true, ya: true });
  });

  it("la cara del botón de la cuenta y de la lista también es la suya", async () => {
    const cara = carita(ana);
    expect(cara.querySelector("svg.fig")).not.toBeNull();
    await vi.waitFor(() => expect(cara.querySelector("canvas.fig")).not.toBeNull());
  });
});
