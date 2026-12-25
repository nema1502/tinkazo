// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

const SRC = new URL("../../../", import.meta.url), leer = (f: string): string => readFileSync(new URL(f, SRC), "utf8");
const TODOS = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

describe("lo que pesa la gente en 3D", () => {
  it("menos de 33 KB comprimida, sin contar three.js ni los personajes de la lista, y lo de los hechos a medida y lo del vestidor bajan aparte", async () => {
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      build: { write: false, minify: true, target: "es2022", lib: { entry: fileURLToPath(new URL("./gente.ts", import.meta.url)), formats: ["es"], fileName: "gente" }, rolldownOptions: { external: (id: string) => id === "three" || id.includes("personajes") } },
    });
    const trozos = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : [])).filter((t) => t.type === "chunk");
    const aparteDe = (cual: string): string => trozos.filter((t) => t.isDynamicEntry && t.facadeModuleId?.includes(cual)).map((t) => t.code).join("\n"), codigo = trozos.filter((t) => !t.isDynamicEntry).map((t) => t.code).join("\n"), aMedida = aparteDe("a-medida-piezas"), ropero = aparteDe("ropero-piezas");
    // Que esté de verdad: un trozo vacío también pesaría poco.
    expect(codigo).toContain("sombrero");
    expect(aMedida).toContain("trenzas rodetes");
    expect(aMedida).toContain("ondas flequillo");
    expect(ropero).toContain("campera deportiva");
    // No hay un tercer trozo escondido, y lo del ropero no viaja con los demás.
    expect(trozos.filter((t) => t.isDynamicEntry)).toHaveLength(2);
    expect(codigo + aMedida).not.toContain("campera deportiva");
    const [peso, aparte, suyo] = [codigo, aMedida, ropero].map((c) => gzipSync(c, { level: 9 }).length) as [number, number, number];
    console.info(`la gente en 3D: ${peso} bytes comprimida, ${aparte} los hechos a medida, y ${suyo} las piezas del vestidor`);
    expect(suyo).toBeLessThan(9 * 1024);
    // Son tres muñecos: con dos alcanzaban 5 KB, y el tercero trae su pelo, su flor y las flores de su vestido.
    expect(aparte).toBeLessThan(7 * 1024);
    expect(peso).toBeLessThan(33 * 1024);
  }, 60_000);

  it("no entra en ninguna página que no abra un juego: afuera de los juegos solo se pide en el momento", () => {
    expect(TODOS.length).toBeGreaterThan(100);
    const fijos = TODOS.filter((f) => !f.startsWith("games/tres/") && /(?:from|import)\s*["'][^"']*\/gente\/(?:gente|estudio|utileria|ejemplo-velas|vinilo|malla)["']/.test(leer(f).replace(/^import type .*$/gm, "")));
    // La carrera y sus gradas viven aparte, pero también bajan recién con el 3D. El plató del video también es un 3D, y ninguna página
    // baja el video al abrir: lo frena `src/video/en-el-build.ts`. El vestidor baja recién al tocarlo (`src/vestidor/peso.test.ts`).
    expect(fijos.filter((f) => !/^games\/llamas\/.*3d|^video\/(?:cuerpos|plato|escena-gana|escena-gente)\.ts$|^vestidor\/escena\.ts$/.test(f))).toEqual([]);
  });

  it("no usa el azar ni el reloj, y no guarda nada en el aparato", () => {
    for (const f of TODOS.filter((x) => x.startsWith("games/tres/gente/"))) {
      expect(leer(f), f).not.toMatch(/Math\.random|Date\.now|performance\.now|new Date|localStorage|sessionStorage|fetch\(/);
    }
  });
});
