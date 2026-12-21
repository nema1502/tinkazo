import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi, type Mock } from "vitest";
import { abrirElComprobante } from "./abrir-comprobante";

/**
 * Ver este sorteo y Ver comprobante, desde la herramienta (issue 588): en otra pestaña, soltada de esta. Si el navegador
 * no la abre, en la misma, así el toque nunca queda mudo. Con la espera en grande, en la misma, como antes.
 */

const ENLACE = "https://comprobante.test/#1";

function formas(o: { ventana?: { opener: unknown } | null; enGrande?: boolean; lanza?: boolean } = {}): { abrir: Mock; ir: Mock; enGrande: () => boolean } {
  return {
    abrir: vi.fn((): unknown => {
      if (o.lanza) throw new Error("bloqueado");
      return o.ventana === undefined ? { opener: {} } : o.ventana;
    }),
    ir: vi.fn(),
    enGrande: () => o.enGrande === true,
  };
}

describe("abrir el comprobante desde la herramienta", () => {
  it("lo abre en otra pestaña, la suelta de esta y la herramienta no se va", () => {
    const ventana = { opener: {} as unknown };
    const f = formas({ ventana });
    abrirElComprobante(ENLACE, f);
    expect(f.abrir).toHaveBeenCalledWith(ENLACE);
    expect(ventana.opener).toBeNull();
    expect(f.ir).not.toHaveBeenCalled();
  });

  it("si el navegador no abre la pestaña, va al comprobante en la misma", () => {
    const f = formas({ ventana: null });
    abrirElComprobante(ENLACE, f);
    expect(f.abrir).toHaveBeenCalledTimes(1);
    expect(f.ir).toHaveBeenCalledWith(ENLACE);
  });

  it("si abrir la pestaña lanza, también va en la misma", () => {
    const f = formas({ lanza: true });
    abrirElComprobante(ENLACE, f);
    expect(f.ir).toHaveBeenCalledWith(ENLACE);
  });

  it("con la espera en grande abierta se queda como antes: en la misma pestaña, sin abrir otra", () => {
    const f = formas({ enGrande: true });
    abrirElComprobante(ENLACE, f);
    expect(f.abrir).not.toHaveBeenCalled();
    expect(f.ir).toHaveBeenCalledWith(ENLACE);
  });

  it("las formas de verdad abren sin noopener, para saber si se abrió", () => {
    const fuente = readFileSync(join(process.cwd(), "src/ui/abrir-comprobante.ts"), "utf8");
    expect(fuente).toContain('window.open(enlace, "_blank")');
    expect(fuente).not.toContain('"noopener")');
  });
});
