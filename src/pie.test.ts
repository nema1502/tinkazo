// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * El pie en el celular (punto 4 del pulido del sitio). Cada enlace ocupaba una
 * fila y el pie medía unos 540 px de alto: van en dos columnas que se acomodan
 * solas, sin bajar el blanco de toque de 44 px que mira `check-paginas.mjs`.
 */
describe("el pie en el celular", () => {
  const css = readFileSync(resolve(__dirname, "styles.css"), "utf8");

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
    expect(conPies[0]).not.toContain("letter-spacing");
    // Con cantidad impar, el último enlace cruza las dos columnas en vez de
    // quedar solo abajo a la izquierda.
    expect(conPies[0]).toMatch(/a:last-child:nth-child\(odd\)[^}]*grid-column:\s*1\s*\/\s*-1/);
    const enlace = /\.pies a\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(enlace).toContain("min-height: 44px");
  });
});

const paginas = [
  "index", "juegos", "como-funciona", "precios", "terminos", "marca", "historia", "seguridad",
  "sorteo-para-meetup", "sorteo-en-clase", "sorteo-verificable", "ruleta-de-nombres", "sorteo-para-eventos",
  "c", "confirmar", "crear-campana", "equipos", "evento", "lista", "participar", "verificar",
];

describe.each(paginas)("el pie de %s", (pagina) => {
  const html = readFileSync(resolve(__dirname, `../${pagina}.html`), "utf8");
  const doc = new DOMParser().parseFromString(html, "text/html");
  const destinos = (selector: string) => [...doc.querySelectorAll(`footer .pies ${selector}`)].map(a => a.getAttribute("href"));

  it("conserva los textos laterales, las traducciones y la apertura segura de los enlaces externos", () => {
    expect(doc.querySelector('footer .bar > [data-i="footL"]')?.textContent).toBe("Tinkazo");
    expect(doc.querySelector('footer .bar > [data-i="footR"]')?.textContent).toBe("Hecho con ♥ en Bolivia");
    const enlaces = [...doc.querySelectorAll<HTMLAnchorElement>("footer .pies a")];
    expect(enlaces.map(a => a.dataset.i)).toEqual([
      "navJuegos", "navComo", "navPrecios", "navEmpresas", "navTerminos", "navHistoria", "navMarca", "navSeguridad",
      "navMeetup", "navClase", "navVerif", "navRuleta", "navEventos", "navCodigo", "navInstagram", "navFeedback",
    ]);
    for (const enlace of enlaces.filter(a => a.matches('[href^="https://"]'))) {
      expect(enlace.target).toBe("_blank");
      expect(enlace.relList.contains("noopener")).toBe(true);
    }
  });

  it("deja a la vista solo los principales y conserva la condición de Para empresas", () => {
    expect(destinos("> a")).toEqual(["/juegos.html", "/como-funciona.html", "/precios.html", "/crear-campana.html", "/terminos.html"]);
    expect(destinos("[data-campana-enlace]")).toEqual(["/crear-campana.html"]);
    expect(doc.documentElement.dataset.campanas).toBe("%VITE_CAMPANAS%");
  });

  it("Más páginas empieza cerrado y conserva todos los demás destinos, incluida la opinión", () => {
    const mas = doc.querySelector<HTMLDetailsElement>("footer .pies > details");
    expect(mas?.open).toBe(false);
    expect(mas?.querySelector('summary [lang="es"]')?.textContent).toBe("Más páginas");
    expect(mas?.querySelector('summary [lang="en"]')?.textContent).toBe("More pages");
    expect(destinos("details a")).toEqual([
      "/historia.html", "/marca.html", "/seguridad.html", "/sorteo-para-meetup.html", "/sorteo-en-clase.html",
      "/sorteo-verificable.html", "/ruleta-de-nombres.html", "/sorteo-para-eventos.html",
      "https://github.com/nema1502/tinkazo", "https://www.instagram.com/tinkazo.app/", "https://tally.so/r/KpzoAA",
    ]);
    expect(destinos('details [data-feedback="pie"]')).toEqual(["https://tally.so/r/KpzoAA"]);
  });
});

describe("la sonda del pie de check-paginas", () => {
  const auditor = readFileSync(resolve(__dirname, "../scripts/check-paginas.mjs"), "utf8");
  const sonda = /const SONDA_PIE = `([^`]*)`/.exec(auditor)?.[1];
  const campos = [...auditor.matchAll(/^ +((?:desborde: .+|desborde),)$/gm)].map(m => m[1]);
  it("lectura y herramientas informan la misma medida", () => {
    expect(campos).toEqual([campos[0], campos[0]]);
  });
  const medir = new Function("document", "window", `${sonda}\nreturn { ${campos[0]} toque, enlaces };`);

  it.each([false, true])("mide ambos estados en cada intento y restaura open=%s", (abierto) => {
    const doc = new DOMParser().parseFromString(
      '<nav class="pies"><details><summary>Más</summary><a href="/marca.html">Marca</a></details></nav>', "text/html",
    );
    const mas = doc.querySelector("details")!;
    mas.open = abierto;
    for (const elemento of mas.children) {
      elemento.getBoundingClientRect = () => new DOMRect(0, 0, 100, mas.open ? 44 : 0);
    }
    let desbordaAbierto = false;
    Object.defineProperty(doc.documentElement, "scrollWidth", { get: () => mas.open === desbordaAbierto ? 340 : 320 });
    for (desbordaAbierto of [false, true]) {
      expect(medir(doc, { innerWidth: 320 })).toEqual({ desborde: 20, toque: true, enlaces: ["/marca.html"] });
      expect(mas.open).toBe(abierto);
    }
  });
});
