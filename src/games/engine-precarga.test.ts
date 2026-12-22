// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/**
 * La precarga baja el juego que de verdad se va a jugar, con la misma sustitución que el sorteo (`playableGame`), y para
 * eso necesita saber cuántos premios hay: Bolillas con más de once premios se juega en la ruleta. Hasta el 13 de
 * diciembre de 2026 la precarga no recibía los premios y bajaba Bolillas (con su pista de música) aunque el sorteo fuera
 * a la ruleta, que se bajaba en frío al arrancar el show.
 */

const pistas: string[] = [];
vi.mock("../sonidos/pistas-enganche", () => ({ precargarPista: (g: string) => void pistas.push(g) }));

describe("la precarga del juego sabe de los premios", () => {
  it("Bolillas con más de once premios baja la ruleta; con once o menos, Bolillas", async () => {
    const { preloadGame } = await import("./engine");
    pistas.length = 0;
    preloadGame("bolillas", 20, 12);
    preloadGame("bolillas", 20, 11);
    preloadGame("bolillas", 20);
    expect(pistas).toEqual(["wheel", "bolillas", "bolillas"]);
  });

  it("la ruleta con más de doscientas personas sigue pasando a la tómbola", async () => {
    const { preloadGame } = await import("./engine");
    pistas.length = 0;
    preloadGame("wheel", 250, 1);
    expect(pistas).toEqual(["tombola"]);
  });
});
