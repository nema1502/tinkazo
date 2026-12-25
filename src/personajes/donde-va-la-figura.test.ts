import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clave } from "./clave";
import { COLORES } from "./color";
import { figuraSvg } from "./svg";

/**
 * Donde hay gente dibujada va el muñeco de los juegos. La figura dibujada queda de respaldo, en color, donde el 3D no puede estar.
 * Mientras el muñeco llega se ve una sombra: nadie sale primero dibujado de otra manera. Cada archivo que la usa está acá con su motivo. Uno nuevo tiene que decidir antes si le toca el retrato.
 */
const SRC = new URL("../", import.meta.url);
const CON_FIGURA: Readonly<Record<string, string>> = {
  "campana/cara/munecos.ts": "quien participa y la lista para buscarse, donde no hay WebGL",
  "confirmado/momento.ts": "la fiesta de la cuenta verificada, si su muñeco no se puede",
  "foto/figurantes.ts": "si el aparato no puede con los muñecos",
  "games/mundo/vista.ts": "el mundo sin WebGL",
  "ingreso/escena/escena.ts": "tu personaje, al renovar y al entrar, si su muñeco no se puede",
  "juntos/figura.ts": "quien mira, en la ventana de comprobar, si su muñeco no está hecho",
  "juntos/mundo/cara.ts": "quien mira, de cuerpo entero, si su muñeco no se puede",
  "sitio/munecos.ts": "la lista de la página de comprobar, si el aparato no puede con los muñecos",
  "sitio/piezas.ts": "quien ganó, en la página de comprobar, en la del evento y en la del Amigo secreto, si no hay 3D",
  "ui/espera-viva/micro/index.ts": "si el aparato no puede con los muñecos",
  "ui/mundo/persona.ts": "quien salió en el stand, que no tiene premio que mostrar, si su muñeco no se puede",
  "ui/mundo/publico.ts": "los gestos de la gente donde no hay 3D",
  "ui/mundo/retratos.ts": "si el retrato no se puede",
  "ui/participante-vestido.ts": "quien juega desde su celular, de cuerpo entero, si su muñeco no se puede",
  "ui/show/gentio.ts": "en los juegos, si a alguien le falta su retrato",
  "ui/ventanas/dibujos.ts": "de cuerpo entero, si su muñeco no se puede",
  "ui/video/burbuja.ts": "quien ganó, si su muñeco no se puede",
  "ui/video/panel.ts": "quien ganó, si su muñeco no se puede",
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
