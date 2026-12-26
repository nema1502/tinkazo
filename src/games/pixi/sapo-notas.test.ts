// @vitest-environment jsdom
import { Container, Graphics } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { beep, fanfare } from "../../sound";
import type { Beacon } from "../../state";
import { sapoPixi } from "./sapo";

type Tic = (dt: number, ahora: number) => void;
const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown>, saltar: (): void => undefined, tic: (() => undefined) as Tic };
});
vi.mock("./stage", async (original) => ({ ...await original<typeof import("./stage")>(), mountPixi: async (_b: unknown, _d: unknown, saltar: () => void) => { casa.saltar = saltar; return casa.estadio; } }));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn() }));
vi.mock("../../sound", async (original) => ({ ...await original<typeof import("../../sound")>(), beep: vi.fn(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn() }));
vi.mock("./nino", () => ({ exponerNino: vi.fn() }));

const nada = (): void => undefined;
/** Las notas de la cuenta, mientras los nombres vuelan a sus agujeros. */
const delVuelo = (): number => vi.mocked(beep).mock.calls.filter(([, dura, onda]) => dura === 0.04 && onda === "square").length;
/** Un cuadro, y cuántas notas del vuelo sonaron en él. */
const cuadro = (dt: number): number => { const antes = delVuelo(); casa.tic(dt, 0); return delVuelo() - antes; };

beforeEach(async () => {
  vi.mocked(beep).mockClear();
  vi.mocked(fanfare).mockClear();
  let semilla = 7;
  const texto = (): Graphics => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: { set: nada, x: 0, y: 0 } });
  const cam = { zoom: 1, x: 0, y: 0, noBlur: nada, tension: nada, cut: nada, lookAt: nada, update: nada, apply: nada, proteger: nada, golpe: () => 0, punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }) };
  casa.estadio = {
    rng: () => (semilla = (semilla * 16807) % 2147483647) / 2147483647, cam, scene: new Container(), bg: new Container(), hud: new Container(), dark: true, view: document.createElement("canvas"),
    sw: () => 1366, sh: () => 768, u: () => 1, top: () => 0, bottom: () => 50, portrait: () => false, placaBajo: () => 80, cartelBajo: () => null, piso: () => 700, deQuienesGanan: new Container(),
    text: texto, chip: texto, color: () => 0xe93d9c, ellipse: nada, batch: () => [], tags: nada, avisa: nada, clear: 0, despejarGanador: nada,
    mark: nada, say: nada, crown: () => ({ at: nada, enfocar: nada }), onResize: nada, onCleanup: nada, cleanup: nada, decisivoEn: nada,
    palabra: { decir: nada, cuadro: nada, viva: () => false, caja: () => null }, breath: nada, ganadorEn: nada, run: (f: Tic) => void (casa.tic = f),
  };
  await sapoPixi(["Ana", "Sol", "Beto"], [1], { round: 1, randomness: "ab".repeat(32), signature: "" } as Beacon, nada);
});

describe("las notas del vuelo del sapo", () => {
  it("suenan las cinco, de a una", () => {
    const porCuadro = Array.from({ length: 180 }, () => cuadro(1 / 60));
    expect(delVuelo()).toBe(5);
    expect(Math.max(...porCuadro)).toBe(1);
  });

  it("al saltar el juego, las que faltaban no suenan encima de quien ganó", () => {
    cuadro(0.5);
    casa.saltar();
    expect(fanfare).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 60; i++) cuadro(1 / 60);
    expect(delVuelo()).toBe(0);
  });

  it("si la pestaña vuelve después de un rato, no suenan todas juntas", () => {
    cuadro(0.5);
    expect(cuadro(1.55)).toBeLessThanOrEqual(1);
    expect(cuadro(30)).toBe(0);
  });
});
