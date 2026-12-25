// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearAtrasCierra } from "./atras-cierra";

/** El Atrás del teléfono cierra lo de arriba y nada más: la página de abajo ni se entera. */

/** Espera a que el historial se mueva: quien frena el aviso no deja oírlo, así que se mira cómo quedó. */
const listo = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 3_000, interval: 5 });
const SOLA = { parada: "marca" }, CON_CAPA = { parada: "marca", laCapa: true };
const abajo = vi.fn();
window.addEventListener("popstate", abajo);
let capas = 0;
const atras = crearAtrasCierra("laCapa", () => --capas > 0);

beforeEach(() => {
  abajo.mockClear();
  history.pushState({ parada: "marca" }, "");
});

describe("Atrás cierra lo de encima", () => {
  it("sale de a uno, y la parada de abajo sigue siendo la misma", async () => {
    capas = 2;
    atras.abrir();
    expect(history.state).toEqual(CON_CAPA);
    history.back();
    await listo(() => expect(capas).toBe(1));
    // Queda una capa: el Atrás que sigue también es suyo.
    expect(history.state).toEqual(CON_CAPA);
    history.back();
    await listo(() => expect(capas).toBe(0));
    expect(history.state).toEqual(SOLA);
    expect(abajo).not.toHaveBeenCalled();
  });

  it("cerrar sin Atrás gasta el paso: el próximo Atrás ya es de la página", async () => {
    capas = 1;
    atras.abrir();
    atras.cerrar();
    await listo(() => expect(history.state).toEqual(SOLA));
    expect(capas).toBe(1);
    expect(abajo).not.toHaveBeenCalled();
    history.back();
    await listo(() => expect(abajo).toHaveBeenCalledTimes(1));
    expect(capas).toBe(1);
  });

  it("cerrar y abrir enseguida deja un solo paso", async () => {
    const largo = history.length;
    capas = 1;
    atras.abrir();
    atras.cerrar();
    atras.abrir();
    await new Promise((r) => setTimeout(r, 60));
    expect(history.state).toEqual(CON_CAPA);
    expect(history.length).toBe(largo + 1);
    history.back();
    await listo(() => expect(capas).toBe(0));
    expect(history.state).toEqual(SOLA);
  });

  it("si la página se recargó con esto abierto, volver a abrirlo toma el paso que quedó: un solo Atrás lo cierra", async () => {
    history.pushState(CON_CAPA, "");
    const largo = history.length;
    capas = 1;
    atras.abrir();
    expect(history.length).toBe(largo);
    history.back();
    await listo(() => expect(capas).toBe(0));
    expect(history.state).toEqual(SOLA);
    expect(abajo).not.toHaveBeenCalled();
  });

  it("y si se cierra sin Atrás, ese paso se gasta", async () => {
    history.pushState(CON_CAPA, "");
    capas = 1;
    atras.abrir();
    atras.cerrar();
    await listo(() => expect(history.state).toEqual(SOLA));
    expect(abajo).not.toHaveBeenCalled();
  });
});
