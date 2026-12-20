// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DepsDelPremio } from "./premio-entrada";

/**
 * Quien ganó un premio y ya está adentro con el ingreso propio (#557): su premio llega a la cuenta del proveedor, que es la que tiene
 * dirección. La página no se queda callada: una línea lo dice, con el botón que abre esa cuenta. Al llegar la cuenta, la línea se va.
 */

const TK = `tk:${"a".repeat(64)}`;

function mundo(sesion: string | null) {
  let aviso: ((cuenta: string | null) => void) | null = null;
  const deps = {
    pideElPremio: () => true,
    cuentaDeLaSesion: () => sesion,
    alEntrar: (f: (cuenta: string | null) => void) => void (aviso = f),
    nadaSeAbreSolo: () => false,
    esperarla: vi.fn(),
    permitir: vi.fn(),
    abrir: vi.fn(),
    quitarDeLaDireccion: () => undefined,
  } satisfies DepsDelPremio;
  return { deps, llega: (cuenta: string | null) => aviso?.(cuenta) };
}

const linea = (): HTMLElement | null => document.getElementById("in-premio");

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  document.body.innerHTML = "<header></header><main></main>";
});
afterEach(() => vi.unstubAllEnvs());

describe("el premio con la sesión propia adentro", () => {
  it("una línea dice dónde llega el premio, con el botón que abre la cuenta de siempre", async () => {
    const tecla = await import("../ingreso/tecla");
    const abrir = vi.fn();
    tecla.ponerAcciones({ "abrir-proveedor": abrir });
    const { arrancarPremio } = await import("./premio-entrada");
    const m = mundo(TK);
    arrancarPremio(m.deps);
    await vi.waitFor(() => expect(linea()).not.toBeNull());
    expect(linea()?.getAttribute("role")).toBe("status");
    expect(linea()?.textContent).toContain("Tu premio llega a tu cuenta de Google.");
    const boton = linea()?.querySelector("button");
    expect(boton?.textContent).toBe("Elegir mi cuenta de Google");
    boton?.click();
    expect(abrir).toHaveBeenCalledTimes(1);
    // Llegó la cuenta del proveedor: el premio se abre y la línea se va.
    m.llega("GAAA");
    expect(m.deps.abrir).toHaveBeenCalledWith("GAAA");
    await vi.waitFor(() => expect(linea()).toBeNull());
  });

  it("con la cuenta del proveedor adentro desde el principio, ninguna línea", async () => {
    const { arrancarPremio } = await import("./premio-entrada");
    const m = mundo("GAAA");
    arrancarPremio(m.deps);
    await new Promise((r) => setTimeout(r, 0));
    expect(linea()).toBeNull();
    expect(m.deps.abrir).toHaveBeenCalledWith("GAAA");
  });

  it("si la sesión pasa a la propia y vuelve la misma cuenta del proveedor, el permiso vuelve a ser suyo", async () => {
    const { arrancarPremio } = await import("./premio-entrada");
    const m = mundo("GAAA");
    arrancarPremio(m.deps);
    expect(m.deps.permitir).toHaveBeenLastCalledWith("GAAA");
    m.llega(TK);
    expect(m.deps.permitir).toHaveBeenLastCalledWith(null);
    m.llega("GAAA");
    expect(m.deps.permitir).toHaveBeenLastCalledWith("GAAA");
    // Otra cuenta no lo recibe.
    m.llega("GBBB");
    expect(m.deps.permitir).toHaveBeenLastCalledWith(null);
    // Nunca se abre otra vez la ventana sola.
    expect(m.deps.abrir).toHaveBeenCalledTimes(1);
  });

  it("sin la bandera no hay línea", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    const { arrancarPremio } = await import("./premio-entrada");
    arrancarPremio(mundo(TK).deps);
    await new Promise((r) => setTimeout(r, 0));
    expect(linea()).toBeNull();
  });
});
