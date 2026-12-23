// @vitest-environment jsdom
import { Container, Texture } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** El estadio, de mentira: anota lo que dice el relator y deja correr el show de a un cuadro. */
const h = vi.hoisted(() => ({ dichos: [] as string[], cuadro: (_dt: number, _ahora: number): void => undefined, saltar: (): void => undefined, estadio: null as unknown }));
vi.mock("./stage", async (de) => ({
  ...(await de<object>()),
  mountPixi: async (_b: unknown, _d: unknown, saltar: () => void) => {
    h.saltar = saltar;
    return h.estadio;
  },
}));
vi.mock("../../sound", async (de) => ({ ...(await de<object>()), beep: () => undefined, fanfare: () => undefined }));

import type { Beacon } from "../../state";
import { winnersLabel } from "../overlay";
import { Camera } from "./camera";
import { pinataPixi } from "./pinata";

const texto = (): Container => Object.assign(new Container(), { text: "", anchor: { set: () => undefined }, style: {} });
function estadio(semilla: number): unknown {
  let x = semilla;
  const nada = (): void => undefined;
  const palabra = { decir: nada, viva: () => false, cuadro: nada, caja: () => null };
  return {
    rng: () => (x = (x * 16807) % 2147483647) / 2147483647,
    cam: new Camera(), dark: true, bg: new Container(), scene: new Container(), hud: new Container(), palabra,
    sw: () => 1280, sh: () => 720, u: () => 1, portrait: () => false, top: () => 60, bottom: () => 60, color: () => 0xe93d9c,
    text: texto, chip: () => new Container(), face: () => Texture.EMPTY, crown: () => ({ at: nada }),
    mark: nada, decisivoEn: nada, breath: nada, despejarGanador: nada, cleanup: nada, onResize: nada, ganadorEn: nada,
    say: (s: string) => void h.dichos.push(s),
    run: (f: typeof h.cuadro) => void (h.cuadro = f),
  };
}
const NOMBRES = ["Ana", "Beto", "Nora", "Ana Flores", "Beto Rojas", "Nora Salazar", "Ana Quispe", "Beto Cruz"];
let ahora = 0;
const corre = (segundos: number): void => {
  for (let t = 0; t < segundos; t += 0.05) h.cuadro(0.05, (ahora += 50));
};

beforeEach(() => {
  h.dichos = [];
  ahora = 0;
  // Las letras del piso se miden con un lienzo, que acá no hay: alcanza con que no frene.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

describe("saltar la piñata", () => {
  // Al principio, mientras le dan vueltas, con los palos en marcha y cerca del final, con uno y con varios que salen.
  it.each([[0, [2]], [0.5, [2]], [2, [2]], [4, [2]], [7, [2]], [4, [2, 5]]] as const)("a los %s segundos, lo último que se dice es quién ganó", async (cuando, ganan) => {
    for (const semilla of [7, 11, 23, 42]) {
      h.estadio = estadio(semilla);
      h.dichos = [];
      await pinataPixi(NOMBRES, ganan, { randomness: "ab".repeat(32) } as unknown as Beacon, () => undefined);
      corre(cuando);
      h.dichos = [];
      h.saltar();
      corre(2);
      expect(h.dichos, `semilla ${semilla}`).toHaveLength(1);
      expect(h.dichos[0]).toContain(`${winnersLabel(NOMBRES, ganan)}!`);
    }
  });
});
