import { describe, expect, it, vi } from "vitest";
import { videoDescarga } from "./flags";

/** La bandera del video del sorteo (`src/video/`). Prendida por defecto: se apaga con `VITE_VIDEO_DESCARGA=0`. */
describe("la bandera videoDescarga", () => {
  it("está prendida para todos sin que nadie la prenda", () => {
    for (const vale of [undefined, "", null, "1"]) expect(videoDescarga(vale, "")).toBe(true);
    expect(videoDescarga(undefined, "?video=0")).toBe(true);
  });

  it("se apaga con 0, y ningún parámetro del sitio la vuelve a prender", () => {
    expect(videoDescarga("0", "")).toBe(false);
    expect(videoDescarga("0", "?video=1")).toBe(false);
    expect(videoDescarga("0", "?otro=medir")).toBe(false);
  });

  it("la página de muestra la prende siempre, con ?video=medir", () => {
    expect(videoDescarga("0", "?demo=carrera&video=medir&n=32")).toBe(true);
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
});
