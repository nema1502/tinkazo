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
    expect(buscar.mock.calls[0]?.[0]).toMatchObject({ caras: [{ x0: 540, x1: 580 }], ocupado: [{ x0: 538, x1: 582, y0: 294 }] });
  });

  it("con lugar va arriba de su dueña y no pisa ni el gorro ni el cuerpo de nadie, y con la gente muy junta sale igual, sin tapar caras", () => {
    const { S, fichas } = estadio(), c = new CartelitosDeLaRuleta(S);
    // Ana, atrás. Adelante, dos personas a los costados, con la cabeza a la altura de su pecho.
    c.poner([ANA], new Map([[0, cabeza(500, 300)], [1, cabeza(450, 350)], [2, cabeza(550, 350)]]), []);
    const f = fichas[0] as Container;
    expect([f.visible, f.position.x]).toEqual([true, 440]);
    expect(f.position.y + 15).toBeLessThanOrEqual(310);
    expect(buscar).toHaveBeenCalledTimes(1);
    // Otra fila atrás, pegada: arriba de Ana hay cuerpos, y el nombre va entre las caras.
    const juntas = estadio(), d = new CartelitosDeLaRuleta(juntas.S), gente = new Map([[0, cabeza(500, 300)], ...[-2, -1, 0, 1, 2].map((k, i): [number, Cabeza] => [i + 1, cabeza(500 + 60 * k, 215)]), ...[-2, -1, 1, 2].map((k, i): [number, Cabeza] => [i + 6, cabeza(500 + 60 * k, 300)]), ...[-2, -1, 0, 1, 2].map((k, i): [number, Cabeza] => [i + 10, cabeza(500 + 60 * k, 385)])]);
    d.poner([ANA], gente, []);
    expect(buscar).toHaveBeenCalledTimes(4);
    const g = juntas.fichas[0] as Container;
    expect(g.visible).toBe(true);
    for (const [, q] of gente) expect(g.position.y + 15 <= q.y + 7 || g.position.y - 15 >= q.y + 42 || g.position.x + 120 <= q.x - 20 || g.position.x >= q.x + 20).toBe(true);
    // Mientras se lo vea no cambia de regla, así no salta.
    d.poner([ANA], gente, []);
    expect(buscar).toHaveBeenCalledTimes(5);
  });

  it("cuando la rueda se queda, el nombre que no entraba grande crece aunque pise un cuerpo, nunca una cara", () => {
    const { S, fichas } = estadio(), c = new CartelitosDeLaRuleta(S);
    const gente = new Map([[0, cabeza(500, 300)], ...[-2, -1, 0, 1, 2].map((k, i): [number, Cabeza] => [i + 1, cabeza(500 + 60 * k, 215)]), ...[-2, -1, 1, 2].map((k, i): [number, Cabeza] => [i + 6, cabeza(500 + 60 * k, 300)]), ...[-2, -1, 0, 1, 2].map((k, i): [number, Cabeza] => [i + 10, cabeza(500 + 60 * k, 385)])]);
    c.poner([ANA], gente, []);
    const f = fichas[0] as Container;
    expect(f.scale.x).toBeLessThan(1);
    c.poner([ANA], gente, [], true);
    expect([f.visible, f.scale.x]).toEqual([true, 1]);
    for (const [, q] of gente) expect(f.position.y + 15 <= q.y + 7 || f.position.y - 15 >= q.y + 42 || f.position.x + 120 <= q.x - 20 || f.position.x >= q.x + 20).toBe(true);
    // Y se queda así: no vuelve a probar en cada cuadro.
    c.poner([ANA], gente, [], true);
    expect(f.scale.x).toBe(1);
  });

  it("si el nombre grande deja de entrar cuando se mueve la cámara, va del tamaño de siempre y no desaparece", () => {
    const { S, fichas } = estadio(), c = new CartelitosDeLaRuleta(S), sola = new Map([[0, cabeza(500, 300)]]);
    c.poner([ANA], sola, [], true);
    const f = fichas[0] as Container;
    expect([f.visible, f.scale.x]).toEqual([true, 1]);
    // Al grande no le queda lugar, y al chico sí.
    const real = buscar.getMockImplementation() as (o: unknown) => unknown;
    buscar.mockImplementation((o: unknown) => (f.scale.x === 1 ? null : real(o)));
    c.poner([ANA], sola, [], true);
    buscar.mockImplementation(real);
    expect(f.visible).toBe(true);
    expect(f.scale.x).toBeLessThan(1);
  });

  it("si no hay lugar no vuelve a buscar en cada cuadro, y sí cuando la persona se movió o pasó un rato", () => {
    const { S, fichas } = estadio(), c = new CartelitosDeLaRuleta(S);
    for (let i = 0; i < 12; i++) c.poner([ANA], new Map([[0, cabeza(500, 300)]]), tapado);
    expect(buscar).toHaveBeenCalledTimes(3);
    // Primero grande y, como no entra, del tamaño de siempre.
    expect(fichas[0]?.visible).toBe(false);
    expect(fichas[0]?.scale.x).toBeLessThan(1);
    c.poner([ANA], new Map([[0, cabeza(520, 300)]]), tapado);
    expect(buscar).toHaveBeenCalledTimes(5);
    for (let i = 0; i < 13; i++) c.poner([ANA], new Map([[0, cabeza(520, 300)]]), []);
    expect(buscar).toHaveBeenCalledTimes(6);
    expect(fichas[0]?.visible).toBe(true);
    // Cuando la luz pasa a otra y vuelve, busca de una.
    c.poner([], new Map(), []);
    c.poner([ANA], new Map([[0, cabeza(520, 300)]]), []);
    expect(buscar).toHaveBeenCalledTimes(7);
  });
});
