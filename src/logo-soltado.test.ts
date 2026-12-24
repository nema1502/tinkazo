// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { frenarLoSoltado } from "./logo-soltado";

/** Un archivo soltado donde nadie lo toma no se lleva a la persona de la página, con su campaña a medio armar. */
function evento(tipo: string, tipos: string[]): Event & { dataTransfer: { dropEffect: string } } {
  return Object.assign(new Event(tipo, { bubbles: true, cancelable: true }), { dataTransfer: { types: tipos, files: [], dropEffect: "copy" } });
}

beforeAll(frenarLoSoltado);

describe("soltar un archivo afuera de su lugar", () => {
  it("el navegador no lo abre, y el puntero dice que ahí no va", () => {
    const sobre = evento("dragover", ["Files"]), suelta = evento("drop", ["Files"]);
    document.body.dispatchEvent(sobre);
    document.body.dispatchEvent(suelta);
    expect([sobre.defaultPrevented, suelta.defaultPrevented, sobre.dataTransfer.dropEffect]).toEqual([true, true, "none"]);
  });

  it("lo que ya tomó una zona no se toca, y un texto arrastrado sigue como siempre", () => {
    const tomado = evento("dragover", ["Files"]), texto = evento("dragover", ["text/plain"]);
    const tomar = (e: Event): void => e.preventDefault();
    document.body.addEventListener("dragover", tomar);
    document.body.dispatchEvent(tomado);
    document.body.removeEventListener("dragover", tomar);
    document.body.dispatchEvent(texto);
    expect([tomado.dataTransfer.dropEffect, texto.defaultPrevented]).toEqual(["copy", false]);
  });

  it("Armá tu campaña lo pone, también con el mapa, Tu marca y la prueba a la vista", () => {
    expect(readFileSync("src/crear-campana.ts", "utf8")).toMatch(/^frenarLoSoltado\(\);$/m);
  });
});
