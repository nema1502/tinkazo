/**
 * La sección Dejá tu cuenta lista de docs/ux.md escribe los dos límites aceptados de la salida de una espera: el de
 * las dos pestañas y el de Volver a cargar antes de que exista la espera del pedido (issue 317).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ux = (): string => readFileSync(new URL("../../docs/ux.md", import.meta.url), "utf8");

describe("docs/ux.md escribe los dos límites aceptados de la salida de la espera", () => {
  it("dice que antes de la espera del pedido, Volver a cargar puede llevar a Cerrar sesión", () => {
    const doc = ux();
    const desde = doc.indexOf("**Una espera con salida");
    const hasta = doc.indexOf("**Al primer sello oficial", desde);
    expect(desde).toBeGreaterThan(-1);
    expect(hasta).toBeGreaterThan(desde);
    const seccion = doc.slice(desde, hasta);
    expect(seccion).toContain("la salida es Volver a cargar. Quien la toca ahí puede caer en el camino directo");
    expect(seccion).toContain("a la segunda vez sin pedido, ver Cerrar sesión. Límite aceptado.");
  });
});
