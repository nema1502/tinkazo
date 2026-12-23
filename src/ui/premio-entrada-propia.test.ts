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
    entrar: vi.fn(),
    retoma: () => Promise.resolve(),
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

describe("el premio sin sesión", () => {
  const tarjeta = (): HTMLElement | null => document.getElementById("in-gano");
  const respiro = (): Promise<unknown> => new Promise((r) => setTimeout(r, 20));
  const PORTADA = '<header></header><div class="s-portada portada-only"><section class="s-hero"><h1>T</h1><p class="s-bajada">b</p><div class="s-escenario"><div class="hero-ctas"><a data-cta-entrar>Entrar</a></div></div></section></div>';

  beforeEach(() => {
    document.body.innerHTML = PORTADA;
    localStorage.clear();
  });

  it("la portada dice que ganó, con un botón que entra en el mismo toque, anunciada una vez", async () => {
    const { arrancarPremio } = await import("./premio-entrada");
    const m = mundo(null);
    arrancarPremio(m.deps);
    await vi.waitFor(() => expect(tarjeta()).not.toBeNull());
    await respiro();
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(tarjeta()?.textContent).toContain("Ganaste");
    expect(tarjeta()?.textContent).toContain("entrá con la cuenta que usaste en el sorteo");
    expect(tarjeta()?.previousElementSibling?.className).toBe("s-bajada");
    expect(document.querySelector(".s-hero")?.classList.contains("con-premio")).toBe(true);
    expect(tarjeta()?.querySelector("a")?.getAttribute("href")).toBe("/terminos.html");
    m.deps.esperarla.mockClear();
    const boton = tarjeta()?.querySelector("button");
    expect(boton?.textContent).toBe("Recibir mi premio");
    boton?.click();
    expect(m.deps.esperarla).toHaveBeenCalledTimes(1);
    expect(m.deps.entrar).toHaveBeenCalledTimes(1);
  });

  it("si entra la propia pasa a la línea de siempre, y con la del proveedor se van las dos", async () => {
    const { arrancarPremio } = await import("./premio-entrada");
    let sesion: string | null = null;
    const m = mundo(null);
    m.deps.cuentaDeLaSesion = () => sesion;
    arrancarPremio(m.deps);
    await vi.waitFor(() => expect(tarjeta()).not.toBeNull());
    sesion = TK;
    m.llega(TK);
    await vi.waitFor(() => expect(linea()).not.toBeNull());
    expect(tarjeta()).toBeNull();
    expect(document.querySelector(".con-premio")).toBeNull();
    sesion = "GAAA";
    m.llega("GAAA");
    await vi.waitFor(() => expect(linea()).toBeNull());
    expect(tarjeta()).toBeNull();
    expect(m.deps.abrir).toHaveBeenCalledWith("GAAA");
  });

  it("si sale vuelve la noticia, y su botón sigue llevando al premio", async () => {
    const { arrancarPremio } = await import("./premio-entrada");
    let sesion: string | null = "GAAA";
    const m = mundo(null);
    m.deps.cuentaDeLaSesion = () => sesion;
    arrancarPremio(m.deps);
    await respiro();
    expect(tarjeta()).toBeNull();
    sesion = null;
    m.llega(null);
    await vi.waitFor(() => expect(tarjeta()).not.toBeNull());
    expect(m.deps.permitir).toHaveBeenLastCalledWith(null);
    tarjeta()?.querySelector("button")?.click();
    sesion = "GAAA";
    m.llega("GAAA");
    expect(m.deps.permitir).toHaveBeenLastCalledWith("GAAA");
    expect(m.deps.abrir).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(tarjeta()).toBeNull());
  });

  it("sin el ingreso propio también sale, y se va al entrar", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    const { arrancarPremio } = await import("./premio-entrada");
    let sesion: string | null = null;
    const m = mundo(null);
    m.deps.cuentaDeLaSesion = () => sesion;
    arrancarPremio(m.deps);
    await vi.waitFor(() => expect(tarjeta()).not.toBeNull());
    tarjeta()?.querySelector("button")?.click();
    expect(m.deps.entrar).toHaveBeenCalledTimes(1);
    sesion = "GAAA";
    m.llega("GAAA");
    await vi.waitFor(() => expect(tarjeta()).toBeNull());
  });

  it("mientras vuelve una sesión guardada no pide entrar", async () => {
    const { arrancarPremio } = await import("./premio-entrada");
    let sesion: string | null = null;
    let volvio: () => void = () => undefined;
    const m = mundo(null);
    m.deps.cuentaDeLaSesion = () => sesion;
    m.deps.retoma = () => new Promise<void>((r) => (volvio = r));
    arrancarPremio(m.deps);
    await respiro();
    expect(tarjeta()).toBeNull();
    sesion = "GAAA";
    m.llega("GAAA");
    volvio();
    await respiro();
    expect(tarjeta()).toBeNull();
  });
});
