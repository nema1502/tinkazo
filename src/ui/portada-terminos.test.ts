// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Los términos se aceptan al entrar. Con Google, entrar va directo y no abre la ventana de entrar: por eso cada botón de
 * entrar de la portada y del final de la demostración lleva debajo la línea chica de los términos, la misma de arriba.
 */
describe("cada botón de entrar de la portada lleva la línea de los términos", () => {
  const html = readFileSync("index.html", "utf8");
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("después del grupo de cada botón de entrar va la línea de los términos", () => {
    const botones = [...doc.querySelectorAll("[data-cta-entrar]")];
    expect(botones.length).toBeGreaterThanOrEqual(3);
    for (const b of botones) {
      const grupo = b.closest(".hero-ctas");
      expect(grupo, b.outerHTML.slice(0, 80)).not.toBeNull();
      // La línea puede ir pegada al grupo o después de la línea de otras formas de entrar.
      let siguiente = grupo?.nextElementSibling ?? null;
      while (siguiente && !siguiente.classList.contains("hero-terminos") && siguiente.classList.contains("hero-otras")) siguiente = siguiente.nextElementSibling;
      expect(siguiente?.classList.contains("hero-terminos"), b.closest("section, div.demo-fin")?.className ?? "").toBe(true);
      expect(siguiente?.getAttribute("data-i-html")).toBe("entrarTerminos");
    }
  });

  it("sobre el morado de la portada y la demo, y el naranja de la herramienta, la línea va del color de la letra de ahí", () => {
    const css = readFileSync("src/styles.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // Cada línea de los términos que va dentro de un bloque con fondo de color.
    const fondos = [...new Set([...doc.querySelectorAll(".hero-terminos")].map((p) => p.closest(".portada-fin, .demo-fin")?.classList[0]).filter(Boolean))];
    expect(fondos.sort()).toEqual(["demo-fin", "portada-fin"]);
    for (const f of fondos) {
      const regla = css.split("}").find((r) => (r.split("{")[0] ?? "").split(",").some((s) => s.trim() === `.${f} .hero-terminos`)) ?? "";
      expect(regla, f).toMatch(/color:\s*inherit/);
    }
  });
});
