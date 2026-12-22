// @vitest-environment node
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** Lo nuevo que baja con la bandera: esta carpeta, los personajes y los premios dibujados. Lo demás ya baja con la herramienta. */
const NUEVO = /\/src\/(?:ui\/mundo|premios-vivos|personajes)\//;

describe("el peso de la pantalla del mundo", () => {
  it("lo nuevo pesa menos de 47 KB comprimido, con sus dibujos y sus hojas de estilos", async () => {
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
      build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL("./mundo.ts", import.meta.url)), preserveEntrySignatures: "strict" } },
    });
    const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
    const js = piezas.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join("\n");
    const css = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("\n");
    // Que esté de verdad: un trozo vacío también pesaría poco.
    expect(js).toContain("mundo-sorprendeme");
    expect(css).toContain("mu-portal");
    const pesaJs = gzipSync(js, { level: 9 }).length, pesaCss = gzipSync(css, { level: 9 }).length;
    console.info(`la pantalla del mundo: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss).toBeLessThan(47 * 1024);
  }, 60_000);
});
