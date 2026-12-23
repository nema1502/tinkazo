import { describe, expect, it } from "vitest";
import { loQueSeJugo } from "./se-jugo";

const participantes = ["Ana", "Beto", "Carla", "Diego", "Eva"];
const gano = (persona: number) => ({ persona, premio: "Termo" });

describe("lo que se jugó", () => {
  it("sin decir nada, juegan todos y ganan los del final", () => {
    const j = loQueSeJugo({ participantes, ganaron: [gano(3), gano(1)] });
    expect(j.participantes).toEqual(participantes);
    expect(j.ganadores).toEqual([3, 1]);
    expect(j.persona(4)).toBe(4);
  });

  it("de a uno, quienes ya habían ganado no juegan, y cada figura vuelve a ser la persona de la lista entera", () => {
    const j = loQueSeJugo({ participantes, ganaron: [gano(1), gano(3), gano(4)], seJugo: { ganan: [4], afuera: [1, 3] } });
    expect(j.participantes).toEqual(["Ana", "Carla", "Eva"]);
    expect(j.ganadores).toEqual([2]);
    expect([0, 1, 2].map((i) => j.persona(i))).toEqual([0, 2, 4]);
  });

  it("la sala del juego habla de la lista entera, y con todos jugando es la misma", () => {
    const sala = { segundo: 1000, figuras: () => [{ persona: 2, x: 1, y: 2, alto: 3 }] };
    const de = loQueSeJugo({ participantes, ganaron: [gano(4)], seJugo: { ganan: [4], afuera: [1, 3] } }).enLaLista(sala);
    expect([de.figuras()[0]?.persona, de.segundo]).toEqual([4, 1000]);
    expect(loQueSeJugo({ participantes, ganaron: [gano(4)] }).enLaLista(sala)).toBe(sala);
  });

  it("quien gana juega siempre, aunque alguien lo haya puesto afuera", () => {
    expect(loQueSeJugo({ participantes, ganaron: [gano(0)], seJugo: { ganan: [0], afuera: [0, 1] } }).participantes).toEqual(["Ana", "Carla", "Diego", "Eva"]);
  });
});
