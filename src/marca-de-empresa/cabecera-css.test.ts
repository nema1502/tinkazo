import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * La fila de arriba con una marca puesta. En Mis sorteos lleva además Soy una empresa, Más, el idioma y la cuenta: si no da, cede el logo,
 * adentro de su ficha, y Más y el idioma pasan a su dibujo. Lee las reglas tal cual. En un navegador se midió desde 320 px.
 */
const hoja = readFileSync("src/marca-de-empresa/en-la-herramienta.css", "utf8");
const regla = (css: string, selector: string): string => {
  const desde = css.indexOf(`${selector} {`);
  return desde < 0 ? "" : css.slice(desde + selector.length + 2, css.indexOf("}", desde));
};

describe("la cabecera con una marca puesta", () => {
  it("un logo apaisado se achica con su ficha y nunca sale de ella", () => {
    const imagen = regla(hoja, ".tm-ficha img");
    expect(imagen).toContain("flex: 0 1 auto;");
    expect(imagen).toContain("min-width: 0;");
    expect(imagen).toContain("max-width: min(88px, 100%);");
    expect(regla(hoja, ".tm-ficha")).toContain("overflow: hidden;");
  });

  it("en Mis sorteos, en un celular angosto, Más y el idioma van en su dibujo, y solo con la marca puesta", () => {
    const angosta = hoja.slice(hoja.indexOf("@media (max-width: 389px)")), fila = 'body[data-vista="app"][data-tab="historial"] .s-cab .bar:has(#marca-puesta:not([hidden]))';
    expect(regla(angosta, fila)).toContain("padding: 0 8px;");
    const botones = regla(angosta, `${fila} :is(.mas-btn, .langs button)`);
    expect(botones).toContain("font-size: 0;");
    expect(botones).toContain("min-width: 44px;");
  });
});

describe("las tres puertas de Tu cuenta", () => {
  it("con la letra al 200 % van una debajo de la otra, y el puestito mide lo que los demás dibujos", () => {
    const suya = readFileSync("src/ingreso/ingreso.css", "utf8"), angosta = suya.slice(suya.indexOf("@media (max-width: 300px)"));
    expect(regla(angosta.slice(0, angosta.indexOf("@media", 1)), ".in-puertas:has(> :nth-child(3))")).toContain("grid-auto-flow: row;");
    expect(regla(suya, ".in-puerta > :is(.pv, .puestito)")).toContain("width: 50px; height: 50px;");
  });
});
