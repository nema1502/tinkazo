import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Lo que se toca en la ficha, en el celular, y lo que el archivo de Luma promete, también para quien no ve el title. */
const css = readFileSync("src/ficha.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const html = readFileSync("index.html", "utf8");

describe("los nombres en columnas, en una pantalla táctil", () => {
  it("cada renglón mide 44 px de alto: el toque lleva el cursor a ese nombre", () => {
    const tactil = /@media \(pointer: coarse\) \{([\s\S]*?)\n  \}/.exec(css)?.[1] ?? "";
    expect(tactil).toMatch(/\.cuadro-columnas li \{[^}]*min-height: 44px;/);
  });
});

describe("el archivo de Luma no sale del navegador", () => {
  it("el botón de elegirlo lo dice al lector de pantalla, no solo en el title", () => {
    expect(html).toMatch(/<input id="csv-luma" type="file" accept="\.csv" class="sr-only" aria-describedby="luma-privado" \/>/);
    expect(html).toMatch(/<p class="sr-only" id="luma-privado" data-i="lumaP3">El archivo no sale de tu navegador\.<\/p>/);
  });
});
