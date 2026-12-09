// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import config from "../vite.config";
import { setLang, usarTextos } from "./idioma";

/**
 * La entrada de las empresas en las páginas de lectura (issue 309). La portada ya la tenía en la cabecera y en el pie
 * (src/portada-empresas-entrada.test.ts), y quien llegaba a Juegos, Precios o Términos no tenía cómo ir a armar una campaña
 * sin volver a la portada. Va igual que en la portada y con sus mismas reglas: el mismo marcado, el mismo atributo
 * data-campanas en el elemento html (puesto al construir) y la misma hoja de estilos. Así se ve solo con las campañas
 * abiertas, dice Empresas de 1101 a 1439 px y Para empresas en los demás anchos de escritorio, y en el celular entra a la
 * fila desde 412 px y por debajo queda dentro de Más. Lo que se ve en un navegador lo miden scripts/audit-ui.mjs y
 * scripts/check-paginas.mjs.
 */

const leer = (archivo: string): string => readFileSync(join(process.cwd(), archivo), "utf8");

/** Las páginas de lectura son las que revisa scripts/check-paginas.mjs: una página nueva ahí pide también esta entrada. */
const PAGINAS = (JSON.parse(leer("scripts/check-paginas.mjs").match(/const PAGINAS = (\[[^\]]*\]);/)?.[1] ?? "[]") as string[]).map(
  (p) => `${p}.html`,
);

const portada = leer("index.html");
const trozo = (fuente: string, desde: string, hasta: string): string => fuente.slice(fuente.indexOf(desde), fuente.indexOf(hasta));
const cabecera = (fuente: string): string => trozo(fuente, "<header>", "</header>");
const pie = (fuente: string): string => trozo(fuente, "<footer>", "</footer>");
const etiquetaHtml = (fuente: string): string => fuente.match(/<html\b[^>]*>/)?.[0] ?? "";

/** El enlace corto de la fila del celular. */
const FILA = /<a\b[^>]*class="nav-empresas-cel"[^>]*>[^<]*<\/a>/;
/** El de adentro de Más, con los dos nombres: es el que va en la fila de escritorio. */
const MAS = /<a\b[^>]*href="\/crear-campana\.html"[^>]*>(?:<span\b[^>]*>[^<]*<\/span>){2}<\/a>/;
/** El del pie. */
const PIE = /<a\b[^>]*href="\/crear-campana\.html"[^>]*>[^<]*<\/a>/;
const A_CAMPANA = /<a\b[^>]*href="\/crear-campana\.html"[^>]*>/g;

describe("las páginas de lectura", () => {
  it("son las doce de check-paginas.mjs, con las cinco que nombra el pedido", () => {
    expect(PAGINAS).toHaveLength(12);
    for (const p of ["juegos.html", "historia.html", "seguridad.html", "precios.html", "terminos.html"]) expect(PAGINAS).toContain(p);
  });

  it("la portada sigue trayendo lo que se copia: el atributo, los dos enlaces de la cabecera y el del pie", () => {
    expect(etiquetaHtml(portada)).toMatch(/\sdata-campanas="%VITE_CAMPANAS%"/);
    expect(cabecera(portada)).toMatch(FILA);
    expect(cabecera(portada)).toMatch(MAS);
    expect(pie(portada)).toMatch(PIE);
  });
});

describe.each(PAGINAS)("la entrada de las empresas en %s", (pagina) => {
  const html = leer(pagina);

  it("el elemento html lleva data-campanas con el valor de VITE_CAMPANAS, como la portada", () => {
    expect(etiquetaHtml(html)).toMatch(/\sdata-campanas="%VITE_CAMPANAS%"/);
  });

  it("la cabecera lleva los dos enlaces de la portada, con el mismo marcado, marcados y sin hidden", () => {
    const h = cabecera(html);
    expect(h.match(FILA)?.[0]).toBe(cabecera(portada).match(FILA)?.[0]);
    expect(h.match(MAS)?.[0]).toBe(cabecera(portada).match(MAS)?.[0]);
    const enlaces = h.match(A_CAMPANA) ?? [];
    expect(enlaces).toHaveLength(2);
    for (const enlace of enlaces) {
      expect(enlace).toContain("data-campana-enlace");
      expect(enlace).not.toMatch(/\bhidden\b/);
    }
  });

  it("el orden de la fila es el de la portada: Sortear, Mis sorteos, Empresas del celular, Más, y adentro Juegos, Cómo funciona y Para empresas", () => {
    const h = cabecera(html);
    const orden = ['data-i="navSortear"', 'data-i="navMis"', "nav-empresas-cel", 'class="mas"', 'data-i="navJuegos"', 'data-i="navComo"', 'class="nav-emp-l"'].map((m) =>
      h.indexOf(m),
    );
    expect(orden.every((n) => n > -1), String(orden)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });

  it("el pie lleva Para empresas donde lo lleva la portada, entre Precios y Términos, con el mismo marcado", () => {
    const hrefs = (f: string): string[] => [...pie(f).matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => m[1] as string);
    expect(hrefs(html)).toEqual(hrefs(portada));
    expect(pie(html).match(PIE)?.[0]).toBe(pie(portada).match(PIE)?.[0]);
    const enlaces = pie(html).match(A_CAMPANA) ?? [];
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]).toContain("data-campana-enlace");
    expect(enlaces[0]).not.toMatch(/\bhidden\b/);
  });
});

/** Los textos que el build pone en la página, con el mismo plugin de Vite que usan dev y build. */
async function textosInyectados(pagina: string): Promise<Record<"es" | "en", Record<string, string>>> {
  const plugins = config.plugins as Array<{ name: string; transformIndexHtml?: { handler: Function } }>;
  const plugin = plugins.find((p) => p.name === "tinkazo:textos-por-pagina");
  const avisar = (s: string): never => {
    throw new Error(s);
  };
  const r = await plugin?.transformIndexHtml?.handler.call({ warn: avisar }, leer(pagina), { filename: join(process.cwd(), pagina), path: `/${pagina}` });
  return JSON.parse(r[0].children) as Record<"es" | "en", Record<string, string>>;
}

describe("los nombres de la entrada en las páginas de lectura", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it.each(PAGINAS)("%s: el build le pone los dos nombres en español y en inglés, y se pintan en los tres enlaces", async (pagina) => {
    const textos = await textosInyectados(pagina);
    expect([textos.es.navEmpresas, textos.es.navEmpresasC]).toEqual(["Para empresas", "Empresas"]);
    expect([textos.en.navEmpresas, textos.en.navEmpresasC]).toEqual(["For companies", "Companies"]);

    const html = leer(pagina);
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    usarTextos(textos);
    const fila = document.querySelector("header .topnav > a.nav-empresas-cel");
    const mas = document.querySelector('header .mas-lista a[href="/crear-campana.html"]');
    const enElPie = document.querySelector('footer .pies a[href="/crear-campana.html"]');
    // El de adentro de Más no lleva data-i: setLang le borraría los dos nombres.
    expect(mas?.hasAttribute("data-i")).toBe(false);
    const leidos = (): string[] => [fila?.textContent ?? "", mas?.querySelector(".nav-emp-l")?.textContent ?? "", mas?.querySelector(".nav-emp-c")?.textContent ?? "", enElPie?.textContent ?? ""];
    setLang("en");
    expect(leidos()).toEqual(["Companies", "For companies", "Companies", "For companies"]);
    setLang("es");
    expect(leidos()).toEqual(["Empresas", "Para empresas", "Empresas", "Para empresas"]);
  });
});
