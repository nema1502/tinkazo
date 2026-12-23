// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { alCambiarLaZonaSegura, leerZonaSegura } from "./stage";

/** Lo que la página deja a la vista debajo del juego puede crecer con el juego andando: el nombre de quien mira, con la letra grande. */
afterEach(() => vi.restoreAllMocks());

describe("la zona segura del juego", () => {
  it("se vuelve a leer cuando la página reserva otra cosa, y al terminar nadie queda oyendo", () => {
    let abajo = "84px";
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ paddingBottom: abajo }) as CSSStyleDeclaration);
    let zona = leerZonaSegura();
    expect(zona.bottom).toBe(84);
    const soltar = alCambiarLaZonaSegura(() => (zona = leerZonaSegura()));
    abajo = "158px";
    dispatchEvent(new Event("tinkazo:reserva"));
    expect(zona.bottom).toBe(158);
    abajo = "0px";
    soltar();
    for (const e of ["tinkazo:reserva", "resize", "orientationchange"]) dispatchEvent(new Event(e));
    expect(zona.bottom).toBe(158);
  });
});
