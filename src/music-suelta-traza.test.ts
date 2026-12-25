// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { semillaDelJuego, trazaDelShow } from "./music-traza";

/**
 * Soltar las notas que ya sonaron (`sonidos/suelta.ts`) no cambia nada de lo que se programa, y la traza que lo mira no es ciega: si una
 * nota se suelta mientras suena, deja de ser la misma.
 */

const conMargen = (margen: number) => async (): Promise<void> => {
  const suelta = await import("./sonidos/suelta"), { audio } = await import("./sound");
  suelta.abrirRegistro(audio() as AudioContext, margen);
};
const show = (margen: number): Promise<{ eventos: string[] }> => trazaDelShow("race", semillaDelJuego("race"), undefined, conMargen(margen));

describe("la traza de la música ve una nota cortada", () => {
  afterEach(() => void vi.restoreAllMocks());

  it("con el margen de siempre es la misma que sin soltar nada, y con las notas cortadas no", async () => {
    const nunca = await show(Infinity), aSuHora = await show(0.25), cortadas = await show(-0.3);
    expect(nunca.eventos.length).toBeGreaterThan(5000);
    expect(aSuHora.eventos).toEqual(nunca.eventos);
    const deMas = cortadas.eventos.filter((e) => e.endsWith(" disconnect"));
    expect(deMas.length).toBeGreaterThan(20);
  });
});
