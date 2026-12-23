// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

describe("lo primero que baja el celular de quien sigue el sorteo", () => {
  it("la página, el campo y el personaje pesan menos de 26 KB comprimidos, con su hoja de estilos y sin el sorteo ni el diccionario", async () => {
    const salida = await build({
      configFile: false,
      logLevel: "silent",
      root: fileURLToPath(new URL("../../../", import.meta.url)),
      build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL("../../vivo.ts", import.meta.url)), external: [/\/noche$/] } },
    });
    const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
    const js = piezas.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join("\n"), css = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("\n");
    // Que esté de verdad, y que lo pesado no se haya colado.
    expect(js).toContain("jv-soy-q");
    expect(css).toContain("vv-campo");
    expect(js).not.toMatch(/WebGLRenderer|salaMandarMsg/);
    const pesos = [js, css, readFileSync("vivo.html", "utf8")].map((x) => gzipSync(x, { level: 9 }).length), total = pesos.reduce((a, b) => a + b, 0);
    console.info(`lo primero del celular: ${pesos.join(" + ")} bytes comprimido`);
    expect(total).toBeLessThan(26 * 1024);
  }, 60_000);
});
