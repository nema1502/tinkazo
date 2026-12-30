// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import type { Revision } from "../protocol/verificacion";
import { lugarDelShow } from "../state";
import { reproducir } from "./reproducir-show";

const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: vi.fn() }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({ playPixi: motor.pixi }));
vi.mock("../games/mundo", () => ({ mundoShow: motor.mundo }));

it("repite por premio con la semilla comprobada, las medallas de la rueda y las exclusiones del resto", async () => {
  const boton = document.createElement("button");
  document.body.append(boton);
  const nombres = ["Ana", "Beto", "Ana", "Dani"];
  const r = { nombres, ganadores: [3, 0, 2], ronda: 42, firma: "ab".repeat(48), semilla: "cd".repeat(32) } as Revision;
  const beacon = { round: 42, signature: r.firma, randomness: r.semilla };
  const jugados: unknown[] = [];
  motor.pixi.mockImplementation((g, n, w, b, fin) => {
    expect(document.querySelector(".st-brand")?.textContent).toBe("Repetición");
    if (g === "trompo") return false;
    jugados.push([g, n, w, b, lugarDelShow()?.anteriores]);
    fin();
    return true;
  });
  motor.mundo.mockImplementation((g, n, w, b, fin) => {
    jugados.push([g, n, w, b, lugarDelShow()?.anteriores]);
    fin();
  });
  await reproducir(r, [
    { juego: "race", puestos: [2] },
    { juego: "wheel", puestos: [1] },
    { juego: "trompo", puestos: [0] },
  ], boton);
  expect(jugados).toEqual([
    ["race", nombres, [2], beacon, []],
    ["wheel", nombres, [0], beacon, [2]],
    ["trompo", ["Beto", "Dani"], [1], beacon, [2, 0]],
  ]);
  expect(lugarDelShow()).toBeNull();
  expect(document.querySelector("#stadium")).toBeNull();
  expect(document.querySelector("#sec-draw")).toBeNull();
});
