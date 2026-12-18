// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { escalaQueEntra } from "./logo-sorteo";

/**
 * El logo en la banda del show nunca se pisa con Sonido y Saltar: se achica hasta entrar en lo que dejan libre. La medida
 * en el navegador, de 320 a 1920 px y al girar el celular, la hace el guion de la banda. Acá, la cuenta: una pieza de
 * mentira con la placa que escala y Hecho con, que tiene un piso de letra.
 */

/** Una pieza en fila: la placa mide `placa * k`, el aire 0,45 de su alto y Hecho con no baja de `hecho`. */
const enFila = (placa: number, alto: number, hecho: number) => (k: number) => {
  const p = placa * k, h = alto * k;
  return { pieza: p + Math.max(10, h * 0.45) + Math.max(hecho, h * 0.3 * 4.5), placa: p };
};
/** En columna, Hecho con va debajo: la pieza mide lo más ancho de los dos. */
const enColumna = (placa: number, hecho: number) => (k: number) => ({ pieza: Math.max(placa * k, hecho), placa: placa * k });

describe("el logo de la banda del show se achica hasta entrar", () => {
  it("si entra, queda en su tamaño", () => {
    expect(escalaQueEntra(enFila(180, 30, 62), 400, 0.35, false)).toBe(1);
  });

  it("un apaisado entre 521 y 620 px, con Hecho con al lado: queda en lo libre, con su aire", () => {
    const medir = enFila(180, 30, 62);
    for (const libre of [150, 190, 220, 250]) {
      const k = escalaQueEntra(medir, libre, 0.35, false);
      expect(k).toBeLessThan(1);
      expect(medir(k).pieza).toBeLessThanOrEqual(libre + 0.5);
    }
  });

  it("en columna (celular) alcanza con que la placa entre, y nunca baja del piso", () => {
    const medir = enColumna(150, 70);
    const k = escalaQueEntra(medir, 90, 0.35, true);
    expect(medir(k).placa).toBeLessThanOrEqual(90.5);
    expect(k).toBeGreaterThanOrEqual(0.35);
    // Con lugar para nada, se queda en el piso: un logo de 21 px se lee, uno más chico no.
    expect(escalaQueEntra(enColumna(150, 70), 10, 0.35, true)).toBe(0.35);
  });

  it("deja la pieza dibujada con la escala que devuelve", () => {
    let ultima = 0;
    const k = escalaQueEntra((e) => ((ultima = e), enFila(180, 30, 62)(e)), 200, 0.35, false);
    expect(ultima).toBe(k);
  });

  it("la banda no usa un piso fijo de ancho ni decide una sola vez: se mide en el navegador y al girar", () => {
    const fuente = readFileSync("src/ui/logo-sorteo.ts", "utf8");
    expect(fuente).not.toMatch(/Math\.max\(60, innerWidth/);
    expect(fuente).toContain('addEventListener("resize", alCambiar);');
    expect(fuente).toContain('addEventListener("orientationchange", alCambiar);');
    // Si el logo no abre, vuelve la llama: la banda nunca queda sin la marca.
    expect(fuente).toMatch(/op\.alFallar = \(\) => \{[\s\S]{0,140}sacar\(\);/);
    const css = readFileSync("src/logo.css", "utf8");
    expect(css).toContain(".st-top.con-logo .st-actions { flex: none; margin-left: auto; }");
    expect(css).toMatch(/@media \(max-width: 700px\) \{\n  \.st-top\.con-logo \.st-actions \{ gap: 8px; \}/);
  });
});
