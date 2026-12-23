import { Container } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EstadioEtiquetas } from "../tres/etiquetas-pixi";
import type { Cabeza } from "./wheel-nombres";

/** Los cartelitos de la ruleta en 3D: a quién se nombra, dónde, y que buscar lugar no cueste en cada cuadro. */

const buscar = vi.hoisted(() => vi.fn());
vi.hoisted(() => vi.stubGlobal("location", { search: "" }));
vi.mock("./wheel-nombres", async (de) => {
  const real = await de<typeof import("./wheel-nombres")>();
  buscar.mockImplementation(real.lugarDelCartelito);
  return { ...real, lugarDelCartelito: buscar };
});
const { CartelitosDeLaRuleta } = await import("./wheel-cartelitos");

const estadio = (): { S: EstadioEtiquetas; fichas: Container[] } => {
  const stage = new Container(), hud = new Container(), fichas: Container[] = [];
  stage.addChild(new Container(), hud);
  const chip = (): Container => {
    const c = new Container();
    Object.defineProperties(c, { width: { value: 120 }, height: { value: 30 } });
    fichas.push(c);
    return c;
  };
  return { fichas, S: { app: { stage }, hud, chip, u: () => 1, sw: () => 1000, sh: () => 700, top: () => 80, bottom: () => 100 } as unknown as EstadioEtiquetas };
};
const ANA = { id: 0, nombre: "Ana", entero: "Ana" }, cabeza = (x: number, y: number, alto = 100): Cabeza => ({ x, y, alto });
const tapado = [{ x0: 0, y0: 0, x1: 1000, y1: 700 }];

describe("los cartelitos de la ruleta", () => {
  beforeEach(() => void buscar.mockClear());

  it("las caras de los demás se cuidan aparte de lo que no se tapa: el cartelito de una no queda donde se lee como de otra", () => {
    const { S } = estadio();
    new CartelitosDeLaRuleta(S).poner([ANA], new Map([[0, cabeza(500, 300)], [1, cabeza(560, 300)]]), []);
    expect(buscar.mock.calls[0]?.[0]).toMatchObject({ caras: [{ x0: 540, x1: 580 }], ocupado: [] });
  });

  it("si no hay lugar no vuelve a buscar en cada cuadro, y sí cuando la persona se movió o pasó un rato", () => {
    const { S, fichas } = estadio(), c = new CartelitosDeLaRuleta(S);
    for (let i = 0; i < 12; i++) c.poner([ANA], new Map([[0, cabeza(500, 300)]]), tapado);
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(fichas[0]?.visible).toBe(false);
    c.poner([ANA], new Map([[0, cabeza(520, 300)]]), tapado);
    expect(buscar).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 13; i++) c.poner([ANA], new Map([[0, cabeza(520, 300)]]), []);
    expect(buscar).toHaveBeenCalledTimes(3);
    expect(fichas[0]?.visible).toBe(true);
    // Cuando la luz pasa a otra y vuelve, busca de una.
    c.poner([], new Map(), []);
    c.poner([ANA], new Map([[0, cabeza(520, 300)]]), []);
    expect(buscar).toHaveBeenCalledTimes(4);
  });
});
