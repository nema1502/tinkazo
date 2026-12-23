import { describe, expect, it, vi } from "vitest";
import { bolillasPixi, bolillasPixi3D } from "./bolillas";
import { pedirHorario, tomarHorario } from "../en-hora";
import type { Lanzador } from "./kit";

// Sustituimos el montaje, no la decisión del lanzador sobre qué hacer con los premios.
const jugar = vi.hoisted(() => vi.fn<Lanzador>());
vi.mock("./kit", () => ({ crearJuego: () => jugar, INK: 0, CREAM: 0, CHIP_SCALE: 1.6 }));
vi.mock("./kit/anfitrion", () => ({ anfitrionTinkazo: {} }));
vi.mock("../overlay", () => ({}));
vi.mock("./stage", () => ({ mountPixi: vi.fn() }));
vi.mock("../../state", () => ({ auditaCon: () => false }));
vi.mock("../../sound", () => ({ isMuted: () => true }));
vi.mock("../tres/enchufe", () => ({}));
vi.mock("pixi.js", () => ({}));

const baliza = { round: 1, randomness: "ab".repeat(32), signature: "" };
const motores = [bolillasPixi, bolillasPixi3D(() => null)];

describe.each(motores.map((lanzar, i) => ({ lanzar, motor: i ? "3D" : "2D" })))("Bolillas $motor", ({ lanzar }) => {
  it("filtra antes de contar los lugares y de elegir el primer premio", async () => {
    const nombres = Array.from({ length: 18 }, (_, i) => `Persona ${i + 1}`);
    const premios = Array.from({ length: 11 }, (_, i) => 17 - i);
    const listo = vi.fn();
    jugar.mockReset().mockResolvedValue(undefined);
    // Un puesto repetido cuenta una sola vez: con dos veces el mismo premio, once siguen siendo once.
    await lanzar(nombres, Object.freeze([-1, ...premios, 18, 2.5, 17]), baliza, listo);
    expect(jugar).toHaveBeenCalledExactlyOnceWith(nombres, premios, baliza, listo);
    expect(listo).not.toHaveBeenCalled();
  });

  it("sin ganador válido cierra una vez sin montar la escena", async () => {
    const listo = vi.fn();
    jugar.mockReset().mockResolvedValue(undefined);
    await lanzar(["A", "B"], [-1, 2, NaN], baliza, listo);
    expect(jugar).not.toHaveBeenCalled();
    expect(listo).toHaveBeenCalledTimes(1);
  });

  it.each([
    [18, 11, true],
    [18, 12, false],
    [18, 13, false],
    [11, 11, true],
    [12, 12, false],
    [13, 13, false],
    [200, 150, false],
    [200, 200, false],
    [300, 300, false],
  ] as const)("con %i personas y %i premios, solo monta si caben los premios y la rival", async (n, cantidad, cabe) => {
    const nombres = Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);
    const premios = Array.from({ length: cantidad }, (_, i) => n - 1 - i);
    const ganadores = Object.freeze([...premios]);
    const listo = vi.fn();
    jugar.mockReset().mockResolvedValue(undefined);
    if (!cabe) pedirHorario({ inicio: 100 });
    await lanzar(nombres, ganadores, baliza, listo);
    expect(ganadores).toEqual(premios);
    if (cabe) {
      expect(jugar).toHaveBeenCalledExactlyOnceWith(nombres, premios, baliza, listo);
      expect(listo).not.toHaveBeenCalled();
    } else {
      expect(jugar).not.toHaveBeenCalled();
      expect(listo).toHaveBeenCalledTimes(1);
      expect(tomarHorario()).toBeNull();
    }
  });
});
