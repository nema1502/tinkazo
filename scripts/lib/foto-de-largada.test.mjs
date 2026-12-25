import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SELECTOR } from "../../src/ui/recomendar";
import { LARGADA } from "./foto-de-largada.mjs";

describe("la foto que espera al 3D en el celular", () => {
  it.each([...SELECTOR])("%s: está de noche y de día, a su tamaño y sin pasarse de su peso", (juego) => {
    for (const tema of ["dark", "light"]) {
      const ruta = LARGADA.archivo(juego, tema);
      expect(existsSync(ruta), ruta).toBe(true);
      const b = readFileSync(ruta);
      expect(b.toString("ascii", 12, 16), ruta).toBe("VP8 ");
      expect([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff], ruta).toEqual(LARGADA.tam);
      expect(statSync(ruta).size, ruta).toBeLessThanOrEqual(LARGADA.tope);
    }
  });

  it("se saca del mismo lugar que ocupa el juego en la herramienta: si cambia, hay que sacarlas otra vez", () => {
    const css = readFileSync("src/ui/mundo/mundo.css", "utf8"), [w, alto] = LARGADA.pantalla;
    expect(/\.mu-capas \{[^}]*height: (\d+)%/.exec(css)?.[1]).toBe(String(LARGADA.lugar * 100));
    expect(LARGADA.tam[0] / LARGADA.tam[1]).toBeCloseTo(w / Math.round(alto * LARGADA.lugar), 3);
  });
});
