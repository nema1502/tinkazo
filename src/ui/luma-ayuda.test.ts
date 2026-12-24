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

  /** Lo que arma la herramienta nueva al abrirse, con la línea que lo crea: ahí tiene que seguir, con ese mismo nombre. */
  const DE_LA_HERRAMIENTA: Readonly<Record<string, readonly [archivo: string, crea: string]>> = {
    "mundo-gente": ["./mundo/gente.ts", 'crearVentana("mundo-gente"'],
    "mundo-cuantas": ["./mundo/mundo.ts", 'boton("mu-cuantas", "equipos", "mundo-cuantas")'],
    "momento-subir": ["./momentos/momentos.ts", 'boton("ghost", "momento-subir"'],
  };

  it("busca solo ids que están en index.html o que arma la herramienta", () => {
    const buscados = [...fuente.matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1] as string);
    expect(buscados).toEqual(expect.arrayContaining(["luma-q", "luma-ayuda", "csv-luma"]));
    const deLaHerramienta = (id: string): boolean => {
      const [archivo, crea] = DE_LA_HERRAMIENTA[id] ?? [];
      return !!archivo && !!crea && readFileSync(new URL(archivo, import.meta.url), "utf8").includes(crea);
    };
    expect(buscados.filter((id) => !new RegExp(`\\bid="${id}"`).test(html) && !deLaHerramienta(id))).toEqual([]);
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
