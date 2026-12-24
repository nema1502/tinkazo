// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { expect, it } from "vitest";

/** Lo más que pesa el nombre del evento, en KB comprimidos: todo lo de esta carpeta. La guía dice el mismo número (`docs/ux.md`). */
const TOPE = 12;

it("el nombre del evento baja aparte y entra en su tope", async () => {
  const guia = readFileSync(new URL("../../docs/ux.md", import.meta.url), "utf8");
  expect(/Lo del nombre del evento pesa menos de (\d+) KB comprimido/.exec(guia)?.[1]).toBe(String(TOPE));
  const salida = await build({
    configFile: false,
    logLevel: "silent",
    root: fileURLToPath(new URL("../../", import.meta.url)),
    plugins: [{
      name: "solo-lo-nuevo",
      enforce: "pre",
      async resolveId(id, desde) {
        if (!desde) return null;
        const r = await this.resolve(id, desde, { skipSelf: true });
        return r && !/\/src\/evento-ahora\//.test(r.id.split("\\").join("/")) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
      },
    }],
    build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL("./enganche.ts", import.meta.url)), preserveEntrySignatures: "strict" } },
  });
  const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
  const pesa = piezas.reduce((n, p) => n + gzipSync(p.type === "chunk" ? p.code : p.source, { level: 9 }).length, 0);
  // Lo que se toca no viaja con la herramienta: baja después, en su trozo.
  const entrada = piezas.find((p) => p.type === "chunk" && p.isEntry);
  expect(entrada?.type === "chunk" && !entrada.code.includes("evento-usar")).toBe(true);
  expect(piezas.some((p) => p.type === "chunk" && !p.isEntry && p.code.includes("evento-usar"))).toBe(true);
  console.info(`el nombre del evento: ${pesa} bytes, comprimido`);
  expect(pesa, `pesa ${(pesa / 1024).toFixed(1)} KB de ${TOPE}`).toBeLessThan(TOPE * 1024);
}, 60_000);
