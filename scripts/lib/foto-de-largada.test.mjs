// @vitest-environment jsdom
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALTA, ANCHO, BAJA, CORTA, LUGAR } from "../../src/ui/vitrina/cuadro";
import { SELECTOR } from "../../src/ui/recomendar";
import { LARGADA, fotosDe } from "./foto-de-largada.mjs";

describe("la foto que espera al 3D en el celular", () => {
  it.each([...SELECTOR])("%s: están todas, a su tamaño y sin pasarse de su peso", (juego) => {
    for (const { archivo, forma } of fotosDe(juego)) {
      expect(existsSync(archivo), archivo).toBe(true);
      const b = readFileSync(archivo);
      expect(b.toString("ascii", 12, 16), archivo).toBe("VP8 ");
      expect([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff], archivo).toEqual(forma.tam);
      expect(statSync(archivo).size, archivo).toBeLessThanOrEqual(LARGADA.tope);
    }
  });

  it("no quedó ninguna de más", () => {
    const hay = readdirSync("src/sitio/mundos").filter((f) => f.includes("-largada")).map((f) => `src/sitio/mundos/${f}`);
    expect(hay.sort()).toEqual(SELECTOR.flatMap((j) => fotosDe(j).map((f) => f.archivo)).sort());
  });

  it("se sacan del mismo cuadro que ocupa el juego en la herramienta: si cambia, hay que sacarlas otra vez", () => {
    const css = readFileSync("src/ui/mundo/mundo.css", "utf8");
    expect(Number(/\.mu-capas \{[^}]*height: (\d+)%/.exec(css)?.[1])).toBe(LUGAR * 100);
    expect(LARGADA.formas).toHaveLength(3);
    [ALTA, BAJA, CORTA].forEach((forma, i) => {
      const { foto, pantalla, cuadro, figuras, tam } = LARGADA.formas[i];
      expect([foto, ...cuadro]).toEqual([forma.foto, ANCHO, forma.h]);
      expect(figuras, "dónde estaban las figuras al sacarla").toEqual([forma.x0, forma.y0, forma.y1]);
      expect(cuadro[1] - pantalla[1] * LUGAR, "el cuadro cubre el lugar").toBeGreaterThanOrEqual(0);
      expect(cuadro[1], "y entra en la pantalla en que se saca").toBeLessThanOrEqual(pantalla[1]);
      expect(tam[0] / tam[1]).toBeCloseTo(cuadro[0] / cuadro[1], 3);
    });
  });
});
