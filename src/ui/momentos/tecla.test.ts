// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../../i18n";

/**
 * Lo que dice la tecla de sellar con la mesa por momentos (#626): cuántos nombres sella, sin los premios, que están al lado en
 * sus renglones. Sin cuenta, lo que destraba: Entrar para sellar, así la ventana de entrar no es una sorpresa después de tocar
 * Sellar (docs/ux.md, principio 9). Sin la mesa en la página, lo de siempre.
 */

let tecla: typeof import("../boton-de-sellar");

/** La mesa armada (la sección que pone `momentos.ts`) y el campo de cuántos ganan con `premios`. */
function conTodoListo(premios: number): void {
  document.body.innerHTML = `<section id="momento-mesa"></section><input id="nw" type="hidden" value="${premios}" />`;
}

beforeEach(async () => {
  vi.resetModules();
  (await import("../../i18n")).setLang("es");
  tecla = await import("../boton-de-sellar");
  tecla.anotarLaCuenta(10, "nombres");
});
afterEach(() => {
  document.body.innerHTML = "";
});

describe("la tecla de sellar, por momentos", () => {
  it("dice cuántos nombres sella, sin los premios, que están al lado en sus renglones", async () => {
    conTodoListo(3);
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar 10 nombres");
    conTodoListo(1);
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar 10 nombres");
    (await import("../../i18n")).setLang("en");
    expect(tecla.textoDeLaTecla("freeze")).toBe("Seal 10 names");
  });

  it("sin cuenta dice lo que destraba, Entrar para sellar, y no la tecla de sellar", async () => {
    conTodoListo(3);
    expect(tecla.textoDeLaTecla("sigEntrarSellar")).toBe("Entrar para sellar");
    (await import("../../i18n")).setLang("en");
    expect(tecla.textoDeLaTecla("sigEntrarSellar")).toBe(T.en.sigEntrarSellar);
  });

  it("con Turnos, Amigo secreto, equipos o participaciones dice cuántos y qué son, sin el artículo", async () => {
    conTodoListo(3);
    const dice = (clase: Parameters<typeof tecla.anotarLaCuenta>[1]): string => {
      tecla.anotarLaCuenta(10, clase);
      return tecla.textoDeLaTecla("freeze");
    };
    expect([dice("turnos"), dice("amigos"), dice("equipos"), dice("participaciones")]).toEqual(["Sellar 10 turnos", "Sellar 10 amigos", "Sellar 10 equipos", "Sellar 10 participaciones"]);
    (await import("../../i18n")).setLang("en");
    expect([dice("turnos"), dice("amigos"), dice("equipos")]).toEqual(["Seal 10 turns", "Seal 10 friends", "Seal 10 teams"]);
  });

  it("sin la herramienta por momentos, lo de siempre: cu\u00e1ntos nombres, con cuenta o sin ella", () => {
    document.body.innerHTML = `<input id="nw" type="hidden" value="3" />`;
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar los 10 nombres");
    expect(tecla.textoDeLaTecla("sigEntrarSellar")).toBe("Sellar los 10 nombres");
  });

  it("con menos de dos nombres dice lo que falta, como siempre", () => {
    conTodoListo(3);
    tecla.anotarLaCuenta(1, "nombres");
    expect(tecla.textoDeLaTecla("freezeHintUno")).toBe(T.es.freezeHintUno);
  });

  it("los textos nuevos est\u00e1n en los dos idiomas y siguen la forma de escribir de la casa", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of ["momTeclaNombres"]) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2013]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });

  it("docs/ux.md dice que con la bandera, sin cuenta, la tecla dice Entrar para sellar", () => {
    const ux = readFileSync(join(process.cwd(), "docs/ux.md"), "utf8");
    expect(ux).toContain("Con la mesa por momentos (`?ficha=momentos`), sin cuenta la tecla de la mesa dice **\"Entrar para sellar\"**");
  });
});
