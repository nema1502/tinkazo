// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { T } from "./i18n";

/** Va aparte de `i18n.test.ts` porque lee cada texto como lo lee la página, con el lector de HTML del navegador. */
describe("las comillas de los textos", () => {
  it("en los textos fijos, las comillas dobles quedan solo en el aviso de marca de Stellar, que es el texto legal aprobado", () => {
    // Un botón, una opción de otra aplicación o una palabra citada se nombran sin comillas (docs/marca.md). Fuera de
    // las etiquetas de HTML, que llevan las suyas en los atributos. Los textos que llevan adentro algo que pegó la
    // persona son funciones y no entran acá: el único con comillas es pegSueltas, que tiene su prueba en `i18n.test.ts`.
    const conComillas: string[] = [];
    const soloElTexto = (x: string): string => new DOMParser().parseFromString(x, "text/html").body.textContent ?? "";
    for (const l of ["es", "en"] as const) {
      for (const [k, v] of Object.entries(T[l])) {
        const textos = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
        if (textos.some((x) => /["“”„]/.test(soloElTexto(x)))) conComillas.push(`${l}.${k}`);
      }
    }
    expect(conComillas).toEqual(["en.tmStellarMarca"]);
  });
});
