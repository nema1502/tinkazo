// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("../../games/webgl", () => ({ hasWebGL: () => true }));

import { currentPace, segundosDelShow, type Game } from "../../state";
import { cuantoDuran, crearComoSalen, type LoQueSale } from "./como-salen-ventana";

/** Lo que promete cada forma es lo de los juegos que se van a jugar, con quienes juegan cada uno. */
const lo = (mas: Partial<LoQueSale> = {}): LoQueSale => ({ lugares: ["Termo", "Bici", "Libro"], escrito: "Termo", personas: 16, deTodos: "race", juegoDe: () => "race", ...mas });
const dura = (g: Game, personas: number, premios: number): number => segundosDelShow(currentPace(), g, personas, premios);

describe("lo que dura cada forma", () => {
  it("el juego de cada premio se pregunta con los que ya salieron antes que él", () => {
    const preguntas: Array<[string, number]> = [];
    // Un juego para quince como mucho: con dieciséis el primero sale con el de todos, y desde el segundo ya entra.
    const juegoDe = (premio: string, antes: number): Game => {
      preguntas.push([premio, antes]);
      return 16 - antes <= 15 ? "guajojo" : "race";
    };
    const { deAUno } = cuantoDuran(lo({ juegoDe }));
    expect(deAUno).toBe(dura("race", 16, 1) + dura("guajojo", 15, 1) + dura("guajojo", 14, 1) + 2 * 5);
    expect(new Set(preguntas.map(String))).toEqual(new Set(["Termo,0", "Bici,1", "Libro,2"]));
  });

  it("la foto de cada premio es la del juego con que sale en su lugar", () => {
    document.body.dataset.mundo = "1";
    const { caja, pintar } = crearComoSalen(() => undefined);
    const fotos = (modo: string): (string | null)[] => [...caja.querySelectorAll(`[data-modo="${modo}"] .mu-osc`)].map((i) => i.getAttribute("src"));
    // El Termo sale dos veces: en la foto va una, con el juego de la primera.
    pintar(lo({ lugares: ["Termo", "Termo", "Bici"], deTodos: "wheel", juegoDe: (_, antes) => (["sapo", "race", "trompo"] as const)[antes] ?? "race" }));
    expect(fotos("juntos")).toEqual(["/juegos/carta/wheel.webp"]);
    expect(fotos("deAUno")).toEqual(["/juegos/carta/sapo.webp", "/juegos/carta/trompo.webp"]);
    // Todos el mismo premio: uno por juego.
    pintar(lo({ lugares: ["Termo", "Termo"], juegoDe: (_, antes) => (antes ? "race" : "sapo") }));
    expect(fotos("deAUno")).toEqual(["/juegos/carta/sapo.webp", "/juegos/carta/race.webp"]);
    delete document.body.dataset.mundo;
  });
});
