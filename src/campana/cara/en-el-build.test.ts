// @vitest-environment node
/** La cara nueva entra solo con su variable, y en lugar de la de siempre. Sin la variable, el armado no usa nada de esta carpeta. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import viteConfig from "../../../vite.config";
import { paginaDeSiempre } from "../../sitio/en-el-build";
import { imagenDe } from "../../premios-vivos/imagen";
import { caraNuevaEnElArmado, EN_LUGAR_DE, enLugarDe, paginaConLaCara, problemasDeLaCaraNueva } from "./en-el-build";

interface PluginDeLaCara {
  name: string;
  config(c: object, entorno: { mode: string; command: string }): void;
  resolveId(pedido: string, quien?: string): string | null;
  transformIndexHtml: { handler(html: string, ctx: { filename: string }): string };
}

const RAIZ = resolve(".").replaceAll("\\", "/");
const leer = (f: string): string => readFileSync(f, "utf8");
const plugin = (viteConfig.plugins as unknown as PluginDeLaCara[]).find((p) => p?.name === "tinkazo:cara-de-quien-participa") as PluginDeLaCara;

function armarCon(valor: string): PluginDeLaCara {
  vi.stubEnv("VITE_ANOTARSE_NUEVO", valor);
  plugin.config({}, { mode: "test", command: "build" });
  return plugin;
}
afterEach(() => vi.unstubAllEnvs());

describe("sin la variable", () => {
  it.each(["", "0"])("con el valor «%s» cada import y cada página salen como siempre", (valor) => {
    const p = armarCon(valor);
    for (const [quien, pedidos] of Object.entries(EN_LUGAR_DE)) for (const pedido of Object.keys(pedidos)) expect(p.resolveId(pedido, `${RAIZ}/${quien}`)).toBeNull();
    for (const pagina of ["participar.html", "lista.html"]) expect(p.transformIndexHtml.handler(leer(pagina), { filename: `${RAIZ}/${pagina}` })).toBe(leer(pagina));
  });

  it("nadie de afuera importa esta carpeta: solo el armado", () => {
    const archivos = (readdirSync("src", { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.ts$/.test(f) && !f.startsWith("campana/cara/"));
    expect(archivos.length).toBeGreaterThan(300);
    expect(archivos.filter((f) => /["'][./]+(?:campana\/)?cara\//.test(leer(`src/${f}`)))).toEqual([]);
  });

  it("un valor que no es 1 ni 0 frena el armado", () => {
    expect(problemasDeLaCaraNueva({ VITE_ANOTARSE_NUEVO: "si" })).toHaveLength(1);
    expect(() => armarCon("si")).toThrow(/VITE_ANOTARSE_NUEVO/);
    expect(caraNuevaEnElArmado({ VITE_ANOTARSE_NUEVO: "true" })).toBe(false);
  });
});

describe("con la variable", () => {
  it("lo que entra existe, y quien lo pide lo sigue pidiendo", () => {
    const p = armarCon("1");
    for (const [quien, pedidos] of Object.entries(EN_LUGAR_DE)) for (const [pedido, otro] of Object.entries(pedidos)) {
      expect(leer(quien), quien).toMatch(new RegExp(`(?:from|import) "${pedido.replaceAll(".", "\\.")}"`));
      expect(existsSync(otro), otro).toBe(true);
      expect(p.resolveId(pedido, `${RAIZ}/${quien}`)).toBe(`${RAIZ}/${otro}`);
    }
  });

  it("las demás páginas siguen con lo suyo", () => {
    const p = armarCon("1");
    expect(p.resolveId("./pagina", `${RAIZ}/src/verify.ts`)).toBeNull();
    expect(p.resolveId("./campana/campana.css", `${RAIZ}/src/crear-campana.ts`)).toBeNull();
    // La cara pide el celular de siempre, y no se pide a sí misma.
    expect(enLugarDe(`${RAIZ}/src/campana/cara/celular.ts`, "../celular", RAIZ)).toBeNull();
    expect(paginaConLaCara(leer("precios.html"), "precios.html")).toBe(leer("precios.html"));
  });

  it("la página del celular conserva todas sus partes", () => {
    const antes = leer("participar.html"), despues = paginaConLaCara(antes, "participar.html");
    const partes = (html: string): string[] => [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1] ?? "");
    expect(partes(despues)).toEqual(partes(antes));
    expect(despues).not.toContain("topnav");
  });

  it.each(["participar.html", "lista.html"])("%s conserva su cabecera entera: es lo que lee un chat para armar la tarjeta", (pagina) => {
    const cabecera = (html: string): string => html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
    expect(cabecera(leer(pagina))).toContain('property="og:image"');
    expect(cabecera(paginaConLaCara(leer(pagina), pagina))).toBe(cabecera(leer(pagina)));
  });

  it("la lista conserva sus lugares y no dice nada que no dijera", () => {
    const antes = leer("lista.html"), despues = paginaConLaCara(antes, "lista.html");
    const lugares = [...antes.matchAll(/\bid="(l-[^"]+)"/g)].map((m) => m[1]).sort();
    expect([...despues.matchAll(/\bid="(l-[^"]+)"/g)].map((m) => m[1]).sort()).toEqual(lugares);
    const claves = (html: string): Map<string, string> => new Map([...html.matchAll(/<(\w+)[^>]*\bdata-i="([^"]+)"[^>]*>([^<]*)<\/\1>/g)].map((m) => [m[2] ?? "", m[3] ?? ""]));
    const deAntes = claves(antes);
    expect(claves(despues).size).toBeGreaterThan(8);
    for (const [clave, texto] of claves(despues)) expect(deAntes.get(clave), clave).toBe(texto);
    // Con la lista sellada la página cambia estos dos textos: tienen que seguir donde los busca.
    expect(despues).toMatch(/class="hero"[\s\S]*class="sticker"/);
    expect(despues).toMatch(/class="hero"[\s\S]*class="lead"/);
  });

  it("un enlace sin lista ofrece algo para seguir, con la cara de siempre y con la nueva", () => {
    for (const html of [leer("lista.html"), paginaConLaCara(leer("lista.html"), "lista.html")]) {
      const error = /<section[^>]*id="l-error"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
      expect(error).toContain('<a class="primary" href="/como-funciona.html" data-i="navComo">Cómo funciona</a>');
    }
  });

  it("en la lista, la explicación y la huella van antes del buscador y de los nombres", () => {
    const pagina = paginaConLaCara(leer("lista.html"), "lista.html");
    const lugares = ['data-i="listaNota"', 'id="l-huella"', 'id="l-buscar"', 'id="l-lista"'].map((x) => pagina.indexOf(x));
    expect(lugares[0]).toBeGreaterThan(0);
    expect(lugares).toEqual([...lugares].sort((a, b) => a - b));
  });

  it("con el sitio nuevo prendido también, ninguna de las dos vuelve a pedir la hoja de la herramienta", () => {
    // La cara de quien participa va antes que el sitio nuevo: cuando él decide si falta la hoja, la página ya dice que trae la suya.
    const nombres = (viteConfig.plugins as unknown as PluginDeLaCara[]).flat().map((p) => p?.name);
    expect(nombres.indexOf("tinkazo:cara-de-quien-participa")).toBeGreaterThan(-1);
    expect(nombres.indexOf("tinkazo:cara-de-quien-participa")).toBeLessThan(nombres.indexOf("tinkazo:cara-nueva"));
    for (const pagina of ["participar.html", "lista.html"]) {
      const conCara = armarCon("1").transformIndexHtml.handler(leer(pagina), { filename: `${RAIZ}/${pagina}` });
      expect(paginaDeSiempre(conCara, pagina), pagina).toBe(conCara);
      // Con su cara de siempre la siguen necesitando: ya no viene con el código.
      expect(paginaDeSiempre(leer(pagina), pagina), pagina).toContain('href="/src/styles.css"');
    }
  });

  it("si la página de siempre cambia y falta un pedazo, el armado frena en lugar de salir a medias", () => {
    expect(() => paginaConLaCara("<html lang=\"es\"><body></body></html>", "participar.html")).toThrow(/cara nueva/);
  });
});

describe("las hojas", () => {
  const AQUI = "src/campana/cara/";
  it("solo se mueven transform y opacity", () => {
    for (const hoja of ["base.css", "celular.css", "cara.css", "lista.css"]) {
      const css = leer(AQUI + hoja);
      for (const m of css.matchAll(/@keyframes [\w-]+ (\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})/g)) {
        const props = [...(m[1] ?? "").matchAll(/([a-z-]+):/g)].map((p) => p[1]);
        expect(props.filter((p) => p !== "transform" && p !== "opacity"), `${hoja}: ${m[0].slice(0, 60)}`).toEqual([]);
      }
    }
  });

  it("todo lo que la hoja de siempre viste, la nueva lo viste", () => {
    const clases = (css: string): Set<string> => new Set([...css.matchAll(/\.(cmp-[a-z0-9-]+)/g)].map((m) => m[1] ?? ""));
    const nueva = clases(leer(`${AQUI}celular.css`));
    // Lo del festejo de antes, que ahora dibuja la cara, y lo que con las reglas comunes ya alcanza.
    const sobra = ["cmp-apoyo-izq", "cmp-cuenta-aparte", "cmp-cuenta-linea", "cmp-cuenta-nota", "cmp-festejo", "cmp-festejo-grande", "cmp-papelito", "cmp-mensaje"];
    expect([...clases(leer("src/campana/campana.css"))].filter((c) => !nueva.has(c) && !sobra.includes(c))).toEqual([]);
  });

  it("la tilde de la cuenta confirmada tiene su salto, y ninguna regla la esconde fuera de la espera", () => {
    const css = leer(`${AQUI}celular.css`);
    expect(css).toMatch(/\.cmp-marca\.cmp-tilde \{ animation: cmp-tilde /);
    expect(css).toContain("@keyframes cmp-tilde ");
    expect(css).not.toMatch(/\.cmp-con-tarjeta \.cmp-marca/);
  });

  it("con el teclado abierto se achican el título y la línea, y el botón va pegado a lo que se lee", () => {
    const css = leer(`${AQUI}celular.css`), regla = (selector: string): string => css.split(`${selector} {`)[1]?.split("}")[0] ?? "";
    expect(regla(".cmp.cmp-teclado h2.cmp-cuenta-t")).toContain("font-size: 20px");
    expect(regla(".cmp-teclado .cmp-cuenta-linea")).toContain("line-height: 1.25");
    expect(regla(".cmp-teclado .cmp-accion")).toContain("margin-top: 0");
  });

  it("quien ganó ve su cartel amarillo sin esperar al dibujo", () => {
    const css = leer(`${AQUI}celular.css`);
    expect(css).toContain(".cmp-gano .cmp-hero, .cmp-ganada .cmp-hero { margin-top: var(--alto); background: var(--oro)");
    // Que llegue la gente no cambia ni el lugar ni el color de ningún cartel: solo esconde lo que ocupaba su lugar.
    const conCara = [...css.matchAll(/([^{}]*\.con-cara[^{}]*)\{([^{}]*)\}/g)].filter((m) => !(m[1] ?? "").includes(":not(.con-cara)"));
    expect(conCara.map((m) => (m[2] ?? "").trim())).toEqual(["display: none;"]);
  });

  it("mientras no baja el dibujo de lo que se sortea va la silueta de la caja sorpresa, de su color, y con dólares la moneda, que es la que baja después", () => {
    const css = leer(`${AQUI}celular.css`), { color, silueta } = imagenDe("sorpresa");
    expect(css).toContain(`d='${silueta}'`);
    expect(css).toContain(`fill='%23${color.slice(1)}'`);
    expect(css).not.toContain("crispEdges");
    // Una sola imagen, con la misma dirección con que la pide después el dibujo: no se baja dos veces.
    expect([...css.matchAll(/url\((\/premios\/[^)]+)\)/g)].map((m) => m[1])).toEqual([imagenDe("usdc").src]);
  });

  it("todo se frena con la pestaña escondida y con movimiento reducido", () => {
    const base = leer(`${AQUI}base.css`);
    expect(base).toContain("[data-quieta] *, [data-quieta] *::before, [data-quieta] *::after { animation-play-state: paused !important; }");
    expect(base).toContain("@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }");
  });

  it("ninguna letra baja de 16 píxeles", () => {
    for (const hoja of ["base.css", "celular.css", "cara.css", "lista.css"]) for (const m of leer(AQUI + hoja).matchAll(/font(?:-size)?: [^;]*?\b(\d+)px/g)) expect(Number(m[1]), m[0]).toBeGreaterThanOrEqual(16);
  });
});
