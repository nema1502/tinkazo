import { afterEach, describe, expect, it, vi } from "vitest";
import { leerEntorno } from "./entorno";

/**
 * `leerEntorno` lee tres globales del navegador (`location`, `navigator` y `matchMedia`) y devuelve lo que dicen.
 * Vitest corre en Node, sin `location` ni `matchMedia` y con un `navigator` propio, así que cada prueba arma los tres
 * con `vi.stubGlobal` y no depende de la máquina que la corre.
 */

/** Arma los tres globales que lee `leerEntorno`, para no depender del navegador ni del `navigator` de Node. */
function fijar(o: { location?: unknown; navigator?: unknown; matchMedia?: unknown }): void {
  vi.stubGlobal("location", o.location);
  vi.stubGlobal("navigator", o.navigator);
  vi.stubGlobal("matchMedia", o.matchMedia);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("leerEntorno: lo que el navegador dice de sí mismo", () => {
  it("lee el host de la dirección y, sin datos de conexión, no ahorra", () => {
    fijar({ location: { hostname: "tinkazo.app" }, navigator: {}, matchMedia: undefined });
    expect(leerEntorno()).toEqual({ hostname: "tinkazo.app", ahorraDatos: false });
  });

  it("sin `location` el host sale vacío y no tira", () => {
    fijar({ location: undefined, navigator: {}, matchMedia: undefined });
    expect(leerEntorno()).toEqual({ hostname: "", ahorraDatos: false });
  });

  it("con `saveData` prendido ahorra datos", () => {
    fijar({ location: { hostname: "tinkazo.app" }, navigator: { connection: { saveData: true } }, matchMedia: undefined });
    expect(leerEntorno()).toEqual({ hostname: "tinkazo.app", ahorraDatos: true });
  });

  it("sin `saveData`, la preferencia de datos reducidos decide que sí ahorra", () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    fijar({ location: { hostname: "tinkazo.app" }, navigator: { connection: { saveData: false } }, matchMedia });
    expect(leerEntorno()).toEqual({ hostname: "tinkazo.app", ahorraDatos: true });
    expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-data: reduce)");
  });

  it("sin `saveData` y sin preferencia de datos reducidos, no ahorra", () => {
    fijar({
      location: { hostname: "tinkazo.app" },
      navigator: { connection: { saveData: false } },
      matchMedia: vi.fn(() => ({ matches: false })),
    });
    expect(leerEntorno()).toEqual({ hostname: "tinkazo.app", ahorraDatos: false });
  });

  it("sin `navigator` no tira, no ahorra y conserva el host", () => {
    fijar({ location: { hostname: "tinkazo.app" }, navigator: undefined, matchMedia: undefined });
    expect(leerEntorno()).toEqual({ hostname: "tinkazo.app", ahorraDatos: false });
  });

  it("si `matchMedia` tira al consultarse, no tira, no ahorra y conserva el host", () => {
    const matchMedia = vi.fn(() => {
      throw new Error("x");
    });
    fijar({ location: { hostname: "tinkazo.app" }, navigator: { connection: { saveData: false } }, matchMedia });
    expect(leerEntorno()).toEqual({ hostname: "tinkazo.app", ahorraDatos: false });
    expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-data: reduce)");
  });

  it("si el `navigator` tira al leerse, no tira y conserva el host", () => {
    fijar({
      location: { hostname: "localhost" },
      navigator: new Proxy({}, { get() { throw new Error("x"); } }),
      matchMedia: undefined,
    });
    expect(leerEntorno()).toEqual({ hostname: "localhost", ahorraDatos: false });
  });
});
