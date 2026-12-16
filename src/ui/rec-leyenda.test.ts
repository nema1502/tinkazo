// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { T } from "../i18n";

describe("la leyenda de la estrella del selector", () => {
  const html = readFileSync("index.html", "utf8");
  const css = readFileSync("src/styles.css", "utf8");

  it("el HTML la trae bajo el título Juego, con la estrella decorativa y su texto", () => {
    const desde = html.indexOf('id="pick-label"');
    const hasta = html.indexOf('id="rec-head"', desde);
    const bloque = html.slice(desde, hasta);
    expect(bloque).toContain('id="rec-leyenda"');
    // La estrella es la misma insignia .rec-tag de las tarjetas, decorativa: el texto lo dice la línea.
    expect(bloque).toContain('<em class="rec-tag" aria-hidden="true">★</em>');
    expect(bloque).toContain('data-i="recLeyenda"');
    // El texto de partida es el del diccionario en español, para que sin traducción no quede otro.
    expect(bloque).toContain(String(T.es.recLeyenda));
  });

  it("la clave existe como cadena en español y en inglés y no contradice a la espera en grande", () => {
    for (const l of ["es", "en"] as const) expect(typeof T[l].recLeyenda, l).toBe("string");
    // La espera habla de personas con la cantidad exacta; esta línea dice esta cantidad, sin número.
    expect(String(T.es.recLeyenda)).toContain("personas");
    expect(String(T.en.recLeyenda)).toContain("people");
    expect(String(T.en.espRecomendadas)).toContain("people");
  });

  // La regla que enciende la línea, tal como está escrita en la hoja: el selector entero y su cuerpo.
  const regla = /^[ \t]*(#[^\s{},]*:has\([^)]*\)[^{}\n]*\.rec-leyenda)\s*\{([^}]*)\}/m.exec(css);

  const selector = (regla?.[1] ?? "").trim();

  it("la hoja la oculta por defecto y la enciende con una regla :has(.rec-tag)", () => {
    expect(css).toMatch(/\.rec-leyenda\s*\{[^}]*display:\s*none/);
    expect(regla, "la regla con :has() que muestra la línea").not.toBeNull();
    expect(regla![2] ?? "").toMatch(/display:\s*flex/);
  });

  describe("el comportamiento, con el selector de la hoja contra un DOM", () => {
    // jsdom 26 entiende :has() en querySelector, así que se prueba el selector de verdad y no solo su texto.
    // Lo que no mide es el dibujo (la hoja no se aplica en jsdom): eso lo mira el auditor de interfaz en el navegador.
    const armar = (conEstrella: boolean) => {
      const leyenda = /<p class="note rec-leyenda[^"]*"[\s\S]*?<\/p>/.exec(html)![0];
      document.body.innerHTML =
        `<section id="sec-frozen"><p id="pick-label">Juego</p>${leyenda}` +
        `<div id="gamepick"><button><span>Carrera</span>${conEstrella ? '<em class="rec-tag" aria-label="Recomendado">★</em>' : ""}</button></div></section>`;
    };
    afterEach(() => { document.body.innerHTML = ""; });

    it("con una tarjeta con estrella el selector de la regla encuentra la línea", () => {
      armar(true);
      expect(document.querySelector(selector)).toBe(document.getElementById("rec-leyenda"));
    });

    it("sin ninguna tarjeta con estrella no la encuentra, aunque la propia línea lleve su estrella", () => {
      armar(false);
      expect(document.querySelector(".rec-leyenda .rec-tag")).not.toBeNull();
      expect(document.querySelector(selector)).toBeNull();
    });

    it("cuando la estrella de la tarjeta se va (cambia la lista), la línea deja de coincidir", () => {
      armar(true);
      document.querySelector("#gamepick .rec-tag")!.remove();
      expect(document.querySelector(selector)).toBeNull();
    });
  });

  it("la estrella de la línea se ve igual que la de las tarjetas: las reglas de .rec-tag la alcanzan a las dos", () => {
    // Un solo juego de valores (fondo, borde, tamaño y color): la hoja amplía el selector en lugar de copiar colores.
    expect(css).toMatch(/\.gamepick \.rec-tag, \.rec-leyenda \.rec-tag \{\s*align-self[^}]*background: var\(--teal\)[^}]*border: 2px solid var\(--ink\)/);
    expect(css).toMatch(/\.gamepick \.rec-tag, \.rec-leyenda \.rec-tag \{ font-size: 18px/);
    expect(css).not.toMatch(/\.rec-leyenda i/);
  });

  it("se esconde con el selector en el Amigo secreto y mientras arranca una ronda de stand", () => {
    const amigo = /html\[data-modo-lista="amigo"\] :is\(([^)]*)\)\s*\{\s*display: none !important;/.exec(css)?.[1] ?? "";
    expect(amigo).toContain("#rec-leyenda");
    expect(css).toContain('body[data-stand-arrancando="1"] #rec-leyenda');
  });
});
