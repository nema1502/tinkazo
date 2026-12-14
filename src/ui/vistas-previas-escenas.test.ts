// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { montar } from "../games/previas/escenas";
import { SELECTOR } from "./recomendar";

let frames: Map<number, FrameRequestCallback>;
let commands: unknown[][];
let canvas: HTMLCanvasElement;
let next: number;

beforeEach(() => {
  frames = new Map();
  commands = [];
  next = 0;
  canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const context = new Proxy({}, {
    get: (_target, name) => (...args: unknown[]) => { commands.push([name, ...args]); },
    set: (_target, name, value) => { commands.push([name, value]); return true; },
  });
  // El doble registra órdenes de 2D: no implementa los otros contextos sobrecargados (WebGL y WebGPU).
  vi.spyOn(canvas, "getContext").mockImplementation((() => context) as unknown as typeof canvas.getContext);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { frames.set(++next, cb); return next; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  // La previa no tiene permiso para abrir audio, videos ni pedir recursos.
  vi.stubGlobal("Audio", vi.fn(() => { throw new Error("audio en una previa"); }));
  vi.stubGlobal("AudioContext", vi.fn(() => { throw new Error("audio en una previa"); }));
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("red en una escena"); }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
});

function frame(ms: number): void {
  const pending = [...frames.values()];
  frames.clear();
  for (const cb of pending) cb(ms);
}

it.each(SELECTOR.flatMap((game) => ["light", "dark"].map((theme) => ({ game, theme }))))(
  "$game dibuja movimiento propio en $theme, sin audio ni red, y suelta el reloj",
  ({ game, theme }) => {
    document.documentElement.dataset.theme = theme;
    const control = montar(game, canvas);
    expect(commands.length).toBeGreaterThan(20);
    const first = JSON.stringify(commands);
    commands = [];
    frame(0);
    commands = [];
    frame(250);
    expect(JSON.stringify(commands)).not.toBe(first);
    expect(commands.length).toBeGreaterThan(20);
    for (const command of commands) for (const v of command) if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    expect(frames.size).toBe(1);
    control.pausar();
    const paused = JSON.stringify(commands);
    frame(10_000);
    expect(JSON.stringify(commands)).toBe(paused);
    expect(frames.size).toBe(0);
    control.reanudar();
    control.reanudar();
    expect(frames.size).toBe(1);
    control.parar();
    control.parar();
    control.reanudar();
    expect(frames.size).toBe(0);
    expect(Audio).not.toHaveBeenCalled();
    expect(AudioContext).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  },
);

it("cada juego dibuja una escena distinta, no una captura que se mueve", () => {
  const scenes = new Set<string>();
  for (const game of SELECTOR) {
    commands = [];
    const control = montar(game, canvas);
    scenes.add(JSON.stringify(commands));
    control.parar();
  }
  expect(scenes.size).toBe(SELECTOR.length);
});

it("sin canvas 2D o con un juego desconocido rechaza el montaje para conservar la captura", () => {
  expect(() => montar("fantasma", canvas)).toThrow();
  vi.mocked(canvas.getContext).mockReturnValue(null);
  expect(() => montar("race", canvas)).toThrow();
  expect(frames.size).toBe(0);
});

it("los juegos que salieron del selector ya no traen escena", () => {
  for (const game of ["chovena", "teleferico", "oruro"]) expect(() => montar(game, canvas), game).toThrow();
});

it("dibuja como mucho unos treinta cuadros por segundo, aunque la pantalla pida sesenta", () => {
  const control = montar("race", canvas);
  frame(0);
  commands = [];
  frame(16.7);
  expect(commands, "a 16,7 ms del anterior no dibuja").toHaveLength(0);
  expect(frames.size, "pero sigue pidiendo el cuadro siguiente").toBe(1);
  frame(33.4);
  expect(commands.length).toBeGreaterThan(20);
  control.parar();
});

it("el tema se lee al montar y cuando cambia, no en cada cuadro, y parar suelta la escucha", async () => {
  const preguntas = vi.fn(() => ({ matches: false }));
  vi.stubGlobal("matchMedia", preguntas);
  document.documentElement.dataset.theme = "light";
  const control = montar("wheel", canvas);
  for (let ms = 0; ms <= 1_000; ms += 33.4) frame(ms);
  expect(preguntas).toHaveBeenCalledTimes(1);
  const fondo = (): unknown[] => commands.filter(([name, value]) => name === "fillStyle" && (value === "#fff4df" || value === "#222b32")).map(([, value]) => value);
  expect(fondo().at(-1)).toBe("#fff4df");
  // Cambia el tema con la escena pausada: se repinta enseguida, sin esperar al cuadro siguiente.
  control.pausar();
  commands = [];
  document.documentElement.dataset.theme = "dark";
  await new Promise((r) => setTimeout(r, 0));
  expect(fondo()).toEqual(["#222b32"]);
  expect(preguntas).toHaveBeenCalledTimes(1);
  control.parar();
  commands = [];
  document.documentElement.dataset.theme = "light";
  await new Promise((r) => setTimeout(r, 0));
  expect(commands, "parada no escucha más el tema").toHaveLength(0);
});

it("cada apertura arranca distinta por un contador, sin Math.random", () => {
  const azar = vi.spyOn(Math, "random");
  const first = (): string => {
    commands = [];
    const control = montar("wheel", canvas);
    const drawn = JSON.stringify(commands);
    control.parar();
    return drawn;
  };
  expect(first()).not.toBe(first());
  for (const game of SELECTOR) {
    const control = montar(game, canvas);
    for (let ms = 0; ms <= 8_000; ms += 40) frame(ms);
    control.parar();
  }
  expect(azar).not.toHaveBeenCalled();
});
