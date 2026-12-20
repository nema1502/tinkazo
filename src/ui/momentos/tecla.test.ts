// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../../i18n";

/**
 * Lo que dice la tecla de sellar con la herramienta por momentos (#626, parte 6): los nombres y los premios que se sellan, con
 * el singular cuando es uno. Sin cuenta, lo que destraba: Entrar para sellar, as\u00ed la ventana de entrar no es una sorpresa
 * despu\u00e9s de tocar Sellar (docs/ux.md, principio 9). Sin todo listo en la p\u00e1gina, lo de siempre.
 */

let tecla: typeof import("../boton-de-sellar");

/** Todo listo armado (la secci\u00f3n que pone `momentos.ts`) y el campo de cu\u00e1ntos ganan con `premios`. */
function conTodoListo(premios: number): void {
  document.body.innerHTML = `<section id="momento-listo"></section><input id="nw" type="hidden" value="${premios}" />`;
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
  it("dice los nombres y los premios que se sellan, con el singular cuando es uno", async () => {
    conTodoListo(3);
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar 10 nombres y 3 premios");
    conTodoListo(1);
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar 10 nombres y 1 premio");
    (await import("../../i18n")).setLang("en");
    expect(tecla.textoDeLaTecla("freeze")).toBe("Seal 10 names and 1 prize");
    conTodoListo(3);
    expect(tecla.textoDeLaTecla("freeze")).toBe("Seal 10 names and 3 prizes");
  });

  it("dice los premios de los renglones, que son los que se sellan, aunque el campo escondido pida más", () => {
    // Los renglones se acotan a las personas al llegar a los premios. El campo de siempre puede seguir pidiendo 8.
    conTodoListo(8);
    const filas = document.createElement("ol");
    filas.id = "momento-premios-filas";
    for (let i = 1; i <= 3; i++) {
      const input = document.createElement("input");
      input.dataset.fila = String(i - 1);
      filas.append(input);
    }
    document.body.append(filas);
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar 10 nombres y 3 premios");
    // Sin renglones, el campo, pero nunca más premios que nombres.
    filas.remove();
    conTodoListo(12);
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar 10 nombres y 10 premios");
  });

  it("sin cuenta dice lo que destraba, Entrar para sellar, y no la tecla de sellar", async () => {
    conTodoListo(3);
    expect(tecla.textoDeLaTecla("sigEntrarSellar")).toBe("Entrar para sellar");
    (await import("../../i18n")).setLang("en");
    expect(tecla.textoDeLaTecla("sigEntrarSellar")).toBe(T.en.sigEntrarSellar);
  });

  it("con Turnos dice lo de ese modo", () => {
    conTodoListo(3);
    tecla.anotarLaCuenta(10, "turnos");
    expect(tecla.textoDeLaTecla("freeze")).toBe("Sellar los 10 turnos");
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
      for (const clave of ["momTecla", "momTeclaUno"]) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2013]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });

  it("docs/ux.md dice que con la bandera, sin cuenta, la tecla dice Entrar para sellar", () => {
    const ux = readFileSync(join(process.cwd(), "docs/ux.md"), "utf8");
    expect(ux).toContain("Con la herramienta por momentos (`?ficha=momentos`), sin cuenta la acci\u00f3n de Todo listo dice **\"Entrar para sellar\"**");
  });
});
