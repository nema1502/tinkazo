import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { imagenDelMundo, MUNDOS } from "./imagenes";

describe("el código del mundo", () => {
  const DIR = new URL("./", import.meta.url);
  const fuentes = readdirSync(DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => [f, readFileSync(new URL(f, DIR), "utf8")] as const);

  it("no usa azar propio ni mete texto como HTML", () => {
    expect(fuentes.length).toBeGreaterThan(6);
    for (const [f, src] of fuentes) {
      expect(src.replace(/\/\*[\s\S]*?\*\//g, ""), f).not.toMatch(/Math\.random|innerHTML|insertAdjacentHTML/);
    }
  });

  it("no trae three.js ni PixiJS: los navegadores que lo usan no los pueden correr", () => {
    for (const [f, src] of fuentes) expect(src, f).not.toMatch(/from "(?:three|pixi\.js)|from "\.\.\/pixi\/(?:stage|kit\/anfitrion|kit\/crear)"|from "\.\.\/tres\/motor"/);
  });

  it("los juegos que no salen del kit anotan quiénes siguen al armarse: el relevo no trae de vuelta a quien ya salió", () => {
    for (const j of ["sapo", "trompo", "pinata", "wheel"]) expect(readFileSync(new URL(`../pixi/${j}.ts`, DIR), "utf8"), j).toMatch(/^ {2}exponerNino\(\{$/m);
  });

  it("la foto de la pista va tan alta como dice la cuenta de la cámara", () => {
    const css = readFileSync(new URL("mundo.css", DIR), "utf8"), cuenta = readFileSync(new URL("acomodar.ts", DIR), "utf8");
    expect(css).toMatch(/\.mundo-pista \{[^}]*height: 112%;[^}]*transform-origin: 50% 100%/);
    expect(cuenta).toMatch(/ALTO_DE_LA_FOTO = 1\.12\b/);
  });

  it("con muchos ganadores, cuántos más va debajo de las dos columnas y no en una tercera", () => {
    const css = readFileSync(new URL("mundo.css", DIR), "utf8"), regla = css.slice(css.indexOf(".mundo-muchos > .mundo-mas {")).split("}")[0];
    expect(regla).toContain("grid-column: 1 / 3");
    expect(regla).toContain("grid-row: calc(var(--renglones, 5) + 3)");
  });

  it("cada juego del selector tiene su imagen, de noche y de día", () => {
    const hay = new Set(readdirSync(new URL("../../../public/juegos/mundo/", import.meta.url)));
    for (const j of MUNDOS) for (const oscuro of [true, false]) expect(hay.has(imagenDelMundo(j, oscuro).split("/").pop() as string), `${j} ${oscuro}`).toBe(true);
    expect(imagenDelMundo("tombola", true)).toBe("/juegos/mundo/race.webp");
    // La carrera de noche es de noche en los dos temas.
    expect(imagenDelMundo("salar", false)).toBe("/juegos/mundo/salar.webp");
  });
});
