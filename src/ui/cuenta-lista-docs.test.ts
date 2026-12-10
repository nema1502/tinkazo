/**
 * La sección Dejá tu cuenta lista de docs/ux.md escribe los dos límites aceptados de la salida de una espera, en el orden
 * del párrafo: el de las dos pestañas y el de Volver a cargar antes de que exista la espera del pedido (issue 317), y
 * después lo que pasa sin conexión: no se ofrece Volver a cargar y el pie lo dice sin cambiar la acción principal.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

const ux = (): string => readFileSync(new URL("../../docs/ux.md", import.meta.url), "utf8");

function seccion(): string {
  const doc = ux();
  const desde = doc.indexOf("**Una espera con salida");
  const hasta = doc.indexOf("**Al primer sello oficial", desde);
  expect(desde).toBeGreaterThan(-1);
  expect(hasta).toBeGreaterThan(desde);
  return doc.slice(desde, hasta);
}

describe("docs/ux.md escribe lo que fija la salida de la espera", () => {
  it("dice que antes de la espera del pedido, Volver a cargar puede llevar a Cerrar sesión, como límite aceptado", () => {
    const s = seccion();
    expect(s).toContain("la salida es Volver a cargar. Quien la toca ahí puede caer en el camino directo");
    expect(s).toContain("a la segunda vez sin pedido, ver Cerrar sesión. Límite aceptado.");
  });

  it("el límite aceptado no corta el hilo de Deja esa espera: va después de que la cadena sigue sola", () => {
    const s = seccion();
    const recargarAhi = s.indexOf("llevaría a pedir que cierre sesión.");
    const deja = s.indexOf("Deja esa espera:");
    const sigueSola = s.indexOf("la cadena sigue sola.", deja);
    const limite = s.indexOf("Límite aceptado.");
    expect(recargarAhi).toBeGreaterThan(-1);
    expect(deja).toBe(recargarAhi + "llevaría a pedir que cierre sesión. ".length);
    expect(sigueSola).toBeGreaterThan(deja);
    expect(limite).toBeGreaterThan(sigueSola);
  });

  it("dice que sin conexión no se ofrece Volver a cargar y que el pie lo dice con el texto de la pantalla", () => {
    const s = seccion();
    const frase = `Sin conexión no se ofrece Volver a cargar, y el pie lo dice (${T.es.clSinRedEspera})`;
    expect(s).toContain(frase);
    expect(s).toContain("sin cambiar la acción principal ni el foco");
    // Va después del límite aceptado, no en medio del hilo.
    expect(s.indexOf(frase)).toBeGreaterThan(s.indexOf("Límite aceptado."));
  });
});
