// @vitest-environment node
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** Lo nuevo de esta carpeta, sin el enganche, que viaja con la página. Los personajes, los premios y lo demás ya bajaron con el mundo. */
const NUEVO = /\/src\/ui\/show\/(?!enganche)/;

describe("el peso de la pantalla del show", () => {
  it("lo nuevo pesa menos de 25 KB comprimido, con su hoja de estilos", async () => {
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      root: fileURLToPath(new URL("../../../", import.meta.url)),
      plugins: [{
        name: "solo-lo-nuevo",
        enforce: "pre",
        async resolveId(id, desde) {
          if (!desde) return null;
          const r = await this.resolve(id, desde, { skipSelf: true });
          return r && !NUEVO.test(r.id.split("\\").join("/")) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
        },
      }],
      build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL("./show.ts", import.meta.url)), preserveEntrySignatures: "strict" } },
    });
    const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
    const js = piezas.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join("\n");
    const css = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("\n");
    // Que esté de verdad: un trozo vacío también pesaría poco.
    expect(js).toContain("sg-ver-todos");
    expect(css).toContain("sg-meterse");
    const pesaJs = gzipSync(js, { level: 9 }).length, pesaCss = gzipSync(css, { level: 9 }).length;
    console.info(`la pantalla del show: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss).toBeLessThan(25 * 1024);
  }, 60_000);
});
