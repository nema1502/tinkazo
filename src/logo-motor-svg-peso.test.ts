// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import * as M from "./logo-motor";

/**
 * Un SVG chico que se repite a sí mismo: cada `use` copia un grupo que tiene diez `use` del de abajo, y con pocos renglones
 * el navegador tiene que dibujar miles de millones de figuras. Eso traba la pestaña al abrirlo, antes de que ningún tope de
 * puntos pueda cortarlo. Se cuenta lo que dibujaría, con las copias, y pasado el tope se dice Pesada. Un logo común con
 * algunas copias pasa como siempre.
 *
 * Y lo que ocupa una imagen abierta se suelta al cerrarla también cuando es el lienzo de un SVG, no solo una foto.
 */

const svg = (adentro: string): Document =>
  new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">${adentro}</svg>`, "image/svg+xml");

/** Diez niveles de diez copias cada uno: diez mil millones de figuras en unas cien etiquetas. */
function risas(niveles: number, por = 10, attr = "href"): string {
  let s = '<defs><rect id="n0" width="1" height="1"/>';
  for (let i = 1; i <= niveles; i++) s += `<g id="n${i}">${`<use ${attr}="#n${i - 1}"/>`.repeat(por)}</g>`;
  return s + `</defs><use ${attr}="#n${niveles}"/>`;
}

describe("un SVG que se repite a sí mismo", () => {
  it("diez niveles de diez copias se frenan como pesado", async () => {
    await expect(M.limpiarSvg(svg(risas(10)), M.LIMITE.pixeles)).rejects.toMatchObject({ motivo: "pesada" });
  });

  it("también con xlink:href", async () => {
    await expect(M.limpiarSvg(svg(risas(10, 10, "xlink:href")), M.LIMITE.pixeles)).rejects.toMatchObject({ motivo: "pesada" });
  });

  // Con el tope del sitio harían falta más de 20.000 etiquetas, y armarlas tarda casi un minuto: se prueba con un tope chico.
  it("muchísimas figuras sueltas, sin copias, también", async () => {
    const sueltas = (n: number): Document => svg('<rect width="1" height="1"/>'.repeat(n - 1));
    await expect(M.limpiarSvg(sueltas(301), M.LIMITE.pixeles, 300)).rejects.toMatchObject({ motivo: "pesada" });
    await M.limpiarSvg(sueltas(300), M.LIMITE.pixeles, 300);
  });

  it("el tope del sitio sigue siendo de 20.000 figuras", async () => {
    expect(M.TOPE_FIGURAS).toBe(20000);
    // Un grupo de cien figuras copiado muchas veces llega a la cuenta justa con pocas etiquetas.
    const justas = (n: number): Document => {
      const copias = Math.floor((n - 1) / 100) - 1;
      const sueltas = n - 1 - (copias + 1) * 100;
      return svg(`<defs><g id="c">${'<rect width="1" height="1"/>'.repeat(98)}</g></defs>${'<use href="#c"/>'.repeat(copias)}${'<rect width="1" height="1"/>'.repeat(sueltas)}`);
    };
    await expect(M.limpiarSvg(justas(20001), M.LIMITE.pixeles)).rejects.toMatchObject({ motivo: "pesada" });
    await M.limpiarSvg(justas(20000), M.LIMITE.pixeles);
  });

  it("un logo con algunas copias pasa, y las copias se quedan", async () => {
    const d = svg(risas(2, 6));
    await M.limpiarSvg(d, M.LIMITE.pixeles);
    expect(d.querySelectorAll("use")).toHaveLength(13);
  });

  it("una copia que se apunta a sí misma no cuelga la cuenta: el navegador no la dibuja", async () => {
    const d = svg('<g id="a"><rect width="1" height="1"/><use href="#a"/></g>');
    await M.limpiarSvg(d, M.LIMITE.pixeles);
    expect(d.querySelectorAll("rect")).toHaveLength(1);
  });
});

describe("cerrar una imagen abierta", () => {
  it("el lienzo de un SVG se suelta", () => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 600;
    M.cerrar({ src: c, w: 1200, h: 600, vectorial: true });
    expect([c.width, c.height]).toEqual([0, 0]);
  });
});

describe("una imagen incrustada en el CSS con otra forma de escribirla", () => {
  // La cabecera de un PNG de 40.000 x 40.000 puntos: pesa poco y se decodificaría entero al dibujar el SVG.
  const enorme = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAnEAAAJxACAYAAAA";
  const formas = {
    "image-set con una cadena": `image-set("${enorme}" 1x)`,
    "url escrito con un escape": `u\\72l(${enorme})`,
    "url con un escape adentro de data": `url(d\\61ta:image/png;base64,iVBORw0KGgo)`,
  };
  for (const [nombre, valor] of Object.entries(formas)) {
    it(`en un estilo: ${nombre}`, async () => {
      const d = svg(`<style>.a{mask-image:${valor}}</style><style>.b{fill:#f00}</style><rect class="a b" width="1" height="1"/>`);
      await M.limpiarSvg(d, M.LIMITE.pixeles);
      const css = [...d.querySelectorAll("style")].map((s) => s.textContent).join("");
      expect(css).not.toMatch(/data:|\\|image-set/i);
      // El estilo común se queda.
      expect(css).toContain(".b{fill:#f00}");
    });

    it(`en un atributo: ${nombre}`, async () => {
      const d = svg(`<rect style="mask-image:${valor.replace(/"/g, "'")}" mask="${valor.replace(/"/g, "'")}" fill="#0a0" width="1" height="1"/>`);
      await M.limpiarSvg(d, M.LIMITE.pixeles);
      const r = d.querySelector("rect")!;
      expect(r.outerHTML).not.toMatch(/data:|\\|image-set/i);
      expect(r.getAttribute("fill")).toBe("#0a0");
    });
  }

  it("una imagen incrustada que sí se mide se queda", async () => {
    const d = svg('<image href="#x"/><rect fill="url(#g)" width="1" height="1"/>');
    await M.limpiarSvg(d, M.LIMITE.pixeles);
    expect(d.querySelector("rect")?.getAttribute("fill")).toBe("url(#g)");
    expect(d.querySelector("image")?.getAttribute("href")).toBe("#x");
  });
});
