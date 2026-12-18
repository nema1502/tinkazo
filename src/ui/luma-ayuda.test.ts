import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";

/**
 * Luma, en Más formas, y sus pasos (luma-ayuda.ts). No hay DOM en las pruebas: se cuida que lo que el módulo busca esté en
 * `index.html`, que los pasos salgan recién al elegir Luma, con el botón del archivo adentro, y que cada texto exista en los
 * dos idiomas, sin el punto medio y sin tecnicismos.
 */
describe("Luma y sus pasos", () => {
  const fuente = readFileSync(new URL("./luma-ayuda.ts", import.meta.url), "utf8");
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  const claves = ["srcLuma", "lumaP1", "lumaP2", "lumaP3", "lumaSubir", "againSigueLuma"];

  it("busca solo ids que están en index.html", () => {
    const buscados = [...fuente.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1] as string);
    expect(buscados).toEqual(expect.arrayContaining(["luma-q", "luma-ayuda", "csv-luma"]));
    expect(buscados.filter((id) => !new RegExp(`\\bid="${id}"`).test(html))).toEqual([]);
  });

  it("Luma está en Más formas, y sus pasos nacen escondidos, con el botón del archivo adentro", () => {
    const panel = html.slice(html.indexOf('id="mas-formas"'), html.indexOf('class="ficha-lado"'));
    expect(panel).toMatch(/id="luma-q"[^>]*aria-expanded="false" aria-controls="luma-ayuda"/);
    expect(panel).toMatch(/id="luma-ayuda"[^>]* hidden/);
    expect(panel.indexOf('id="csv-luma"')).toBeGreaterThan(panel.indexOf('id="luma-ayuda"'));
    // Que el archivo no sale del navegador lo dice la ayuda del botón de elegirlo.
    expect(panel).toContain('id="luma-chip" data-ico="archivo" data-i-title="lumaP3"');
    expect(T.es.lumaP3).toMatch(/no sale de tu navegador/i);
    expect(T.en.lumaP3).toMatch(/never leaves your browser/i);
  });

  it("el panel enseña dos pasos, con las palabras que se tocan en Luma, y el tercero es el botón; cada texto está en es y en", () => {
    expect(html.match(/<li data-i="lumaP\d">/g)?.length).toBe(2);
    expect(T.es.lumaP1).toBe("Manage y después Guests");
    expect(T.en.lumaP1).toBe("Manage, then Guests");
    expect(T.es.lumaP2).toBe("Download CSV");
    for (const l of ["es", "en"] as const) {
      for (const k of claves) {
        const v = T[l][k];
        expect(typeof v, `${l}.${k}`).toBe("string");
        expect(v as string, `${l}.${k}`).not.toMatch(/\u00b7|drand|hash|firma|XLM/i);
      }
    }
  });

  it("nada de rifa ni raffle en lo que se ve", () => {
    for (const l of ["es", "en"] as const) for (const k of claves) expect(T[l][k] as string).not.toMatch(/rifa|raffle/i);
  });
});
