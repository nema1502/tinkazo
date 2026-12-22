// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/**
 * Lo que el módulo de las figuras no puede saber. La figura es función del nombre y nada más: si un archivo de esta carpeta
 * mirara el estado, la ronda o el resultado, podría mostrar quién ganó antes de tiempo. Y si mirara el azar, el reloj o la
 * red, la misma persona cambiaría de figura.
 */
const DIR = new URL("./", import.meta.url);
const ARCHIVOS = readdirSync(DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

/** El código sin sus comentarios, que sí pueden hablar de lo que no se usa. */
const codigo = (url: URL): string => readFileSync(url, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const importa = (src: string): string[] => [...src.matchAll(/\b(?:from|import)\s*\(?\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1] as string);

describe("la frontera del módulo", () => {
  it("hay archivos que mirar", () => {
    expect(ARCHIVOS.sort()).toEqual(["clave.ts", "color.ts", "dibujos.ts", "figuras.ts", "lienzo.ts", "memoria.ts", "motor.ts", "piezas.ts", "semilla.ts", "svg.ts", "tonos.ts"]);
  });

  for (const archivo of ARCHIVOS) {
    it(`${archivo} no importa nada del sitio`, () => {
      const src = codigo(new URL(archivo, DIR));
      const deAfuera = importa(src).filter((spec) => !/^\.\/[a-z]+$/.test(spec));
      expect(deAfuera).toEqual(archivo === "clave.ts" ? ["../invisibles"] : []);
      expect(src).not.toMatch(/\bimport\s*\(|\bimport\.meta\b|\brequire\b/);
    });

    it(`${archivo} no usa azar, reloj, red ni memoria del navegador`, () => {
      expect(codigo(new URL(archivo, DIR))).not.toMatch(
        /\bMath\s*\.\s*random\b|\bcrypto\b|\bDate\b|\bperformance\b|\bIntl\b|\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b|\bfetch\b|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bnavigator\b|\blocation\b|\b(?:local|session)Storage\b|\bindexedDB\b|\bglobalThis\b|\bwindow\b|\bself\b|\btoLocale\w+/,
      );
    });

    it(`${archivo} no nombra la ronda ni a quien ganó`, () => {
      expect(codigo(new URL(archivo, DIR))).not.toMatch(/ganador|winner|\bronda\b|(?<!\bMath\.)\bround\b|beacon|\bdrand\b|\bdrawn\b|premio|prize/i);
    });

    it(`${archivo} ${archivo === "lienzo.ts" ? "es el que toca el DOM" : "no toca el DOM"}`, () => {
      const toca = /\bdocument\b|\bHTML\w*Element\b|\bCanvasRenderingContext2D\b|\bOffscreenCanvas\b/.test(codigo(new URL(archivo, DIR)));
      expect(toca).toBe(archivo === "lienzo.ts");
    });
  }

  it("lo único que trae de afuera tampoco importa nada", () => {
    expect(importa(codigo(new URL("../invisibles.ts", DIR)))).toEqual([]);
  });
});

/** Lo que usa una página, que arrastra el módulo entero. */
const LO_QUE_SE_USA = { "clave.ts": "clave", "color.ts": "colorDePersona", "figuras.ts": "grilla, nivelPara", "lienzo.ts": "lienzoDeFigura, pintarFigura", "svg.ts": "figuraSvg", "tonos.ts": "TONOS" };

describe("el peso", () => {
  it("el módulo entero pesa menos de 7 KB comprimido", async () => {
    const entrada = "\0todo-el-modulo";
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      root: fileURLToPath(new URL("../../", DIR)),
      plugins: [{
        name: "todo-el-modulo",
        resolveId: (id) => (id.endsWith("todo-el-modulo") ? entrada : null),
        load: (id) => (id === entrada ? Object.entries(LO_QUE_SE_USA).map(([f, que]) => `export { ${que} } from ${JSON.stringify(fileURLToPath(new URL(f, DIR)).replaceAll("\\", "/"))};`).join("\n") : null),
      }],
      build: { write: false, minify: true, target: "es2022", lib: { entry: "todo-el-modulo", formats: ["iife"], name: "Personajes", fileName: "todo" } },
    });
    const trozos = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : [])).filter((t) => t.type === "chunk");
    expect(trozos).toHaveLength(1);
    const codigoArmado = trozos[0]?.code ?? "";
    // Que el armado traiga de verdad los dibujos: un trozo vacío también pesaría poco.
    expect(codigoArmado).toContain("sombrero");
    const peso = gzipSync(codigoArmado, { level: 9 }).length;
    console.info(`src/personajes/: ${codigoArmado.length} caracteres, ${peso} bytes comprimido`);
    expect(peso).toBeLessThan(7 * 1024);
  }, 60_000);
});
