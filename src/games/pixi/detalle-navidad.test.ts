// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import type { Beacon, Game } from "../../state";
import { playPixi } from "./index";
import { llevaGuirnalda } from "./detalle-navidad";

const lanzamiento = vi.hoisted(() => vi.fn((_n: string[], _w: readonly number[], _b: Beacon, done: () => void) => done()));
vi.mock("../../sound", () => ({ sonidoDelJuego: vi.fn() }));
vi.mock("../engine", () => ({ usa3D: () => true }));
vi.mock("./stage", () => ({ warmPixi: async () => "" }));
vi.mock("../tres/registro", () => ({ lanzador3D: () => lanzamiento }));
vi.mock("../llamas/carrera", () => ({ carreraPixi3D: () => lanzamiento }));
vi.mock("../llamas/carrera-3d", () => ({ crearVista3D: vi.fn() }));

async function lanzar(game: Game, query: string, premios = 1) {
  history.replaceState(null, "", `/${query}`);
  const done = vi.fn();
  const names = Array.from({ length: 15 }, (_, i) => `Persona ${i}`);
  const winners = names.slice(0, premios).map((_, i) => i);
  const beacon = { round: 32254977, randomness: "", signature: "" };
  expect(await playPixi(game, names, winners, beacon, done)).toBe(true);
  expect(done).toHaveBeenCalledOnce();
  const callback = lanzamiento.mock.calls.at(-1)![3];
  expect(llevaGuirnalda(done)).toBe(false);
  if (!llevaGuirnalda(callback)) expect(callback).toBe(done);
  return llevaGuirnalda(callback);
}

const juegos = ["sapo", "trompo", "pinata", "guajojo", "toborochi", "chovena", "teleferico", "oruro"] as const;

it.each(juegos)("%s solo lleva guirnalda en la vista previa explícita", async (game) => {
  expect(await lanzar(game, "?temporada=navidad")).toBe(true);
  expect(await lanzar(game, "")).toBe(false);
  expect(await lanzar(game, "?temporada=ninguna")).toBe(false);
});

it.each(["race", "wheel", "tombola", "luz", "quien"] as const)("no decora %s", async (game) => {
  expect(await lanzar(game, "?temporada=navidad")).toBe(false);
});

it("no decora la carrera que reemplaza al sapo con más de doce premios", async () => {
  expect(await lanzar("sapo", "?temporada=navidad", 13)).toBe(false);
});
