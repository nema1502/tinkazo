// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { elegirElPedido, juegoPedido } from "./juego-pedido";

const SELECTOR = [["g-race", "race"], ["g-wheel", "wheel"], ["g-oruro", "oruro"], ["g-no-esta", "pinata"]] as const;
const pagina = (): Document => new DOMParser().parseFromString('<button id="g-race"></button><button id="g-wheel"></button><button id="g-oruro" hidden></button>', "text/html");
const elegir = (juego: string, cerrada = false): { hecho: boolean; elegidos: unknown[] } => {
  const elegirJuegoSinMas = vi.fn();
  return { hecho: elegirElPedido(juego, { GAME_BUTTONS: SELECTOR, elegirJuegoSinMas }, cerrada, pagina()), elegidos: elegirJuegoSinMas.mock.calls.flat() };
};

describe("el juego que pide la dirección", () => {
  it("es el de ?juego=, y con una demostración o una escena fija manda ella", () => {
    expect(["?juego=wheel", "?lang=en&juego=wheel", "", "?juego=", "?demo=race&juego=wheel", "?pose=1&juego=wheel"].map(juegoPedido)).toEqual(["wheel", "wheel", null, null, null, null]);
  });

  it("se elige como si lo tocaran, solo si está en el selector y a la vista", () => {
    expect(elegir("wheel")).toEqual({ hecho: true, elegidos: ["wheel"] });
    for (const no of ["oruro", "pinata", "cualquiera", "__proto__", "<b>"]) expect(elegir(no), no).toEqual({ hecho: false, elegidos: [] });
  });

  it("con una lista ya cerrada no se toca nada", () => expect(elegir("wheel", true)).toEqual({ hecho: false, elegidos: [] }));
});
