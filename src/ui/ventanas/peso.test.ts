// @vitest-environment node
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** Lo que suma la cara nueva de las ventanas: esta carpeta y su llave, sin el enganche, que viaja con la página. Los personajes y los premios ya los baja la pantalla del mundo. La cara de Mis sorteos baja aparte y tiene su tope. */
const DE_ACA = /\/src\/(?:ui\/ventanas\/(?!enganche|mis-sorteos)|iconos-vivos\/)/;
/**
 * En la portada no está el mundo: ahí llegan también los personajes, con lo que los busca en una lista, y los premios. Lo demás ya lo trae
 * la página. Pasó de 32 a 33 KB cuando se juntaron los muñecos, que cambian a cada figura, con la figura de trazos lisos, que es lo que se
 * ve hasta que llegan, y de 33 a 34 con la tabla que lee cada nombre (`src/personajes/nombres.ts`).
 */
const EN_LA_PORTADA = /\/src\/(?:ui\/ventanas\/(?!enganche|mis-sorteos)|(?:iconos-vivos|personajes|premios-vivos)\/|quien-es-quien\.ts)/;
/** La cara de las tarjetas de Mis sorteos, con lo que busca el dibujo de cada premio, que en la portada solo usa ella (#854). */
const DE_MIS_SORTEOS = /\/src\/(?:ui\/ventanas\/mis-sorteos\.|premios-vivos\/(?:cual|catalogo)\.)/;

/** Arma `entrada` con lo que cumple `adentro` y dice cuánto pesa comprimido. */
async function pesar(adentro: RegExp, entrada = "./vestir.ts"): Promise<{ js: string; css: string; peso: number }> {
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
    build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL(entrada, import.meta.url)), preserveEntrySignatures: "strict" } },
  });
  const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
  const js = piezas.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join("\n");
  const css = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("\n");
  return { js, css, peso: gzipSync(js, { level: 9 }).length + gzipSync(css, { level: 9 }).length };
}

const lasVentanas = async (adentro: RegExp): ReturnType<typeof pesar> => {
  const m = await pesar(adentro);
  // Que esté de verdad: un trozo vacío también pesaría poco.
  expect(m.js).toContain("vn-escena");
  expect(m.css).toContain("vn-persona");
  // La cara de Mis sorteos no viaja con ellas. Queda afuera de la cuenta: si volviera a pedirse de entrada, bajaría igual y acá no se vería.
  expect(m.js).toMatch(/import\(\s*["'`][^"'`]*\/mis-sorteos["'`]\s*\)/);
  expect(m.js).not.toMatch(/(?:from|import)\s*["'`][^"'`]*\/mis-sorteos["'`]/);
  return m;
};

describe("el peso de las ventanas con la cara nueva", () => {
  it("pesan menos de 15 KB comprimidas, con sus hojas de estilos", async () => {
    const { peso } = await lasVentanas(DE_ACA);
    console.info(`las ventanas: ${peso} bytes, comprimido`);
    expect(peso).toBeLessThan(15 * 1024);
  }, 60_000);

  it("en la portada, con los personajes y los premios que ahí no bajaron, menos de 34 KB", async () => {
    const { js, peso } = await lasVentanas(EN_LA_PORTADA);
    console.info(`las ventanas en la portada: ${peso} bytes, comprimido`);
    // Los dibujos están adentro, no pedidos aparte.
    expect(js).not.toMatch(/from\s*"[^"]*\/(?:clave|figuras|svg)"/);
    expect(peso).toBeLessThan(34 * 1024);
  }, 60_000);

  it("la cara de Mis sorteos baja aparte, y pesa menos de 5 KB", async () => {
    const { js, peso } = await pesar(DE_MIS_SORTEOS, "./mis-sorteos.ts");
    // Con su dibujo, que quien arma saca si nadie lo pide.
    expect(js).toContain("data-cuantos");
    console.info(`la cara de Mis sorteos: ${peso} bytes, comprimido`);
    expect(peso).toBeLessThan(5 * 1024);
  }, 60_000);
});
