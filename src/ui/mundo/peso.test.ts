// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { describe, expect, it } from "vitest";

/** Lo nuevo que baja con la bandera: esta carpeta, los personajes y los premios dibujados. Lo demás ya baja con la herramienta. */
const NUEVO = /\/src\/(?:ui\/mundo\/(?!stand\.|como|(?:al-sellar|salieron|persona|parada)\.ts)|premios-vivos|personajes)/;
/** Lo del modo stand baja aparte, solo para quien abre uno, y tiene su propio tope. */
const DEL_STAND = /\/src\/ui\/mundo\/stand\./;
/** Cómo se usa y cómo salen los premios bajan aparte, en un rato libre (`aparte.ts`), y tienen el suyo. */
const DEL_COMO = /\/src\/ui\/mundo\/como/;
/** Lo que el lugar suma con la lista sellada baja aparte, a la vez que él (`al-llegar.ts`), y tiene el suyo. Con el dibujo del micro, que ya no viene con el lugar. */
const DE_AL_SELLAR = /\/src\/ui\/(?:mundo\/(?:al-sellar|salieron|persona|parada)|espera-viva\/micro\/(?:bus|saludo))\.ts/;

/**
 * Lo más que pesa, en KB comprimidos. La guía dice el mismo número (`docs/ux.md`). Pasó de 53 a 65 cuando el mundo dejó de irse al
 * sellar (#773), y después de sellar internet se puede cortar: por eso la escena de después baja junto con la de antes, y una pieza
 * que llega tarde no deja un botón que no hace nada. No toca la entrada de la página. Lo que se sume entra ahí o reemplaza a algo que
 * salga. Los dos KB que van de 65 a 67 son lo que hace que un sorteo guardado vuelva solo a su cuenta y nunca a la página de una campaña,
 * y que las imágenes y los retratos bajen en su orden: a cambio, al abrir bajan menos imágenes. El que va de 67 a 68 es lo que hace que los muñecos se
 * hagan también en una computadora floja y con internet lento, y que el dibujo plano casi no se vea. Los dos que van de 68 a 70 son la tabla con la
 * que se lee cada nombre (`src/personajes/nombres.ts`), para que cada persona se vea en su personaje: tiene que estar antes de dibujar a la
 * primera, porque si llegara después la gente cambiaría de figura a la vista. Lo comprimido cambia unos 100 bytes de una máquina a otra: hay
 * que dejar ese aire. La escena del show y de quienes ganaron baja aparte y tiene su propio tope (`../show/peso.test.ts`).
 */
const TOPE = 70, TOPE_DEL_STAND = 8, TOPE_DE_COMO = 3, TOPE_DE_AL_SELLAR = 7;

/** Arma una pieza sola, con todo lo que no es `suyo` afuera, y devuelve lo que pesa comprimido. */
async function pesar(entrada: string, suyo: RegExp): Promise<{ js: string; css: string; pesaJs: number; pesaCss: number }> {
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
        return r && !suyo.test(r.id.split("\\").join("/")) ? { id: `/${id.split("/").at(-1)}`, external: true } : r;
      },
    }],
    build: { write: false, target: "es2022", rolldownOptions: { input: fileURLToPath(new URL(entrada, import.meta.url)), preserveEntrySignatures: "strict" } },
  });
  const piezas = (Array.isArray(salida) ? salida : [salida]).flatMap((s) => ("output" in s ? s.output : []));
  const js = piezas.flatMap((p) => (p.type === "chunk" ? [p.code] : [])).join("\n");
  const css = piezas.flatMap((p) => (p.type === "asset" && p.fileName.endsWith(".css") ? [String(p.source)] : [])).join("\n");
  return { js, css, pesaJs: gzipSync(js, { level: 9 }).length, pesaCss: gzipSync(css, { level: 9 }).length };
}

describe("el peso de la pantalla del mundo", () => {
  it("la guía promete los mismos topes que se miden", () => {
    const guia = readFileSync(new URL("../../../docs/ux.md", import.meta.url), "utf8");
    expect(/Lo nuevo pesa menos de (\d+) KB comprimido/.exec(guia)?.[1]).toBe(String(TOPE));
    expect(/Lo del stand pesa menos de (\d+) KB comprimido/.exec(guia)?.[1]).toBe(String(TOPE_DEL_STAND));
    expect(/Lo de cómo se usa y cómo salen pesa menos de (\d+) KB comprimido/.exec(guia)?.[1]).toBe(String(TOPE_DE_COMO));
    expect(/Lo que el lugar suma al sellar pesa menos de (\d+) KB comprimido/.exec(guia)?.[1]).toBe(String(TOPE_DE_AL_SELLAR));
  });

  it("lo que el lugar suma al sellar baja aparte y entra en el suyo", async () => {
    const { js, pesaJs, pesaCss } = await pesar("./al-sellar.ts", DE_AL_SELLAR);
    expect(js).toContain("mundo-salieron");
    expect(js).toContain("mundo-persona");
    expect(js).toContain("mu-micro");
    // El dibujo del micro viaja acá: afuera de la cuenta, el número de la guía sería menos de lo que baja.
    expect(js).toContain("mi-destino");
    expect(js).not.toMatch(/(?:from|import)\s*["'`][^"'`]*\/(?:bus|saludo)["'`]/);
    console.info(`lo que suma al sellar: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss, `pesa ${((pesaJs + pesaCss) / 1024).toFixed(1)} KB de ${TOPE_DE_AL_SELLAR}`).toBeLessThan(TOPE_DE_AL_SELLAR * 1024);
  }, 60_000);

  it("lo nuevo entra en el tope, comprimido, con sus dibujos y sus hojas de estilos", async () => {
    const { js, css, pesaJs, pesaCss } = await pesar("./mundo.ts", NUEVO);
    // Que esté de verdad: un trozo vacío también pesaría poco.
    expect(js).toContain("mundo-sorprendeme");
    expect(css).toContain("mu-portal");
    // Lo del stand no viaja con quien no abre uno.
    expect(js + css).not.toMatch(/mundo-stand-qr|mu-cartel/);
    // Ni con quien no abre Cómo se usa ni tiene dos premios.
    expect(js + css).not.toMatch(/mundo-como-ejemplo|mu-salen-que/);
    // Ni lo que solo se ve con la lista sellada. La tecla que sigue y el guardado sí: de eso depende el sorteo (#854).
    // Quedan afuera de la cuenta: si volvieran a pedirse de entrada, bajarían igual y acá no se vería.
    expect(js).toMatch(/import\(\s*["'`][^"'`]*\/al-sellar["'`]\s*\)/);
    expect(js).not.toMatch(/(?:from|import)\s*["'`][^"'`]*\/(?:al-sellar|salieron|persona|parada)["'`]/);
    expect(js).toContain("mundo-sigue");
    console.info(`la pantalla del mundo: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss, `pesa ${((pesaJs + pesaCss) / 1024).toFixed(1)} KB de ${TOPE}`).toBeLessThan(TOPE * 1024);
  }, 60_000);

  it("lo del stand baja aparte y entra en el suyo", async () => {
    const { js, css, pesaJs, pesaCss } = await pesar("./stand.ts", DEL_STAND);
    expect(js).toContain("mundo-stand-qr");
    expect(css).toContain("mu-cartel");
    console.info(`el stand: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss, `pesa ${((pesaJs + pesaCss) / 1024).toFixed(1)} KB de ${TOPE_DEL_STAND}`).toBeLessThan(TOPE_DEL_STAND * 1024);
  }, 60_000);

  it("cómo se usa y cómo salen bajan aparte y entran en el suyo", async () => {
    const { js, css, pesaJs, pesaCss } = await pesar("./como.ts", DEL_COMO);
    expect(js).toContain("mundo-como-ejemplo");
    expect(css).toContain("mu-salen-que");
    console.info(`cómo se usa y cómo salen: ${pesaJs} bytes de código y ${pesaCss} de estilos, comprimido`);
    expect(pesaJs + pesaCss, `pesa ${((pesaJs + pesaCss) / 1024).toFixed(1)} KB de ${TOPE_DE_COMO}`).toBeLessThan(TOPE_DE_COMO * 1024);
    // La ventana del logo baja sola, y solo para quien ya puso su marca.
    expect(js).not.toContain("mundo-armar-campana");
    const marca = await pesar("./como-marca.ts", DEL_COMO);
    expect(marca.js).toContain("mundo-armar-campana");
    expect(marca.pesaJs + marca.pesaCss).toBeLessThan(1024);
  }, 60_000);
});
