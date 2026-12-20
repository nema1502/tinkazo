// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Las cuentas de antes sin unir (#557, `por-unir.ts`): lo que dijo el estado se anota por persona en el navegador, y Mis sorteos y Tu
 * cuenta lo dicen en una línea con el botón que abre la cuenta de siempre (la misma puerta que la tecla). Nunca de otra persona.
 */

const TK = `tk:${"a".repeat(64)}`;
const OTRA = `tk:${"b".repeat(64)}`;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = '<p class="note con-sesion hist-otro-modo" id="hist-vacio-otro-modo"></p><div id="cuerpo"></div>';
});
afterEach(() => vi.unstubAllEnvs());

describe("lo que está por unir", () => {
  it("se anota por persona, y lo de una no vale para otra", async () => {
    const m = await import("./por-unir");
    expect(m.anotarPorUnir("mainnet", TK, true, localStorage)).toBe(true);
    expect(m.hayPorUnir("mainnet", TK, localStorage)).toBe(true);
    expect(m.hayPorUnir("mainnet", OTRA, localStorage)).toBe(false);
    expect(m.hayPorUnir("testnet", TK, localStorage)).toBe(false);
    // Lo mismo otra vez no cambia nada.
    expect(m.anotarPorUnir("mainnet", TK, true, localStorage)).toBe(false);
    m.anotarPorUnir("mainnet", OTRA, true, localStorage);
    expect(m.anotarPorUnir("mainnet", TK, false, localStorage)).toBe(true);
    expect(m.hayPorUnir("mainnet", TK, localStorage)).toBe(false);
    expect(m.hayPorUnir("mainnet", OTRA, localStorage)).toBe(true);
  });

  it("en Mis sorteos, una línea con el botón que abre la cuenta de siempre", async () => {
    const m = await import("./por-unir");
    const tecla = await import("./tecla");
    const abrir = vi.fn();
    // La cuenta de siempre puede ser de Google o de correo: el botón abre la ventana con todas las formas, no solo Google.
    tecla.ponerAcciones({ "abrir-proveedor": () => undefined });
    tecla.ponerAcciones({ "abrir-de-siempre": abrir });
    m.anotarPorUnir("mainnet", TK, true, localStorage);
    m.pintarPorUnir({ red: "mainnet", persona: TK, idioma: "es", antesDe: document.getElementById("hist-vacio-otro-modo") });
    const linea = document.getElementById("in-por-unir");
    expect(linea?.textContent).toContain("Algunos de tus sorteos de antes están en tu cuenta de siempre.");
    expect(linea?.classList.contains("con-sesion")).toBe(true);
    linea?.querySelector("button")?.click();
    expect(abrir).toHaveBeenCalledTimes(1);
    // Pintar otra vez no la repite, y sin nada por unir se va.
    m.pintarPorUnir({ red: "mainnet", persona: TK, idioma: "es", antesDe: document.getElementById("hist-vacio-otro-modo") });
    expect(document.querySelectorAll("#in-por-unir").length).toBe(1);
    m.anotarPorUnir("mainnet", TK, false, localStorage);
    m.pintarPorUnir({ red: "mainnet", persona: TK, idioma: "es", antesDe: document.getElementById("hist-vacio-otro-modo") });
    expect(document.getElementById("in-por-unir")).toBeNull();
  });

  it("en Tu cuenta, la línea cierra la ventana antes de abrir la cuenta de siempre", async () => {
    const m = await import("./por-unir");
    const tecla = await import("./tecla");
    const orden: string[] = [];
    // La cuenta de siempre puede ser de Google o de correo: el botón abre la ventana con todas las formas, no solo Google.
    tecla.ponerAcciones({ "abrir-proveedor": () => undefined });
    tecla.ponerAcciones({ "abrir-de-siempre": () => orden.push("abrir") });
    m.anotarPorUnir("mainnet", TK, true, localStorage);
    m.pintarPorUnir({ red: "mainnet", persona: TK, idioma: "en", dentroDe: document.getElementById("cuerpo"), alAbrir: () => orden.push("cerrar") });
    const linea = document.querySelector("#cuerpo #in-por-unir-cuenta");
    expect(linea?.textContent).toContain("Some of your earlier draws are in your usual account.");
    linea?.querySelector("button")?.click();
    expect(orden).toEqual(["cerrar", "abrir"]);
  });

  it("de otra persona, nada", async () => {
    const m = await import("./por-unir");
    m.anotarPorUnir("mainnet", OTRA, true, localStorage);
    m.pintarPorUnir({ red: "mainnet", persona: TK, idioma: "es", antesDe: document.getElementById("hist-vacio-otro-modo") });
    expect(document.getElementById("in-por-unir")).toBeNull();
  });
});
