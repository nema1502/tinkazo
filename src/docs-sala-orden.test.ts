/**
 * Lo que dice el README de la sala sobre el orden en que se publican el sitio y la sala: la ventana para publicar la
 * sala es la misma que fija la sección de Tus campañas, y unir un pedido al sitio no espera a que termine una campaña
 * en curso porque la sala publicada no se reinicia.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const leer = (ruta: string): string => readFileSync(new URL(ruta, import.meta.url), "utf8").replace(/\s+/gu, " ");

describe("el orden en que se publican el sitio y la sala", () => {
  const readme = leer("../workers/sala/README.md");
  const desde = readme.indexOf("### En qué orden se publican el sitio y la sala");
  const hasta = readme.indexOf("### Publicar Tus campañas", desde);
  const seccion = readme.slice(desde, hasta);

  it("la sección existe y termina donde empieza la de Tus campañas", () => {
    expect(desde).toBeGreaterThan(-1);
    expect(hasta).toBeGreaterThan(desde);
  });

  it("la ventana de la sala es la de Tus campañas: sin ninguna campaña en abierta, cerrada o sellada, y antes del próximo evento", () => {
    expect(seccion).toContain(
      "en una ventana sin ninguna campaña en `abierta`, `cerrada` o `sellada`, y antes del próximo evento, porque",
    );
    expect(seccion).not.toContain("en una ventana sin campañas abiertas, porque");
  });

  it("dice que unir el sitio no espera una campaña en curso y que el sitio nuevo tiene que andar contra la sala publicada", () => {
    expect(seccion).toContain(
      "Unir un pedido al sitio no espera a que termine una campaña en curso: el sitio se publica igual, y la campaña sigue " +
        "contra la sala que ya estaba publicada, que no se reinicia. Por eso el sitio nuevo tiene que andar contra esa sala (orden 1).",
    );
  });
});
