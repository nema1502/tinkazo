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
const TODOS = readdirSync(DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
/** El que hace de cada persona un retrato de su muñeco: es una cola, así que usa el reloj y baja el 3D aparte. Tiene sus propias reglas. */
const RETRATO = "retrato.ts";
const ARCHIVOS = TODOS.filter((f) => f !== RETRATO);

/** El código sin sus comentarios, que sí pueden hablar de lo que no se usa. */
const codigo = (url: URL): string => readFileSync(url, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const importa = (src: string): string[] => [...src.matchAll(/\b(?:from|import)\s*\(?\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1] as string);

describe("la frontera del módulo", () => {
  it("hay archivos que mirar", () => {
    expect(ARCHIVOS.sort()).toEqual(["clave.ts", "color.ts", "contornos.ts", "despierta.ts", "dibujos.ts", "figuras.ts", "genero.ts", "lienzo.ts", "lista.ts", "memoria.ts", "motor.ts", "nombres.ts", "paleta.ts", "poses.ts", "semilla.ts", "sombra.ts", "svg.ts", "tintas.ts", "tonos.ts", "trazos.ts"]);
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
      expect(codigo(new URL(archivo, DIR))).not.toMatch(/ganador|winner|\bronda\b|(?<!\bMath\.|")\bround\b|beacon|\bdrand\b|\bdrawn\b|premio|prize/i);
    });

    it(`${archivo} ${archivo === "lienzo.ts" ? "es el que toca el DOM" : "no toca el DOM"}`, () => {
      const toca = /\bdocument\b|\bHTML\w*Element\b|\bCanvasRenderingContext2D\b|\bOffscreenCanvas\b/.test(codigo(new URL(archivo, DIR)));
      expect(toca).toBe(archivo === "lienzo.ts");
    });
  }

  it("el retrato tampoco sabe quién ganó ni usa azar, red o memoria, y del 3D trae solo tipos", () => {
    expect(TODOS).toContain(RETRATO);
    const src = codigo(new URL(RETRATO, DIR));
    expect(src).not.toMatch(/ganador|winner|\bronda\b|beacon|\bdrand\b|\bdrawn\b|premio|prize/i);
    expect(src).not.toMatch(/\bMath\s*\.\s*random\b|\bcrypto\b|\bDate\b|\bfetch\b|\bnavigator\b|\blocation\b|\b(?:local|session)Storage\b|\bindexedDB\b/);
    expect([...src.matchAll(/^import (?!type)[^;]*from "([^"]+)"/gm)].map((m) => m[1])).toEqual(["../carga-opcional", "../con-paciencia", "./memoria"]);
    // El 3D baja recién con el primer pedido.
    expect([...src.matchAll(/\bimport\("([^"]+)"\)/g)].map((m) => m[1])).toEqual(["../games/tres/gente/estudio"]);
  });

  it("lo que trae de afuera tampoco importa nada", () => {
    for (const f of ["../invisibles.ts", "../carga-opcional.ts", "../con-paciencia.ts"]) expect(importa(codigo(new URL(f, DIR))), f).toEqual([]);
  });
});

describe("lo que se lee en un nombre", () => {
  const SRC = new URL("../", DIR);
  const lectores = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.(?:ts|mts|js|mjs)$/.test(f) && !f.endsWith(".test.ts"));
  const losQueImportan = (modulo: string): string[] => {
    const suyo = new URL(modulo, DIR).pathname;
    return lectores.filter((f) => importa(codigo(new URL(f, SRC))).some((spec) => spec.replace(/\.ts$/, "").endsWith(modulo) && [suyo, `${suyo}.ts`].includes(new URL(spec.replace(/^\/?src\//, SRC.href), new URL(f, SRC)).pathname))).sort();
  };

  it("no lo usa nadie más que quien elige las piezas, y la tabla de nombres, nadie más que él", () => {
    expect(lectores.length).toBeGreaterThan(100);
    expect(losQueImportan("genero")).toEqual(["personajes/motor.ts"]);
    expect(losQueImportan("nombres")).toEqual(["personajes/genero.ts"]);
  });

  it("nadie lo vuelve a exportar, y no hay una palabra suya en lo que se dibuja", () => {
    for (const f of ARCHIVOS) expect(codigo(new URL(f, DIR)), f).not.toMatch(/export\s*(?:type\s*)?(?:\*|\{[^}]*\})\s*from\s*["']\.\/(?:genero|nombres)/);
    expect(codigo(new URL("svg.ts", DIR))).not.toMatch(/genero|lectura|suelto/i);
  });
});

/** Lo que usa una página, que arrastra el módulo entero. */
const LO_QUE_SE_USA = { "clave.ts": "clave", "color.ts": "colorDePersona", "figuras.ts": "grilla, nivelPara, LUGAR", "lienzo.ts": "lienzoDeFigura, lugarEnLienzo, pintarFigura", "lista.ts": "clavesDeLista", "svg.ts": "figuraSvg", "tonos.ts": "TONOS, TONOS_GANA" };

describe("el peso", () => {
  // Eran 12 KB. Subió para leer bien los nombres (ver `genero.ts`): la tabla es casi toda la diferencia. Viaja en el trozo de los
  // personajes, que ninguna página baja al abrir: los topes de cada página no se tocaron.
  it("el módulo entero pesa menos de 14 KB comprimido", async () => {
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
    expect(peso).toBeLessThan(14 * 1024);
  }, 60_000);
});
