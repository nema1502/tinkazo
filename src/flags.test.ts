import { describe, expect, it, vi } from "vitest";
import { videoDescarga } from "./flags";

/**
 * La bandera del video del sorteo (`src/video/`). Apagada por defecto: sin la
 * variable de construcción ni el parámetro de la muestra, no se arma nada.
 */
describe("la bandera videoDescarga", () => {
  it("está apagada sin nada que la prenda", () => {
    expect(videoDescarga(undefined, "")).toBe(false);
    expect(videoDescarga("", "")).toBe(false);
    expect(videoDescarga("0", "")).toBe(false);
    expect(videoDescarga(null, "")).toBe(false);
  });

  it("se prende con la bandera de construcción", () => {
    expect(videoDescarga("1", "")).toBe(true);
  });

  it("se prende con el parámetro de medición ?video=medir", () => {
    expect(videoDescarga(undefined, "?video=medir")).toBe(true);
    expect(videoDescarga("", "?demo=carrera&video=medir&n=32")).toBe(true);
  });

  it("armada para verla con su enlace, aparece solo con ?video=1, y la pestaña lo recuerda", () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) });
    try {
      expect(videoDescarga("enlace", "")).toBe(false);
      expect(videoDescarga("enlace", "?video=1&mundo=1")).toBe(true);
      expect(videoDescarga("enlace", "?mundo=1")).toBe(true);
      expect(videoDescarga("enlace", "?video=0")).toBe(false);
      expect(videoDescarga("enlace", "")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("no se prende con otro valor del parámetro", () => {
    expect(videoDescarga(undefined, "?video=1")).toBe(false);
    expect(videoDescarga(undefined, "?video=si")).toBe(false);
    expect(videoDescarga(undefined, "?otro=medir")).toBe(false);
  });
});
