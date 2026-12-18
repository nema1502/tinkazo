// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * El resultado en grande con varios ganadores, en un celular: el logo va arriba a la izquierda con su Hecho con, y se mide
 * con el lugar del celular (medido a 390 de ancho), no achicado desde 1920. Achicado desde 1920 un cuadrado quedaba de
 * 24 px y Hecho con Tinkazo, con su piso de 14 px y dos renglones, salía más grande que el logo.
 */

vi.mock("../enlace-corto", () => ({ acortar: async () => null, enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
const h = vi.hoisted(() => ({ lugares: [] as string[] }));
vi.mock("./logo-sorteo", () => ({
  piezaEnGrande: (lugar: string) => {
    h.lugares.push(lugar);
    const p = document.createElement("span") as HTMLElement & { medir?: () => void };
    p.className = "logo-pieza logo-sala";
    p.medir = () => undefined;
    return p;
  },
  hechoConTinkazo: () => document.createElement("span"),
}));

const ancho = (w: number, alto: number): void => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: alto });
};

async function abrir(ganadores: number[]): Promise<void> {
  vi.resetModules();
  h.lugares = [];
  document.body.innerHTML = "";
  const { app } = await import("../state");
  app.frozen = { names: ["Ana", "Beto", "Nora", "Luz"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Termo", round: 1 } as never;
  app.drawn = { beacon: { round: 1, randomness: "00".repeat(32), signature: "" }, winners: ganadores } as never;
  const { mostrarResultado } = await import("./pantalla");
  await mostrarResultado("https://tinkazo.app/v#x");
}

afterEach(() => ancho(1024, 768));

describe("el logo del resultado con varios ganadores", () => {
  for (const [w, alto] of [
    [390, 844],
    [320, 568],
  ] as const) {
    it(`a ${w} de ancho usa el lugar del celular`, async () => {
      ancho(w, alto);
      await abrir([0, 1, 2]);
      expect(h.lugares).toEqual(["ganoCel"]);
    });
  }

  it("en una pantalla ancha, el de 1920", async () => {
    ancho(1920, 1080);
    await abrir([0, 1, 2]);
    expect(h.lugares).toEqual(["gano"]);
  });

  it("con el lugar del celular el cuadrado mide más del doble del piso de Hecho con", async () => {
    const { LUGARES } = await import("../logo-lugares");
    for (const [w, alto] of [
      [390, 844],
      [320, 568],
    ] as const) {
      ancho(w, alto);
      const { escalaDe } = await import("./logo-pieza");
      expect(LUGARES.ganoCel.alto * escalaDe("ganoCel")).toBeGreaterThan(2 * 14);
      // Achicado desde 1920 no llegaba.
      expect(LUGARES.gano.alto * escalaDe("gano")).toBeLessThan(2 * 14);
    }
  });
});
