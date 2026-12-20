import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El botón de Google es un cuadro de su servicio (accounts.google.com/gsi), dibujado en claro. La página en oscuro declara
 * `color-scheme: dark`, y cuando el cuadro y la página no coinciden el navegador le pinta un fondo opaco: el botón salía
 * dentro de un rectángulo blanco en la ventana de entrar (#653). Con el cuadro en `color-scheme: light` su fondo queda
 * transparente en los dos temas. Medido en Chrome en tinkazo.app, en compu y en celular.
 */
describe("el botón de Google sin recuadro blanco en el tema oscuro", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const lineas = css.split("\n");

  it("el cuadro de Google va siempre en esquema claro", () => {
    const regla = lineas.find((l) => l.includes('iframe[src*="accounts.google.com/gsi"]'));
    expect(regla).toBeDefined();
    expect(regla).toMatch(/\{\s*color-scheme:\s*light;\s*\}/);
  });

  it("la regla no queda adentro de un bloque que la limite a un tema", () => {
    const i = lineas.findIndex((l) => l.includes('iframe[src*="accounts.google.com/gsi"]'));
    expect(i).toBeGreaterThan(-1);
    const linea = (k: number): string => lineas[k] ?? "";
    const sangria = (l: string): number => l.length - l.trimStart().length;
    // El bloque que la contiene es la primera línea de arriba con menos sangría que abre una llave.
    let j = i - 1;
    while (j >= 0 && !(sangria(linea(j)) < sangria(linea(i)) && linea(j).trimEnd().endsWith("{"))) j--;
    const bloque = j >= 0 ? linea(j) : "";
    expect(bloque).not.toMatch(/prefers-color-scheme|data-theme|\.dark|\.light/);
  });
});
