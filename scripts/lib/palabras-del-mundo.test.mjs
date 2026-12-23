// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contarPalabras, sonda } from "./palabras-a-la-vista.mjs";

/** El medidor de texto en la pantalla del mundo (#773): los títulos que se animan letra por letra son una palabra, y los nombres no cuentan. */

const caja = { width: 40, height: 20, x: 10, y: 10, top: 10, left: 10, right: 50, bottom: 30, toJSON: () => ({}) };
const leer = (html) => {
  document.body.innerHTML = html;
  return JSON.parse(window.eval(sonda())).map((x) => x.texto);
};

beforeEach(() => {
  // Sin esto jsdom deja la opacidad en blanco, y el medidor la lee como transparente.
  document.head.innerHTML = "<style>* { opacity: 1 }</style>";
  // jsdom no mide ni pinta: todo lo que está ocupa lugar y nada lo tapa.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(caja);
  Object.assign(Range.prototype, { getClientRects: () => [caja], getBoundingClientRect: () => caja });
  Object.assign(document, { elementFromPoint: () => null });
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("las palabras de la pantalla del mundo", () => {
  it("un título escrito letra por letra cuenta como sus palabras, y no como sus letras", () => {
    const palabra = (dice) => `<span class="mu-palabra">${[...dice].map((l) => `<span class="mu-letra">${l}</span>`).join("")}</span>`;
    const van = leer(`<h2>${palabra("Carrera")} ${palabra("de")} ${palabra("llamas")}</h2>`);
    expect(van.filter(Boolean)).toEqual(["Carrera", "de", "llamas"]);
    expect(contarPalabras(van.join(" "))).toBe(3);
  });

  it("los números sueltos de una fila siguen contando de a uno", () => {
    expect(leer(`<p><b>2</b><b>7</b></p>`)).toEqual(["2", "7"]);
  });

  it("no cuenta a la gente ni sus premios, y sí la palabra del botón que suma uno", () => {
    expect(
      leer(
        `<ol class="mu-renglones"><li>Ana Rojas</li></ol><button class="mu-premio mu-salio"><span class="mu-n">Ana Rojas</span><span class="mu-de-que">Termo</span></button>` +
          `<button class="mu-premio mu-mas"><span class="mu-n">Premio</span></button><div class="mi-globo">Hola, Ana</div>`,
      ),
    ).toEqual(["Premio"]);
  });
});
