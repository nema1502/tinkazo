import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Un nombre de hasta 60 letras sin un solo espacio (un apodo con guiones bajos, por ejemplo) tiene que poder partirse
 * donde haga falta: sin eso, ensancha la columna de la pantalla grande o se sale del ancho del celular. Cómo se ve
 * de verdad se mira con capturas.
 */
const css = readFileSync("src/styles.css", "utf8");

/** El bloque de una regla, por su selector exacto. */
function regla(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  expect(i, selector).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf("}", i));
}

describe("los nombres largos sin espacios", () => {
  it("en la lista de la pantalla grande se parten donde haga falta", () => {
    expect(regla(".sala-nombres li")).toContain("overflow-wrap: anywhere");
  });

  it("en la lista del celular de los juegos se parten donde haga falta", () => {
    expect(regla(".ji-p-lista li")).toContain("overflow-wrap: anywhere");
  });
});
