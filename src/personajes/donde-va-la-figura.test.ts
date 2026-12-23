import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clave } from "./clave";
import { COLORES } from "./color";
import { figuraSvg } from "./svg";

/**
 * Donde hay gente dibujada va el muñeco de los juegos. La figura dibujada queda de respaldo, en color, donde el 3D no puede estar o
 * mientras llega: cada archivo que la usa está acá con su motivo. Uno nuevo tiene que decidir antes si le toca el retrato.
 */
const SRC = new URL("../", import.meta.url);
const CON_FIGURA: Readonly<Record<string, string>> = {
  "campana/cara/figuras.ts": "el celular de quien participa, que no puede crecer",
  "foto/figurantes.ts": "si el aparato no puede con los muñecos",
  "games/mundo/vista.ts": "el mundo sin WebGL",
  "juntos/figura.ts": "quien mira, en la ventana de comprobar, si su muñeco no está hecho",
  "juntos/mundo/cara.ts": "quien mira, de cuerpo entero, mientras su muñeco no está",
  "juntos/mundo/vestibulo.ts": "lo primero que baja el celular, antes que el 3D",
  "sitio/figuras.ts": "las personas de un sorteo en la página de comprobar, que no baja el 3D",
  "sitio/paginas/comprobar.ts": "el hueco de quien todavía no se buscó",
  "sitio/piezas.ts": "las personas de un sorteo en la página de comprobar",
  "ui/espera-viva/micro/index.ts": "mientras el retrato no está",
  "ui/mundo/persona.ts": "quien ganó, mientras su muñeco no está",
  "ui/mundo/publico.ts": "los gestos de quien todavía no tiene su retrato",
  "ui/mundo/retratos.ts": "mientras el retrato no está",
  "ui/participante-vestido.ts": "quien juega desde su celular, de cuerpo entero, en silueta mientras su muñeco no está",
  "ui/show/escena.ts": "la escena de quien ganó",
  "ui/show/ganaron.ts": "la escena de quien ganó",
  "ui/show/gentio.ts": "en los juegos, si a alguien le falta su retrato",
  "ui/show/show.ts": "la lista del Amigo secreto",
  "ui/ventanas/dibujos.ts": "de cuerpo entero, mientras su muñeco no está",
  "ui/video/burbuja.ts": "quien ganó, mientras su muñeco no está",
  "ui/video/panel.ts": "quien ganó, mientras su muñeco no está",
  "video/escena-juego.ts": "si el aparato no puede con los muñecos",
  "video/escena-micro.ts": "si el aparato no puede con los muñecos",
};

describe("la figura dibujada", () => {
  it("la usa solo quien no puede poner el muñeco", () => {
    const usan = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/"))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("personajes/") && /import\s[^;]*\b(?:figuraSvg|lienzoDeFigura|pintarFigura)\b[^;]*;/.test(readFileSync(new URL(f, SRC), "utf8")));
    expect(usan.sort()).toEqual(Object.keys(CON_FIGURA).sort());
  });

  it("va siempre en color: nadie sale en crema", () => {
    /** Lo lejos que está un color del gris, de 0 a 1. */
    const vivo = (c: string): number => {
      const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
      return Math.max(...v) - Math.min(...v);
    };
    for (let i = 0; i < 120; i++) for (const nivel of ["chico", "grande"] as const) {
      const suyos = [...figuraSvg(clave(`Persona ${i}`), nivel).matchAll(/(?:fill|stroke)="(#[0-9a-f]{6})"/g)].map((m) => m[1] as string);
      expect(suyos.filter((c) => vivo(c) > 0.45).length, `Persona ${i} ${nivel}`).toBeGreaterThanOrEqual(1);
    }
    expect(COLORES.every((c) => vivo(c) > 0.45)).toBe(true);
  });
});
