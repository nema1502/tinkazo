// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/**
 * Lo que el viaje en micro no puede saber, y lo que pesa. Se baja aparte, con la página quieta: si pesara mucho, en un celular con
 * mala señal no llegaría a tiempo.
 */
const DIR = new URL("./", import.meta.url);
const codigo = (f: string): string => readFileSync(new URL(f, DIR), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const ARCHIVOS = readdirSync(DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

describe("la frontera", () => {
  it.each(ARCHIVOS)("%s no mira el estado, el resultado ni el azar", (f) => {
    expect(codigo(f)).not.toMatch(/Math\s*\.\s*random|\bcrypto\b|\bfetch\b|winner|ganador|\bdrawn\b|beacon|from "[^"]*state"/i);
  });

  it("solo se mueven solos transform, translate y opacity", () => {
    const css = readFileSync(new URL("micro.css", DIR), "utf8");
    const cuadros = [...css.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})*)/g)].map((m) => m[1] ?? "");
    expect(cuadros.length).toBeGreaterThan(12);
    const propiedades = new Set(cuadros.flatMap((c) => [...c.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1])));
    expect([...propiedades].sort()).toEqual(["opacity", "transform"]);
  });
});

describe("el peso", () => {
  it("lo nuevo pesa menos de 21 KB comprimido, con su hoja de estilos", async () => {
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      root: fileURLToPath(new URL("../../../../", DIR)),
      build: {
        write: false,
        minify: true,
        target: "es2022",
        lib: { entry: fileURLToPath(new URL("index.ts", DIR)), formats: ["es"], fileName: "micro" },
        // Los personajes y los premios son de toda la herramienta, y lo que lee los nombres ya está en la página.
        rolldownOptions: { external: [/personajes\//, /premios-vivos\//, /formas-de-nombre/, /participaciones/, /quien-es-quien/, /lugares-de-meta/] },
      },
    });
    const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
    const pesos = piezas.map((p) => gzipSync(p.type === "chunk" ? p.code : p.source, { level: 9 }).length);
    console.info(`el viaje en micro: ${pesos.join(" + ")} bytes comprimido`);
    expect(piezas.length).toBeGreaterThanOrEqual(2);
    expect(pesos.reduce((a, b) => a + b, 0)).toBeLessThan(21 * 1024);
  }, 60_000);
});
