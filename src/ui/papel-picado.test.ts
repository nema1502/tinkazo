// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { papelPicado } from "./papel-picado";

/**
 * El papel picado del resultado (issue #657). Hasta el 20 de diciembre de 2026 caía aunque la persona
 * hubiera pedido menos movimiento en su sistema, y cada pieza salía de `Math.random`: el mismo resultado
 * daba otro papel picado cada vez. Ahora con menos movimiento no sale, y sin esa preferencia las piezas
 * salen de una semilla del sorteo (la ronda del número), así que el mismo resultado da el mismo.
 */

const COLORES = ["var(--yellow)", "var(--teal)", "var(--pink)"];

function pedirMenosMovimiento(menos: boolean): void {
  window.matchMedia = ((q: string) => ({
    matches: menos && q.includes("prefers-reduced-motion: reduce"),
    media: q,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

/** Lo que distingue a cada pieza: dónde cae, cuánto tarda, cuándo arranca y cómo gira. */
function piezas(caja: HTMLElement): string[] {
  return [...caja.querySelectorAll<HTMLElement>("i")].map((p) =>
    [p.style.left, p.style.background, p.style.animationDuration, p.style.animationDelay, p.style.transform].join("|"),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("el papel picado del resultado", () => {
  it("con menos movimiento no sale", () => {
    pedirMenosMovimiento(true);
    expect(papelPicado(27_000_123, COLORES)).toBeNull();
    expect(document.querySelector(".confetti")).toBeNull();
  });

  it("sin esa preferencia sale, y con la misma semilla sale igual las dos veces, sin Math.random", () => {
    pedirMenosMovimiento(false);
    const azar = vi.spyOn(Math, "random");
    const primera = papelPicado(27_000_123, COLORES);
    const segunda = papelPicado(27_000_123, COLORES);
    expect(primera).not.toBeNull();
    expect(segunda).not.toBeNull();
    expect(primera?.isConnected).toBe(true);
    expect(primera?.getAttribute("aria-hidden")).toBe("true");
    const a = piezas(primera as HTMLElement);
    expect(a.length).toBeGreaterThan(20);
    expect(piezas(segunda as HTMLElement)).toEqual(a);
    expect(azar).not.toHaveBeenCalled();
  });

  it("otra semilla da otro papel picado", () => {
    pedirMenosMovimiento(false);
    const a = papelPicado(27_000_123, COLORES);
    const b = papelPicado(27_000_124, COLORES);
    expect(piezas(b as HTMLElement)).not.toEqual(piezas(a as HTMLElement));
  });

  it("el resultado lo pide con la ronda del número y draw.ts ya no usa Math.random", () => {
    const draw = readFileSync(join(process.cwd(), "src/ui/draw.ts"), "utf8");
    expect(draw.includes("confetti(beacon.round)"), "confetti(beacon.round)").toBe(true);
    expect(draw.includes("Math.random"), "Math.random").toBe(false);
  });
});
