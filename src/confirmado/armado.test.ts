// @vitest-environment node
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que publica el armado con la llave apagada. No alcanza con que nadie lo pida: una imagen que se importa detrás de un `import()` sale
 * publicada aunque ese `import()` no se use, y entre ellas está el arte de un juego sin anunciar.
 */
const RAIZ = fileURLToPath(new URL("../../", import.meta.url));

interface Trozo { fileName: string; moduleIds?: readonly string[] }
/** Lo que sale de armar una entrada, sin lo que no es de la cuenta verificada. */
async function armar(entrada: string, llaves: Readonly<Record<string, string | undefined>>): Promise<Trozo[]> {
  for (const [k, v] of Object.entries(llaves)) vi.stubEnv(k, v);
  const salida = await build({
    configFile: false,
    envDir: false,
    logLevel: "silent",
    root: RAIZ,
    plugins: [{
      name: "solo-lo-suyo",
      enforce: "pre",
      async resolveId(id, desde) {
        if (!desde) return null;
        const r = await this.resolve(id, desde, { skipSelf: true }), ruta = r?.id.split("\\").join("/") ?? "";
        return r && !/\/src\/confirmado\/|\/prendedor-pieza\./.test(ruta) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
      },
    }],
    build: { write: false, target: "es2022", assetsInlineLimit: 0, rolldownOptions: { input: `${RAIZ}${entrada}`, preserveEntrySignatures: "strict" } },
  });
  return (Array.isArray(salida) ? salida : [salida]).flatMap((s): Trozo[] => ("output" in s ? s.output : []));
}
const publica = async (entrada: string, llave: string | undefined): Promise<string[]> => (await armar(entrada, { VITE_IDENTIDAD: llave })).map((p) => p.fileName);
const DE_LA_CARPETA = /noche-|prendedor|tarjeta|ventana|momento|tejido/u;
afterEach(() => vi.unstubAllEnvs());

describe("el armado de Tu cuenta", () => {
  const entrada = "src/confirmado/lugar.ts";
  it("con la llave apagada no publica ninguna imagen ni ningún trozo de esto", async () => {
    for (const llave of [undefined, "", "0"]) expect((await publica(entrada, llave)).filter((f) => DE_LA_CARPETA.test(f)), `con ${llave}`).toEqual([]);
  }, 60_000);

  it("y con la llave prendida sí", async () => {
    expect((await publica(entrada, "1")).filter((f) => DE_LA_CARPETA.test(f))).not.toEqual([]);
  }, 60_000);

  it("los retratos no traen la pieza del prendedor, con la llave o sin ella: la trae quien lo pide", async () => {
    for (const llave of [undefined, "1"]) expect((await publica("src/games/tres/gente/estudio.ts", llave)).filter((f) => DE_LA_CARPETA.test(f))).toEqual([]);
  }, 60_000);
});

describe("el armado de las páginas que dicen quién organiza y llevan el sello", () => {
  /** Los módulos de `a-la-vista` que salen publicados desde esa página. */
  const suyos = async (entrada: string, llaves: Readonly<Record<string, string | undefined>>): Promise<string[]> =>
    [...new Set((await armar(entrada, llaves)).flatMap((p) => p.moduleIds ?? []).map((id) => id.split("\\").join("/").split("/confirmado/a-la-vista/")[1] ?? ""))].filter((x) => x.endsWith(".ts")).sort();
  const PAGINAS = [["src/verify.ts", "comprobante.ts"], ["src/evento.ts", "evento.ts"], ["src/campana/cara/cara.ts", "anotarse.ts"]] as const;

  it("con las dos llaves apagadas no publica nada de esto", async () => {
    for (const [pagina] of PAGINAS) for (const apagada of [undefined, "0"]) expect(await suyos(pagina, { VITE_IDENTIDAD: apagada, VITE_FIRMADO: apagada }), `${pagina} con ${apagada}`).toEqual([]);
  }, 60_000);

  it("con verificar la cuenta prendido, cada página trae lo suyo", async () => {
    for (const [pagina, suyo] of PAGINAS) expect(await suyos(pagina, { VITE_IDENTIDAD: "1", VITE_FIRMADO: "" }), pagina).toContain(suyo);
  }, 60_000);

  it("y el sello se prende solo, y solo en el comprobante", async () => {
    const llaves = { VITE_IDENTIDAD: "", VITE_FIRMADO: "1" };
    expect(await suyos("src/verify.ts", llaves)).toEqual(expect.arrayContaining(["comprobante.ts", "sello.ts", "foto.ts"]));
    for (const pagina of ["src/evento.ts", "src/campana/cara/cara.ts"]) expect(await suyos(pagina, llaves), pagina).toEqual([]);
  }, 60_000);
});
