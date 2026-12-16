import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { directivas, leerVercel, politicasDe } from "../scripts/lib/politica-de-guiones.mjs";

// La política de contenido de cada ruta, como la manda Vercel (scripts/lib/politica-de-guiones.mjs).
const vercel = leerVercel("vercel.json");

/**
 * Todas las páginas del sitio, por la dirección con que se llega: las que se arman, las sueltas de public/, la portada, un
 * enlace corto y una dirección que no existe (que muestra 404.html). Ninguna está pensada para otro sitio: si algún día se
 * hace una para incrustar, va con su propia regla en vercel.json y sale de esta lista con el motivo.
 */
const paginas = [
  "/",
  "/c/abc123",
  "/no-existe",
  ...readdirSync(".").filter((f) => f.endsWith(".html")).map((f) => `/${f}`),
  ...readdirSync("public").filter((f) => f.endsWith(".html")).map((f) => `/${f}`),
];

describe("quién puede poner una página del sitio dentro de un marco", () => {
  it("la lista mira las páginas donde se entra y se firma", () => {
    for (const r of ["/", "/index.html", "/participar.html", "/crear-campana.html", "/equipos.html", "/confirmar.html"]) expect(paginas).toContain(r);
  });

  it.each(paginas)("%s solo se enmarca dentro del mismo sitio", (ruta) => {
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
