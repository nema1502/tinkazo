// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

const SRC = new URL("../", import.meta.url), DE_ACA = /\/src\/vestidor\//;
/** Lo más que pesa el vestidor entero, en KB comprimidos, sin three.js, sin la gente en 3D y sin los personajes, que ya bajan con la herramienta. Eran 18: dos de más son las 26 piezas nuevas, con su nombre en dos idiomas, y la colección de Stellar. El otro, que la foto sin placa dibuje también el premio y que el vestidor abra con el personaje que se está viendo. */
const TOPE = 21;

/** Arma una pieza del vestidor, con lo de afuera afuera. `aparte`: lo que baja recién cuando se pide. */
async function pesar(entrada: string): Promise<{ primero: number; todo: number; js: string }> {
  const salida = await build({
    configFile: false,
    logLevel: "silent",
    root: fileURLToPath(new URL("../", SRC)),
    plugins: [{
      name: "solo-el-vestidor",
      enforce: "pre",
      async resolveId(id, desde) {
        if (!desde) return null;
        const r = await this.resolve(id, desde, { skipSelf: true });
        return r && !DE_ACA.test(r.id.split("\\").join("/")) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
      },
    }],
    build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL(entrada, import.meta.url)), preserveEntrySignatures: "strict" } },
  });
  const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
  const pesa = (t: string): number => gzipSync(t, { level: 9 }).length;
  const trozos = piezas.filter((p) => p.type === "chunk"), hojas = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : []));
  return {
    primero: pesa(trozos.find((t) => t.isEntry)!.code),
    todo: [...trozos.map((t) => t.code), ...hojas].reduce((s, t) => s + pesa(t), 0),
    js: trozos.map((t) => t.code).join("\n"),
  };
}

describe("lo que pesa el vestidor", () => {
  it("con la página viaja menos de medio KB, y nada más si nadie eligió su personaje", async () => {
    const { primero } = await pesar("./puesto.ts");
    console.info(`lo del vestidor que viaja con la página: ${primero} bytes comprimido`);
    expect(primero).toBeLessThan(512);
  }, 60_000);

  it("entero entra en su tope, y baja recién al tocarlo", async () => {
    const { primero, todo, js } = await pesar("./entrada.ts");
    // Que esté de verdad: un trozo vacío también pesaría poco.
    expect(js).toContain("vst-lienzo");
    console.info(`el vestidor: ${todo} bytes comprimido, y ${primero} la entrada en Tu cuenta`);
    expect(todo).toBeLessThan(TOPE * 1024);
    expect(primero).toBeLessThan(1024);
  }, 60_000);

  it("desde afuera se pide siempre en el momento: solo lo que viaja con la página se importa de una", () => {
    const afuera = (readdirSync(SRC, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.startsWith("vestidor/"));
    expect(afuera.length).toBeGreaterThan(100);
    for (const f of afuera) {
      const deUna = [...readFileSync(new URL(f, SRC), "utf8").matchAll(/^(?:import|export)\b[^;]*?from "([^"]*vestidor\/[^"]*)"/gmu)].map((m) => m[1]!);
      expect(deUna.filter((d) => !d.endsWith("vestidor/puesto")), f).toEqual([]);
    }
  });
});
