// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

/**
 * Para quién (#264): cada una de las cuatro tarjetas lleva un dibujo en SVG en línea dentro de su cuadro de color
 * (`.cards3 .ico`), con el mismo trazo que los íconos de los modos de Sortear y escondido para los lectores de pantalla:
 * el título de la tarjeta ya dice lo que es. Los colores salen de variables, para que se vea bien en los dos temas.
 */
const html = readFileSync("index.html", "utf8");
const css = readFileSync("src/styles.css", "utf8");

const cuerpo = (): string => html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
const tarjetas = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("#para-quien .cards3 > article")];

beforeEach(() => {
  document.body.innerHTML = cuerpo();
});

describe("los dibujos de Para quién", () => {
  it("cada una de las cuatro tarjetas trae un solo dibujo en línea, escondido para los lectores de pantalla", () => {
    const lista = tarjetas();
    expect(lista).toHaveLength(4);
    for (const t of lista) {
      const ico = t.firstElementChild;
      expect(ico?.matches("span.ico"), t.textContent ?? "").toBe(true);
      expect(ico?.getAttribute("aria-hidden")).toBe("true");
      const svgs = [...(ico?.querySelectorAll("svg") ?? [])];
      expect(svgs).toHaveLength(1);
      expect(svgs[0]?.getAttribute("focusable")).toBe("false");
    }
  });

  it("el trazo es el de los íconos de los modos de Sortear", () => {
    const modo = document.querySelector("#btn-modo-sorteo svg.modo-ico");
    const trazo = modo?.querySelector("[stroke-width]")?.getAttribute("stroke-width");
    expect(trazo).toBe("2");
    for (const t of tarjetas()) {
      const svg = t.querySelector(".ico svg");
      expect(svg?.getAttribute("viewBox")).toBe(modo?.getAttribute("viewBox"));
      expect(svg?.getAttribute("fill")).toBe("none");
      expect(svg?.getAttribute("stroke")).toBe("currentColor");
      expect(svg?.getAttribute("stroke-width")).toBe(trazo);
      expect(svg?.getAttribute("stroke-linejoin")).toBe("round");
    }
  });

  it("sin imágenes externas ni colores fijos: todo sale de currentColor y de las variables del tema", () => {
    for (const t of tarjetas()) {
      const svg = t.querySelector(".ico svg");
      expect(svg).not.toBeNull();
      expect(svg?.querySelector("image, use, text, foreignObject")).toBeNull();
      expect(svg?.outerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|href=/i);
      for (const el of svg?.querySelectorAll("[fill], [stroke]") ?? []) {
        for (const atr of ["fill", "stroke"]) {
          const v = el.getAttribute(atr);
          if (v !== null) expect(v, el.outerHTML).toMatch(/^(none|currentColor|var\(--[a-z-]+\))$/);
        }
      }
    }
    // El color del trazo sobre el cuadro de color es una variable del tema, y el dibujo cabe en el cuadro.
    const regla = /\.cards3 \.ico svg\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(regla).toMatch(/color:\s*var\(--on-accent\)/);
    expect(regla).toMatch(/width:\s*\d+px/);
    expect(regla).toMatch(/height:\s*\d+px/);
  });

  it("los textos de las cuatro tarjetas no cambian", () => {
    expect(tarjetas().map((t) => [t.querySelector("h3")?.textContent, t.querySelector("p")?.textContent])).toEqual([
      ["Meetups y comunidades", "El sorteo del final, con el proyector y todos mirando. Subís el CSV de Luma y sorteás solo entre los que vinieron."],
      ["Aulas y talleres", "Quién expone primero, quién se lleva el libro. Sin que nadie diga que lo eligió a su antojo."],
      ["Equipos de trabajo", "Sorteá el regalo de fin de año o el orden de los turnos, con un resultado que cualquiera revisa."],
      ["Ferias y eventos", "Premios para quienes vinieron, sin papeleo ni sospechas. Participar es gratis, siempre."],
    ]);
  });
});
