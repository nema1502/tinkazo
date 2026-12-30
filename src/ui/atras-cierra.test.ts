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
    const sumar = vi.spyOn(history, "pushState");
    atras.abrir();
    expect(history.state).toEqual(CON_CAPA);
    history.back();
    await listo(() => expect(capas).toBe(1));
    // Queda una capa: el Atrás que sigue también es suyo, y es el mismo paso. Uno nuevo, sin un toque de por medio, el navegador lo saltea.
    await listo(() => expect(history.state).toEqual(CON_CAPA));
    expect(sumar).toHaveBeenCalledTimes(1);
    sumar.mockRestore();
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
    const volver = vi.spyOn(history, "forward");
    capas = 1;
    atras.abrir();
    atras.cerrar();
    atras.abrir();
    // El paso que se cerró se gasta con un movimiento del historial, y recién cuando llega se vuelve a él con otro.
    await listo(() => expect(volver).toHaveBeenCalledTimes(1));
    volver.mockRestore();
    await listo(() => expect(history.state).toEqual(CON_CAPA));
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

describe("la página cambia algo antes de que llegue el aviso del Atrás", () => {
  /** En Chrome quien se anotó antes corre primero, y lo que cambia en la página hace que se mire de nuevo qué hay abierto. */
  it.each(["dice cuál es el paso", "no lo dice"])("el paso de abajo no se toma por el propio (el navegador %s)", async (cual) => {
    let ahora = "abajo", abierta = true;
    if (cual === "dice cuál es el paso") Object.defineProperty(window, "navigation", { configurable: true, value: { currentEntry: { get key() { return ahora; } } } });
    let otra: ReturnType<typeof crearAtrasCierra> | null = null;
    const antes = (): void => {
      ahora = "abajo";
      if (abierta) otra?.abrir();
    };
    window.addEventListener("popstate", antes, true);
    otra = crearAtrasCierra("otraCapa", () => (abierta = false));
    const sumar = vi.spyOn(history, "pushState").mockImplementationOnce((...a) => {
      sumar.mockRestore();
      history.pushState(...a);
      ahora = "arriba";
    });
    otra.abrir();
    expect(history.state).toEqual({ parada: "marca", otraCapa: true });
    history.back();
    await listo(() => expect(abierta).toBe(false));
    expect(history.state).toEqual(SOLA);
    window.removeEventListener("popstate", antes, true);
    otra.soltar();
    Reflect.deleteProperty(window, "navigation");
  });

  it("con la dirección igual, la marca vuelve si el navegador dice que el paso es el mismo", async () => {
    Object.defineProperty(window, "navigation", { configurable: true, value: { currentEntry: { key: "arriba" } } });
    capas = 1;
    atras.abrir();
    history.replaceState(null, "");
    atras.abrir();
    expect(history.state).toEqual({ laCapa: true });
    Reflect.deleteProperty(window, "navigation");
    atras.cerrar();
    await listo(() => expect(history.state).toEqual(SOLA));
  });
});
