import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * El pie en el celular (punto 4 del pulido del sitio). Cada enlace ocupaba una
 * fila y el pie medía unos 540 px de alto: van en dos columnas que se acomodan
 * solas, sin bajar el blanco de toque de 44 px que mira `check-paginas.mjs`.
 */
describe("el pie en el celular", () => {
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");

  /** El bloque `@media` que empieza en `inicio`, con sus llaves parejas. */
  const bloqueMedia = (inicio: number): string => {
    let prof = 0;
    for (let i = inicio; i < css.length; i++) {
      if (css[i] === "{") prof++;
      else if (css[i] === "}") {
        prof--;
        if (prof === 0) return css.slice(inicio, i + 1);
      }
    }
    return "";
  };

  it("los enlaces del pie van en dos columnas y miden 44 px o más", () => {
    const medias = [...css.matchAll(/@media\s*\(\s*max-width:\s*700px\s*\)\s*\{/g)].map((m) => m.index ?? -1);
    expect(medias.length).toBeGreaterThan(0);
    const conPies = medias.map(bloqueMedia).filter((b) => b.includes("footer .pies"));
    expect(conPies.length).toBe(1);
    expect(conPies[0]).toMatch(/grid-template-columns:[^;]*repeat\(\s*2/);
    expect(conPies[0]).toMatch(/gap:\s*14px 10px/);
    // En celdas de 44 px, la letra respira: más aire entre filas y renglones
    // propios que no se pegan con los de la celda de al lado.
    expect(conPies[0]).toMatch(/padding-block:\s*6px/);
    expect(conPies[0]).toMatch(/line-height:\s*1\.25/);
    expect(conPies[0]).toMatch(/letter-spacing:\s*0\.06em/);
    // Con cantidad impar, el último enlace cruza las dos columnas en vez de
    // quedar solo abajo a la izquierda.
    expect(conPies[0]).toMatch(/a:last-child:nth-child\(odd\)[^}]*grid-column:\s*1\s*\/\s*-1/);
    const enlace = /\.pies a\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(enlace).toContain("min-height: 44px");
  });
});

/**
 * El pie corto (issue 266): cinco o seis enlaces a la vista y el resto en un plegado (`.pies-mas`). Sus reglas van
 * acotadas a los pies que llevan el plegado, para que el pie de un solo enlace de crear-campana y participar quede
 * como estaba.
 */
describe("el pie corto en la hoja", () => {
  const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
  const reglas = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: (m[1] ?? "").trim().replace(/\s+/g, " "),
    cuerpo: m[2] ?? "",
  }));
  /** Los cuerpos de las reglas con ese selector exacto. */
  const de = (selector: string): string[] => reglas.filter((r) => r.selector === selector).map((r) => r.cuerpo);

  it("las reglas comunes del pie son las de antes: sin letra nueva, y los enlaces en 14 px", () => {
    const [base] = de(".pies");
    const [enlace] = de(".pies a");
    expect(base).toContain("display: flex");
    for (const cuerpo of [base, enlace]) expect(cuerpo).not.toMatch(/font-family|text-transform|letter-spacing/);
    expect(enlace).toContain("font-size: 14px");
  });

  it("la letra del texto, sin versalitas, va solo en los pies con plegado", () => {
    const conLetra = reglas.filter((r) => r.selector.includes("pies") && /font-family|text-transform/.test(r.cuerpo));
    expect(conLetra.map((r) => r.selector).sort()).toEqual([".pies-mas", ".pies:has(> .pies-mas)"]);
    for (const { cuerpo } of conLetra) {
      expect(cuerpo).toContain("system-ui");
      expect(cuerpo).toContain("text-transform: none");
      expect(cuerpo).toContain("letter-spacing: normal");
    }
    // El tamaño, también acotado: con :has() los de la vista y por la clase los de adentro.
    expect(de(".pies:has(> .pies-mas) a")[0]).toContain("font-size: var(--letra-sec)");
    expect(de(".pies .pies-mas a")[0]).toContain("font-size: var(--letra-sec)");
  });

  it("las reglas del pie con :has() van solas: un navegador sin :has() descarta la regla entera", () => {
    const conHas = reglas.filter((r) => r.selector.includes("pies") && r.selector.includes(":has("));
    expect(conHas.length).toBeGreaterThan(0);
    for (const { selector } of conHas) expect(selector).not.toContain(",");
  });

  it("en el celular el pie con plegado va en fila corrida y el de un enlace sigue en la grilla", () => {
    expect(de("footer .pies:has(> .pies-mas)")[0]).toMatch(/display: flex;\s*gap: 6px/);
    expect(de("footer .pies")[0]).toMatch(/display: grid/);
    expect(de("footer .pies:has(> .pies-mas) a")[0]).toContain("letter-spacing: normal");
    expect(de("footer .pies .pies-mas a")[0]).toContain("letter-spacing: normal");
    // Sin :has() queda la grilla: el plegado en su fila y el último de la vista estirado si quedan impares.
    expect(de("footer .pies > .pies-mas")[0]).toContain("grid-column: 1 / -1");
    expect(de("footer .pies > a:nth-last-child(2):nth-child(odd)")[0]).toContain("grid-column: 1 / -1");
  });

  it("el resumen mide 44 px, se toca y no muestra el triángulo del navegador", () => {
    const [resumen] = de(".pies-mas > summary");
    expect(resumen).toContain("min-height: 44px");
    expect(resumen).toContain("cursor: pointer");
    expect(resumen).toContain("list-style: none");
    expect(de(".pies-mas > summary::-webkit-details-marker")[0]).toContain("display: none");
  });

  it("el + y el signo menos del resumen llevan texto alternativo vacío, con la forma vieja delante", () => {
    expect(css).toContain('.pies-mas > summary::before { content: "+"; content: "+" / "";');
    expect(css).toContain('.pies-mas[open] > summary::before { content: "\\2212"; content: "\\2212" / ""; }');
  });

  it("abierto, el plegado ocupa su fila, con el resumen centrado", () => {
    expect(de(".pies-mas[open]")[0]).toContain("flex: 1 1 100%");
    expect(de(".pies-mas[open]")[0]).toContain("text-align: center");
  });
});
