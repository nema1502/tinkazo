// @vitest-environment jsdom
import { Container, Graphics } from "pixi.js";
import { expect, it, vi } from "vitest";
import { beep, fanfare, hum, note } from "../../sound";
import type { Beacon } from "../../state";
import type { EntradaTrompo } from "../tres/trompo-3d";
import { trompoPixi } from "./trompo";

const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown> };
});
vi.mock("./stage", () => ({
  mountPixi: async () => casa.estadio, medidasContador: () => ({ fuente: 20, alto: 30, aire: 20 }), contorno: () => ({}), hash: (i: number, k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1,
  CREAM: 0xfff6d8, INK: 0x221a33, MONO: "monospace", YELLOW: 0xffc629,
}));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn() }));
vi.mock("../../sound", async (original) => ({ ...await original<typeof import("../../sound")>(), beep: vi.fn(), beepFor: vi.fn(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn() }));
vi.mock("./nino", () => ({ exponerNino: vi.fn() }));

it("se oye la nota de 659 Hz y el acorde llega con el cartel, sin adelantarse al dibujo del 3D", async () => {
  const nada = (): void => undefined;
  let semilla = 7, tic: (dt: number, ahora: number) => void = nada, termino = false;
  const texto = (): Graphics => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: { set: nada, x: 0, y: 0 } });
  const cam = { zoom: 1, cut: nada, lookAt: nada, update: nada, apply: nada, proteger: nada, golpe: () => 0, punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }) };
  const dibujo = vi.fn(), cartel = vi.fn();
  casa.estadio = {
    rng: () => (semilla = (semilla * 16807) % 2147483647) / 2147483647, cam, scene: new Container(), bg: new Container(), hud: new Container(), tags: nada, batch: () => [], dark: true, view: document.createElement("canvas"),
    sw: () => 1366, sh: () => 768, u: () => 1, top: () => 0, bottom: () => 50, portrait: () => false, placaBajo: () => 80, cartelBajo: () => null, piso: () => 700, deQuienesGanan: new Container(),
    text: texto, chip: texto, color: () => 0xe93d9c,
    mark: nada, say: nada, crown: () => ({ at: cartel, enfocar: nada }), onResize: nada, onCleanup: nada, cleanup: () => void (termino = true), decisivoEn: nada,
    palabra: { decir: nada, cuadro: nada, viva: () => false, caja: () => null }, breath: nada, ganadorEn: nada, run: (f: typeof tic) => void (tic = f),
  };
  const vista = { frame(e: EntradaTrompo) { if (e.golpe >= 0) dibujo(); }, destruir: nada, pantallaDe: () => null };
  await trompoPixi(["Ana", "Sol"], [1], { round: 1, randomness: "ab".repeat(32), signature: "" } as Beacon, nada, () => vista);
  for (let i = 1; i <= 4000 && !termino; i++) tic(1 / 60, i * 1000 / 60);
  expect(termino).toBe(true);
  expect(hum).toHaveBeenCalledTimes(1);
  expect.soft(hum).toHaveBeenCalledWith(note(12), 0.25, 0.02, 0.04);
  expect(beep).toHaveBeenCalledWith(note(0), 0.7, "sine", 0.09);
  expect(beep).toHaveBeenCalledWith(note(5), 0.6, "sawtooth", 0.04);
  expect(fanfare).toHaveBeenCalledTimes(1);
  expect(hum).toHaveBeenCalledBefore(dibujo);
  expect(dibujo).toHaveBeenCalledBefore(vi.mocked(fanfare));
  expect(fanfare).toHaveBeenCalledBefore(cartel);
});
