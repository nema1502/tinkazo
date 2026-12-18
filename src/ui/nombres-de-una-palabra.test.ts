// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

/**
 * Los botones de la ficha y del resultado que muestran una sola palabra (el ícono lo pone la hoja de estilos y el lector no
 * lo lee) llevan un nombre completo para el lector. El nombre empieza con la palabra que se ve, así quien maneja la página con
 * la voz la nombra como la lee, y en los dos idiomas.
 */
const html = readFileSync("index.html", "utf8");
const doc = new DOMParser().parseFromString(html, "text/html");

/** El control que recibe el foco y la clave de la palabra que se ve. */
const CASOS: Array<{ selector: string; visible: string }> = [
  { selector: "#btn-cambiar", visible: "cambiarJuego" },
  { selector: "#btn-nombre-sorteo", visible: "nombreDelSorteo" },
  { selector: "#btn-rules-pre", visible: "basesCorto" },
  { selector: "#logo-input", visible: "logoPoner" },
  { selector: "#logo-cambiar", visible: "logoCambiar" },
  { selector: "#btn-sello", visible: "selloVer" },
  { selector: "#btn-sello-espera", visible: "selloVer" },
  { selector: "#btn-registro", visible: "grabVer" },
];

const dic = (l: "es" | "en"): Record<string, unknown> => T[l] as unknown as Record<string, unknown>;

describe("los botones de una palabra tienen un nombre completo para el lector", () => {
  for (const { selector, visible } of CASOS) {
    it(`${selector}: empieza con la palabra que se ve y dice más, en es y en en`, () => {
      const el = doc.querySelector<HTMLElement>(selector);
      expect(el, selector).not.toBeNull();
      const clave = el?.dataset.iAria ?? "";
      expect(clave, selector).not.toBe("");
      for (const l of ["es", "en"] as const) {
        const nombre = dic(l)[clave];
        const palabra = dic(l)[visible];
        expect(typeof nombre, `${l}.${clave}`).toBe("string");
        expect(typeof palabra, `${l}.${visible}`).toBe("string");
        expect(String(nombre).toLowerCase().startsWith(String(palabra).toLowerCase()), `${l}: ${String(nombre)}`).toBe(true);
        expect(String(nombre).length).toBeGreaterThan(String(palabra).length);
      }
      // El de la página es el de español, para quien la lee antes de que corra el código.
      expect(el?.getAttribute("aria-label")).toBe(dic("es")[clave]);
    });
  }

  it("el inglés de esos nombres va sin tildes ni eñes", () => {
    for (const { selector } of CASOS) {
      const clave = doc.querySelector<HTMLElement>(selector)?.dataset.iAria ?? "";
      expect(String(dic("en")[clave] ?? "")).toMatch(/^[\x20-\x7e]+$/);
    }
  });
});
