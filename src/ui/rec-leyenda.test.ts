import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

describe("la leyenda de la estrella del selector", () => {
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

  it("el HTML la trae bajo el título Juego, con la estrella decorativa y su texto", () => {
    const desde = html.indexOf('id="pick-label"');
    const hasta = html.indexOf('id="rec-head"', desde);
    const bloque = html.slice(desde, hasta);
    expect(bloque).toContain('id="rec-leyenda"');
    expect(bloque).toContain('<i aria-hidden="true">★</i>');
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

  it("la hoja la muestra solo cuando el selector tiene una tarjeta con estrella", () => {
    // Ocultar por defecto y mostrar con :has(.rec-tag): lo decide el CSS, sin tocar freeze.ts.
    expect(css).toMatch(/\.rec-leyenda\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/#sec-frozen:has\(#gamepick \.rec-tag\) \.rec-leyenda\s*\{[^}]*display:\s*block/);
  });

  it("se esconde con el selector en el Amigo secreto y mientras arranca una ronda de stand", () => {
    const amigo = /html\[data-modo-lista="amigo"\] :is\(([^)]*)\)\s*\{\s*display: none !important;/.exec(css)?.[1] ?? "";
    expect(amigo).toContain("#rec-leyenda");
    expect(css).toContain('body[data-stand-arrancando="1"] #rec-leyenda');
  });
});
