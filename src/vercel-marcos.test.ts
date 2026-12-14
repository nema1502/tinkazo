import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { directivas, leerVercel, politicasDe } from "../scripts/lib/politica-de-guiones.mjs";

// La política de contenido de cada ruta, como la manda Vercel (scripts/lib/politica-de-guiones.mjs).
const vercel = leerVercel("vercel.json");

describe("quién puede poner una página del sitio dentro de un marco", () => {
  it.each(["/participar.html", "/crear-campana.html"])("%s solo se enmarca dentro del mismo sitio", (ruta) => {
    const politicas = politicasDe(vercel, ruta);
    expect(politicas).toHaveLength(1);
    expect(directivas(politicas[0] ?? "").get("frame-ancestors")).toEqual(["'self'"]);
  });

  it("la vista en vivo sigue andando: la página que la enmarca es del mismo sitio", () => {
    const entrada = readFileSync("src/campana/crear/panel.ts", "utf8");
    expect(entrada).toContain("/participar.html?vista=previa");
    // La que enmarca (crear-campana) deja marcos del mismo sitio, y la enmarcada (participar) se deja enmarcar por él.
    expect(directivas(politicasDe(vercel, "/crear-campana.html")[0] ?? "").get("frame-src")).toContain("'self'");
  });
});
