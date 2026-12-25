// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** El prendedor no es parte de la persona ni de un juego. Acá se mira quién lo nombra. */
const SRC = new URL("../../../", import.meta.url), leer = (f: string): string => readFileSync(new URL(f, SRC), "utf8");
const TODOS = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
const PIEZA = "games/tres/gente/prendedor-pieza.ts", LO_TRAE = "confirmado/prendedor.ts";

describe("el prendedor va aparte", () => {
  it("ningún juego lo nombra ni el estudio de retratos: solo su pieza, y ningún juego usa el estudio", () => {
    const juegos = TODOS.filter((f) => f.startsWith("games/"));
    expect(juegos.length).toBeGreaterThan(100);
    expect(juegos.filter((f) => /prendedor/i.test(leer(f))).sort()).toEqual([PIEZA]);
    expect(juegos.filter((f) => /["'][^"']*\/estudio["']/.test(leer(f).replace(/^import type .*$/gm, "")))).toEqual([]);
  });

  it("no está en la clave de nadie, ni en sus piezas ni en sus colores: quien hace los retratos sabe solo que hay algo encima", () => {
    expect(TODOS.filter((f) => /^(?:personajes|vestidor)\//.test(f) && /prendedor/i.test(leer(f).replace(/\/\*\*[\s\S]*?\*\//g, "")))).toEqual([]);
  });

  it("lo pide solo la carpeta de la cuenta verificada", () => {
    const piden = TODOS.filter((f) => /await elPrendedor\(/.test(leer(f)));
    expect(piden.sort()).toEqual(["confirmado/momento.ts", "confirmado/tejido.ts"]);
    expect(TODOS.filter((f) => f !== PIEZA && /prendedor-pieza/.test(leer(f)))).toEqual([LO_TRAE]);
  });

  it("baja aparte, con un import suyo, y pesa menos de 3 KB", async () => {
    expect(TODOS.filter((f) => /(?:from|import)\s+["'][^"']*prendedor-pieza["']/.test(leer(f)))).toEqual([]);
    expect(leer(LO_TRAE)).toContain('import("../games/tres/gente/prendedor-pieza")');
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      build: { write: false, minify: true, target: "es2022", lib: { entry: fileURLToPath(new URL(PIEZA, SRC)), formats: ["es"], fileName: "pieza" }, rolldownOptions: { external: (id: string) => id === "three" || id.startsWith("./") } },
    });
    const codigo = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : [])).flatMap((t) => (t.type === "chunk" ? [t.code] : [])).join("\n"), peso = gzipSync(codigo, { level: 9 }).length;
    expect(codigo).toContain("#mmm###");
    console.info(`el prendedor: ${peso} bytes comprimido`);
    expect(peso).toBeLessThan(3 * 1024);
  }, 60_000);
});
