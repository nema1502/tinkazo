// El tope de peso de la portada y las páginas de lectura (`scripts/peso-paginas.mjs`, que corre en la revisión después de
// armar), contra una carpeta de mentira.
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { paginasPublicas } from "./paginas-publicas.mjs";
import { DEL_CELULAR, MEDIDAS, MEDIDAS_CARA_NUEVA, informeDeLaHerramienta, informeDePeso, medirPaginas, pesoDe, pesoDeLaHerramienta, problemasDeLaHerramienta, problemasDePeso, topeDe } from "./peso-paginas.mjs";
import { comprimido } from "./peso-participar.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const html = '<!doctype html><script type="module" src="/assets/a.js"></script><link rel="modulepreload" href="/assets/b.js"><link rel="stylesheet" href="/assets/c.css"><a href="/assets/despues.js">x</a>';
let dist;
const js = (n) => randomBytes(n).toString("base64");
let archivos;

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "tinkazo-peso-paginas-"));
  mkdirSync(join(dist, "assets"));
  archivos = { "a.js": js(3000), "b.js": js(2000), "c.css": js(1000), "despues.js": js(9000) };
  for (const [f, t] of Object.entries(archivos)) writeFileSync(join(dist, "assets", f), t);
  writeFileSync(join(dist, "index.html"), html);
  writeFileSync(join(dist, "privada.html"), `<meta name="robots" content="noindex" />${html}`);
});
afterEach(() => rmSync(dist, { recursive: true, force: true }));

describe("el peso de las páginas públicas", () => {
  it("suma el HTML, el código que pide de entrada y sus estilos, y no lo que baja después", () => {
    const p = pesoDe(dist, "index.html");
    expect(p).toEqual({
      html: comprimido(Buffer.from(html)),
      js: comprimido(archivos["a.js"]) + comprimido(archivos["b.js"]),
      css: comprimido(archivos["c.css"]),
      total: p.html + p.js + p.css,
    });
    expect(Object.keys(medirPaginas(dist))).toEqual(["index.html"]);
  });

  it("deja crecer un 3 %, y con más dice cuál es y cuánto pesa", () => {
    const pesos = medirPaginas(dist);
    const { total } = pesos["index.html"];
    expect(problemasDePeso(pesos, { "index.html": total })).toEqual([]);
    expect(problemasDePeso(pesos, { "index.html": Math.ceil(total / 1.03) + 1 })).toEqual([]);
    const [problema] = problemasDePeso(pesos, { "index.html": Math.floor(total / 1.04) });
    expect(problema).toMatch(/^index\.html pesa .* y su tope es /);
    expect(problema).toContain(`${total} bytes contra ${topeDe("index.html", { "index.html": Math.floor(total / 1.04) })}`);
  });

  it("una página nueva sin medida anotada no pasa callada", () => {
    expect(problemasDePeso(medirPaginas(dist), {})[0]).toMatch(/^index\.html no tiene tope: anotá su medida/);
    expect(informeDePeso(medirPaginas(dist), {})).toContain("index.html");
  });

  it("sin el sitio armado, o si falta un archivo que la página pide, lo dice", () => {
    rmSync(join(dist, "assets", "b.js"));
    expect(() => medirPaginas(dist)).toThrow(/pide \/assets\/b\.js y no está/);
    rmSync(join(dist, "index.html"));
    expect(() => medirPaginas(dist)).toThrow(/No hay un sitio armado/);
  });

  it("cada página pública de hoy tiene su medida, y ninguna sobra", () => {
    expect(Object.keys(MEDIDAS).sort()).toEqual([...paginasPublicas(raiz), ...DEL_CELULAR].sort());
    expect(Object.keys(MEDIDAS_CARA_NUEVA).sort()).toEqual([...paginasPublicas(raiz), ...DEL_CELULAR].sort());
  });

  it("la del celular de quien sigue un sorteo se mide como se arma, aunque no salga en un buscador", () => {
    writeFileSync(join(dist, "vivo.html"), `<meta name="robots" content="noindex" />${html}`);
    expect(Object.keys(medirPaginas(dist))).toEqual(["index.html", "vivo.html"]);
    expect(problemasDePeso({ "vivo.html": { total: MEDIDAS["vivo.html"] * 1.04 } })[0]).toMatch(/^vivo\.html pesa .* y su tope es /);
  });

  it("las de lectura con la cara nueva llevan la suya, que es mucho menor: con la de siempre engordarían sin aviso", () => {
    for (const p of ["como-funciona", "historia", "juegos", "precios", "seguridad", "terminos"].map((n) => `${n}.html`)) {
      expect(MEDIDAS_CARA_NUEVA[p], p).toBeLessThan(MEDIDAS[p] * 0.8);
    }
  });
});

describe("el peso de la herramienta, que la portada baja aparte", () => {
  /** La entrada con su import(), como lo deja escrito el armado: la lista de archivos y cuáles van con cada pedido. */
  const conHerramienta = () => {
    const entrada = `const m=__vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/main-1.js","assets/b.js","assets/propio-1.js","assets/main-1.css","assets/c.css"])))=>i;p(()=>import("./main-1.js"),__vite__mapDeps([0,1,2,3,4]))`;
    const nuevos = { "a.js": entrada, "main-1.js": js(5000), "propio-1.js": js(1500), "main-1.css": js(700), "herramienta-estilos-1.css": js(1100), "main-1.js.map": JSON.stringify({ sources: ["../../src/main.ts"] }) };
    for (const [f, t] of Object.entries(nuevos)) writeFileSync(join(dist, "assets", f), t);
    return nuevos;
  };

  it("suma su trozo, lo que trae y sus hojas, sin lo que la portada ya pidió", () => {
    const n = conHerramienta();
    const codigo = comprimido(n["main-1.js"]) + comprimido(n["propio-1.js"]);
    const hoja = comprimido(n["main-1.css"]) + comprimido(n["herramienta-estilos-1.css"]);
    expect(pesoDeLaHerramienta(dist)).toEqual({ js: codigo, css: hoja, total: codigo + hoja });
  });

  it("si pasa su tope lo dice, con cuánto pesa", () => {
    conHerramienta();
    const peso = pesoDeLaHerramienta(dist);
    expect(problemasDeLaHerramienta(peso, peso.total)).toEqual([]);
    expect(problemasDeLaHerramienta(peso, Math.floor(peso.total / 1.04))[0]).toMatch(/^La herramienta \(src\/main\.ts\) pesa .* y su tope es /);
    expect(informeDeLaHerramienta(peso, peso.total)).toContain(`(${peso.total})`);
  });

  it("falla si sus hojas principales, que pide ella al arrancar, no salen en un solo archivo", () => {
    conHerramienta();
    writeFileSync(join(dist, "assets", "herramienta-estilos-2.css"), js(900));
    expect(() => pesoDeLaHerramienta(dist)).toThrow(/salieron en 2/);
    for (const n of [1, 2]) rmSync(join(dist, "assets", `herramienta-estilos-${n}.css`));
    expect(() => pesoDeLaHerramienta(dist)).toThrow(/salieron en 0/);
  });

  it("falla si no encuentra el trozo, si la portada lo volvió a pedir al abrir o si no puede leer qué trae", () => {
    expect(() => pesoDeLaHerramienta(dist)).toThrow(/está en 0/);
    conHerramienta();
    writeFileSync(join(dist, "index.html"), html.replace("/assets/b.js", "/assets/main-1.js"));
    expect(() => pesoDeLaHerramienta(dist)).toThrow(/tiene que bajar aparte/);
    writeFileSync(join(dist, "index.html"), html);
    writeFileSync(join(dist, "assets", "a.js"), "import('./main-1.js')");
    expect(() => pesoDeLaHerramienta(dist)).toThrow(/el armado cambió/);
  });
});
