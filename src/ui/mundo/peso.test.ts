// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** Lo nuevo que baja con la bandera: esta carpeta, los personajes y los premios dibujados. Lo demás ya baja con la herramienta. */
const NUEVO = /\/src\/(?:ui\/mundo|premios-vivos|personajes)\//;

/**
 * Lo más que pesa, en KB comprimidos. La guía dice el mismo número (`docs/ux.md`). Pasó de 53 a 65 cuando el mundo dejó de irse al
 * sellar (#773), y después de sellar internet se puede cortar: por eso la escena de después baja junto con la de antes, y una pieza
 * que llega tarde no deja un botón que no hace nada. No toca la entrada de la página. Lo que se sume entra ahí o reemplaza a algo que
 * salga. La escena del show y de quienes ganaron baja aparte y tiene su propio tope (`../show/peso.test.ts`).
 */
const TOPE = 65;

describe("el peso de la pantalla del mundo", () => {
  it("la guía promete el mismo tope que se mide", () => {
    const guia = readFileSync(new URL("../../../docs/ux.md", import.meta.url), "utf8");
    expect(/Lo nuevo pesa menos de (\d+) KB comprimido/.exec(guia)?.[1]).toBe(String(TOPE));
  });

  it("lo nuevo entra en el tope, comprimido, con sus dibujos y sus hojas de estilos", async () => {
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
    expect(pesaJs + pesaCss, `pesa ${((pesaJs + pesaCss) / 1024).toFixed(1)} KB de ${TOPE}`).toBeLessThan(TOPE * 1024);
  }, 60_000);
});
