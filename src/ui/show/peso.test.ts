// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

const RAIZ = fileURLToPath(new URL("../../../", import.meta.url)), barras = (f: string): string => f.split("\\").join("/");

/** Todo lo que baja junto con estos archivos: lo que importan de una, y lo que importa eso. Lo que se pide más tarde no cuenta. */
function conLoQueTraen(entradas: readonly string[]): Set<string> {
  const vistos = new Set<string>(), cola = entradas.map((e) => resolve(RAIZ, e));
  for (let f = cola.pop(); f !== undefined; f = cola.pop()) {
    if (vistos.has(barras(f))) continue;
    vistos.add(barras(f));
    if (!f.endsWith(".ts")) continue;
    for (const [, desde] of readFileSync(f, "utf8").matchAll(/^(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?"(\.[^"]+)"/gm)) {
      const base = resolve(dirname(f), desde as string), hay = [base, `${base}.ts`, `${base}/index.ts`].find((x) => /\.\w+$/.test(x) && existsSync(x));
      if (hay) cola.push(hay);
    }
  }
  return vistos;
}

/** Lo que la página ya tiene cuando pide el show: la herramienta y el mundo. */
const YA_BAJO = conLoQueTraen(["src/main.ts", "src/ui/mundo/mundo.ts"]);
const CON_EL_SHOW = conLoQueTraen(["src/ui/show/show.ts"]), NUEVO = new Set([...CON_EL_SHOW].filter((f) => !YA_BAJO.has(f)));
/** Lo que baja aparte y antes del sorteo, sin lo que ya está: con dos premios o más (`varios.ts`), y para después del resultado (`prepararElResto`). */
const aparte = (entradas: readonly string[]): Set<string> => new Set([...conLoQueTraen(entradas)].filter((f) => !YA_BAJO.has(f) && !CON_EL_SHOW.has(f)));
const DE_VARIOS = aparte(["src/ui/show/varios-juntos.ts"]);
const DE_DESPUES = aparte(["src/ui/show/pagar.ts", "src/ui/show/quien-falta.ts", "src/ui/show/despues.css"]);

/** Arma una pieza con lo que es suyo, deja el resto afuera, y dice lo que trae y lo que pesa comprimido. */
async function pesar(entradas: readonly string[], suyo: ReadonlySet<string>): Promise<{ js: string; css: string; pesaJs: number; pesaCss: number }> {
  const salida = await build({
    configFile: false,
    logLevel: "silent",
    root: RAIZ,
    plugins: [{
      name: "solo-lo-nuevo",
      enforce: "pre",
      async resolveId(id, desde) {
        if (!desde) return null;
        const r = await this.resolve(id, desde, { skipSelf: true });
        return r && !suyo.has(barras(r.id)) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
      },
    }],
    build: { write: false, target: "es2022", rolldownOptions: { input: entradas.map((e) => resolve(RAIZ, e)), preserveEntrySignatures: "strict" } },
  });
  const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
  const js = piezas.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join("\n");
  const css = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("\n");
  return { js, css, pesaJs: gzipSync(js, { level: 9 }).length, pesaCss: gzipSync(css, { level: 9 }).length };
}


describe("el peso de la pantalla del show", () => {
  it("la pantalla grande de siempre no baja con ella", () => {
    const suyos = [...NUEVO].map((f) => f.slice(barras(RAIZ).length));
    // Que la cuenta mire de verdad: están los suyos, y la página ya trae los de siempre.
    expect(suyos).toContain("src/ui/show/escena.ts");
    expect([...YA_BAJO].some((f) => f.endsWith("/src/ui/draw.ts"))).toBe(true);
    // De otras carpetas, solo lo que dibuja a las personas y a los premios en un lienzo, y con quién hablar para seguir en el mundo del juego.
    expect(suyos.filter((f) => !f.startsWith("src/ui/show/") && !/^src\/(?:personajes|premios-vivos)\//.test(f)).sort()).toEqual(["src/games/tres/fiesta/puente.ts", "src/ui/en-grande-comun.ts"]);
  });

  // Eran 30 hasta que se juntaron la fiesta de quien gana, la gente del celular, el video, quién falta y pagar los premios: cada uno
  // suma lo suyo y nada baja dos veces.
  it("todo lo que suma pesa menos de 33 KB comprimido, con su hoja de estilos", async () => {
    const { js, css, pesaJs, pesaCss } = await pesar(["src/ui/show/show.ts"], NUEVO);
    // Que esté de verdad: un trozo vacío también pesaría poco.
    expect(js).toContain("sg-ver-todos");
    expect(css).toContain("sg-meterse");
    // Lo de varios ganadores no viaja con ella (#854).
    expect(js).not.toMatch(/sg-papel|sg-juntos/);
    console.info(`la pantalla del show: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss).toBeLessThan(33 * 1024);
  }, 60_000);

  // Los topes de lo que se adelanta: no está en el de arriba, y que no crezca a escondidas.
  it("lo de varios ganadores baja aparte, antes del sorteo, y pesa menos de 8 KB", async () => {
    const { js, pesaJs } = await pesar(["src/ui/show/varios-juntos.ts"], DE_VARIOS);
    expect(js).toContain("sg-papel");
    expect(js).toContain("sg-juntos");
    console.info(`lo de varios ganadores: ${pesaJs} bytes de código, comprimido`);
    expect(pesaJs).toBeLessThan(8 * 1024);
  }, 60_000);

  it("lo de después del resultado baja aparte, antes del sorteo, y pesa menos de 10 KB", async () => {
    const { js, css, pesaJs, pesaCss } = await pesar(["src/ui/show/pagar.ts", "src/ui/show/quien-falta.ts", "src/ui/show/despues.css"], DE_DESPUES);
    // Lo de varios ganadores no baja con esto: con un solo premio no hace falta.
    expect([...DE_DESPUES].filter((f) => DE_VARIOS.has(f))).toEqual([]);
    expect(js).toContain("sg-falta-panel");
    expect(css).toContain("sg-amigo");
    console.info(`lo de después del resultado: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss).toBeLessThan(10 * 1024);
  }, 60_000);
});
