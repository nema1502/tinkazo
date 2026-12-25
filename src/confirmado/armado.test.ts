// @vitest-environment node
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que publica el armado con la llave apagada. No alcanza con que nadie lo pida: una imagen que se importa detrás de un `import()` sale
 * publicada aunque ese `import()` no se use, y entre ellas está el arte de un juego sin anunciar.
 */
const RAIZ = fileURLToPath(new URL("../../", import.meta.url));

/** Los archivos que salen de armar una entrada, sin lo que no es de la cuenta verificada. */
async function publica(entrada: string, llave: string | undefined): Promise<string[]> {
  vi.stubEnv("VITE_IDENTIDAD", llave);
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
  return (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output.map((p) => p.fileName) : []));
}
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
