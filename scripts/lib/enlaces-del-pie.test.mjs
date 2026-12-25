import { describe, expect, it } from "vitest";
import { HREF_EMPRESAS } from "./entrada-empresas.mjs";
import { evaluarEnlacesDelPie } from "./enlaces-del-pie.mjs";

const PAGINAS = ["juegos", "precios"];
const PIE = ["/juegos.html", "/precios.html", HREF_EMPRESAS, "/blog", "/en/blog", "https://example.org/codigo", "https://example.org/fotos", "https://example.org/opinion", "mailto:hola@example.org", "https://example.org/empleos", "https://example.org/avisos"];

describe("los enlaces del pie, para check-paginas", () => {
  it("pasa con cada página, el blog y los seis de siempre, una vez cada uno", () => {
    expect(evaluarEnlacesDelPie(PIE, PAGINAS)).toEqual({ ok: true, detalle: "10 enlaces y 1 a la campaña" });
  });

  it("una página del blog lleva solo el de su idioma", () => {
    const suyo = PIE.filter((h) => h !== "/blog");
    expect(evaluarEnlacesDelPie(suyo, PAGINAS, ["/en/blog"]).ok).toBe(true);
    expect(evaluarEnlacesDelPie(PIE, PAGINAS, ["/en/blog"]).ok).toBe(false);
  });

  it("falla si falta una página o el blog, y dice cuál", () => {
    expect(evaluarEnlacesDelPie(PIE.filter((h) => h !== "/blog"), PAGINAS)).toEqual({ ok: false, detalle: "falta /blog" });
    expect(evaluarEnlacesDelPie(PIE.slice(1), PAGINAS)).toEqual({ ok: false, detalle: "falta /juegos.html" });
  });

  it("falla si el blog está dos veces", () => {
    expect(evaluarEnlacesDelPie([...PIE, "/blog"], PAGINAS)).toEqual({ ok: false, detalle: "está más de una vez: /blog" });
  });

  it("falla con un enlace de más", () => {
    expect(evaluarEnlacesDelPie([...PIE, "/otra.html"], PAGINAS).ok).toBe(false);
  });
});
