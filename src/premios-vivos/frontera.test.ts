// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/**
 * Lo que este módulo no puede hacer. Un premio es una etiqueta con un dibujo: lo que la persona escribió no sale de su aparato por
 * culpa de esto, el dibujo no entra en lo que se sella y elegir un monto no mueve plata. Si ningún archivo importa nada del sitio
 * ni conoce la red o la memoria del navegador, no hay cómo.
 */
const DIR = new URL("./", import.meta.url);
const ARCHIVOS = readdirSync(DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
const leer = (f: string): string => readFileSync(new URL(f, DIR), "utf8");
const codigo = (f: string): string => leer(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("la frontera del módulo", () => {
  it("hay archivos que mirar", () => {
    expect(ARCHIVOS.sort()).toEqual(["catalogo.ts", "cual.ts", "dibujos.ts", "imagen.ts", "lienzo.ts", "montos.ts", "svg.ts", "vivos.ts"]);
  });

  // La página pide otra vez la imagen que no bajó con lo mismo que la llama y la gente: una sola función, que tampoco importa nada.
  it("lo único que se comparte con el resto del sitio no importa nada ni manda nada", () => {
    const src = codigo("../otra-vez.ts");
    expect(src).not.toMatch(/\bimport\b|\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|Storage|indexedDB|\blocation\b/);
    for (const f of ["vivos.ts", "lienzo.ts"]) expect(codigo(f).match(/from "\.\.[^"]*"/g)).toEqual(['from "../otra-vez"']);
  });

  it.each(ARCHIVOS)("%s no importa nada del sitio, salvo el tipo del idioma y cómo se pide otra vez una imagen", (archivo) => {
    const src = codigo(archivo).split('import type { Lang } from "../idioma";').join("").replace(/^import \{ (?:otraVez|enUnRato) \} from "\.\.\/otra-vez";$/m, "");
    const deAfuera = [...src.matchAll(/\b(?:from|import)\s*\(?\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1] ?? "").filter((spec) => !/^\.\/[a-z]+$/.test(spec));
    expect(deAfuera).toEqual([]);
    expect(src).not.toMatch(/\bimport\s*\(|\bimport\.meta\b|\brequire\b/);
  });

  // Seguido de un punto, un paréntesis o un corchete: «crypto» y «console» también son palabras con que se escribe un premio.
  // El lienzo pide una sola cosa, la imagen de un premio de la lista, y tiene un tope para esperarla.
  it.each(ARCHIVOS)("%s no usa red, memoria del navegador, reloj, azar ni la página", (archivo) => {
    const src = archivo === "lienzo.ts" ? codigo(archivo).replace("setTimeout(r, plazo)", "") : codigo(archivo);
    if (archivo === "lienzo.ts") {
      for (const linea of ["img.src = donde;", "= traer(donde)", "pedir(imagenDe(cual).src, PLAZO)", "van = [...cuales].map(imagenDe).flatMap((i) => (grandes ? [i.src, i.grande] : [i.src]));", "van.filter((donde) => !listas.has(donde)).map((donde) => pedir(donde, plazo).alcanza)"]) expect(src).toContain(linea);
      // Las tres veces que se la nombra: donde se escribe y los dos pedidos de arriba.
      expect(src.match(/\bpedir\(/g)).toHaveLength(3);
    }
    expect(src).not.toMatch(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|navigator|location|localStorage|sessionStorage|indexedDB|globalThis|window|document|postMessage|Date|performance|crypto|setTimeout|setInterval|console)\s*[.(?[]|\bMath\s*\.\s*random\b/);
  });
});

describe("la hoja de estilos", () => {
  const css = leer("premios-vivos.css");

  it("solo mueve transform y opacity", () => {
    const cuadros = [...css.matchAll(/@keyframes [\w-]+ \{(.*)\}$/gm)].map((m) => m[1] ?? "");
    expect(cuadros).toHaveLength(3);
    const props = cuadros.flatMap((c) => [...c.matchAll(/([a-z-]+):/g)].map((m) => m[1]));
    expect(new Set(props)).toEqual(new Set(["opacity", "transform"]));
  });

  it("con movimiento reducido no se mueve nada", () => {
    const [animado = "", reducido = ""] = css.split("@media (prefers-reduced-motion: reduce)");
    const quietos = reducido.split("{")[1] ?? "";
    expect(reducido).toContain("animation: none");
    const mueven = [...animado.matchAll(/^(\.pv-[^{]+)\{[^}]*animation(?:-delay)?: /gm)].flatMap((m) => (m[1] ?? "").split(",")).map((c) => c.trim().replace(/:.*/, ""));
    expect([...new Set(mueven)].sort()).toEqual([".pv-estrella", ".pv-frente", ".pv-parpados", ".pv-reverso"]);
    for (const clase of mueven) expect(quietos).toContain(clase);
  });
});

/** Lo que usa una página, que arrastra el módulo entero. */
const LO_QUE_SE_USA = { "catalogo.ts": "ESTANTES, nombreDe", "cual.ts": "cualPremio", "montos.ts": "conMonto, etiquetaDeMonto, llevaMonto, montoDe, MONTOS", "svg.ts": "premioSvg, dibujoSvg", "lienzo.ts": "pintarPremio, cargarPremios", "vivos.ts": "fundirPremios" };

describe("el peso", () => {
  it("el módulo entero, con su hoja de estilos, pesa menos de 9 KB comprimido", async () => {
    const entrada = "\0todo-el-modulo";
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      root: fileURLToPath(new URL("../../", DIR)),
      plugins: [{
        name: "todo-el-modulo",
        resolveId: (id) => (id.endsWith("todo-el-modulo") ? entrada : null),
        load: (id) => (id === entrada ? Object.entries(LO_QUE_SE_USA).map(([f, que]) => `export { ${que} } from ${JSON.stringify(fileURLToPath(new URL(f, DIR)).split("\\").join("/"))};`).join("\n") + `\nimport ${JSON.stringify(fileURLToPath(new URL("premios-vivos.css", DIR)).split("\\").join("/"))};` : null),
      }],
      build: { write: false, minify: true, target: "es2022", lib: { entry: "todo-el-modulo", formats: ["iife"], name: "Premios", fileName: "todo" } },
    });
    const partes = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
    const armado = partes.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join(""), estilos = partes.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("");
    // Que traiga de verdad los dibujos, las palabras y los estilos: un trozo vacío también pesaría poco.
    expect(armado).toContain("#ea7d42");
    expect(armado).toContain("cachucha");
    expect(estilos).toContain("pv-parpados");
    const js = gzipSync(armado, { level: 9 }).length, hoja = gzipSync(estilos, { level: 9 }).length;
    console.info(`src/premios-vivos/: ${js} bytes de código y ${hoja} de estilos, comprimido`);
    expect(js + hoja).toBeLessThan(9 * 1024);
  }, 60_000);
});
