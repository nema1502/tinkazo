// @vitest-environment node
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** Lo que suma la cara nueva de las ventanas: esta carpeta. Los personajes y los premios ya los baja la pantalla del mundo. */
const DE_ACA = /\/src\/ui\/ventanas\//;
/** En la portada no está el mundo: ahí llegan también los personajes y los premios. Lo demás ya lo trae la página. */
const EN_LA_PORTADA = /\/src\/(?:ui\/ventanas|personajes|premios-vivos)\//;

/** Arma `vestir.ts` con lo que cumple `adentro` y dice cuánto pesa comprimido. */
async function pesar(adentro: RegExp): Promise<{ js: string; css: string; peso: number }> {
  const salida = await build({
    configFile: false,
    logLevel: "silent",
    root: fileURLToPath(new URL("../../../", import.meta.url)),
    plugins: [{
      name: "solo-las-ventanas",
      enforce: "pre",
      async resolveId(id, desde) {
        if (!desde) return null;
        const r = await this.resolve(id, desde, { skipSelf: true });
        return r && !adentro.test(r.id.split("\\").join("/")) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
      },
    }],
    build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL("./vestir.ts", import.meta.url)), preserveEntrySignatures: "strict" } },
  });
  const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
  const js = piezas.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join("\n");
  const css = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("\n");
  // Que esté de verdad: un trozo vacío también pesaría poco.
  expect(js).toContain("vn-escena");
  expect(css).toContain("vn-saludo");
  return { js, css, peso: gzipSync(js, { level: 9 }).length + gzipSync(css, { level: 9 }).length };
}

describe("el peso de las ventanas con la cara nueva", () => {
  it("pesan menos de 12 KB comprimidas, con sus hojas de estilos", async () => {
    const { peso } = await pesar(DE_ACA);
    console.info(`las ventanas: ${peso} bytes, comprimido`);
    expect(peso).toBeLessThan(12 * 1024);
  }, 60_000);

  it("en la portada, con los personajes y los premios que ahí no bajaron, menos de 32 KB", async () => {
    const { js, peso } = await pesar(EN_LA_PORTADA);
    console.info(`las ventanas en la portada: ${peso} bytes, comprimido`);
    // Los dibujos están adentro, no pedidos aparte.
    expect(js).not.toMatch(/from\s*"\/(?:clave|figuras|svg)"/);
    expect(peso).toBeLessThan(32 * 1024);
  }, 60_000);
});
