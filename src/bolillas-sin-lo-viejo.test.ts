// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEXTOS } from "./games/pixi/bolillas-textos";
import { T } from "./i18n";
import { GUIONES } from "./marca-creadores";
import { PT } from "./idiomas/pt";

/**
 * Bolillas se jugaba en un salar, adentro de un círculo de tiza. Desde el 26 de diciembre de 2026 se juega con un hoyo en la tierra, y nada
 * de lo que habla de él puede seguir contando lo de antes. La edición del Salar de la carrera es otra cosa y no se mira.
 */
const leer = (f: string): string => readFileSync(join(process.cwd(), f), "utf8");
const VIEJO = /\bsalar\b|uyuni|\btiza\b|c[ií]rculo|vitral|salt flat|\bsalt\b|\bchalk\b|\bcircle\b/iu;
/** Los renglones de un documento que hablan de Bolillas. */
const renglones = (f: string): string[] => leer(f).split("\n").filter((l) => /bolillas/iu.test(l) && /^\| (\*\*)?Bolillas/u.test(l));

describe("Bolillas cuenta el hoyo, y nada de lo de antes", () => {
  it("en los textos del sitio y del relator, en todos los idiomas", () => {
    for (const [idioma, textos] of [["es", T.es], ["en", T.en], ["pt", PT]] as const) for (const [clave, v] of Object.entries(textos as Record<string, unknown>)) {
      if (!/bolillas/iu.test(clave)) continue;
      const dice = typeof v === "function" ? String((v as (...a: number[]) => string)(3, 12, 11)) : String(v);
      expect(dice, `${clave} en ${idioma}`).not.toMatch(VIEJO);
    }
    for (const idioma of ["es", "en"] as const) for (const [clave, v] of Object.entries(TEXTOS[idioma])) expect(typeof v === "function" ? v("Ana") : v, clave).not.toMatch(VIEJO);
    // Y lo que cuenta es la regla.
    for (const [a, b] of [[T.es.gcBolillas, /hoyo/], [T.en.gcBolillas, /hole/], [T.es.jgBolillasB, /una sola bolilla/], [T.en.jgBolillasB, /just one marble/]] as const) expect(String(a)).toMatch(b);
  });

  it("en lo que le contesta a un asistente que pregunta por los juegos", () => {
    const todo = leer("packages/mcp/src/games.ts"), desde = todo.indexOf("  bolillas: {"), suyo = todo.slice(desde, todo.indexOf("  },", desde));
    expect(suyo).toMatch(/hoyo/);
    expect(suyo).toMatch(/hole/);
    expect(suyo).not.toMatch(VIEJO);
  });

  it("en el guion para creadores", () => {
    expect(JSON.stringify(GUIONES.filter((g) => g.juego === "bolillas"))).not.toMatch(VIEJO);
    const todo = leer("src/marca-creadores.ts"), suyo = todo.slice(todo.indexOf('juego: "bolillas",\n    nombre'), todo.indexOf("];", todo.indexOf('juego: "bolillas",\n    nombre')));
    expect(suyo.length).toBeGreaterThan(400);
    expect(suyo).not.toMatch(VIEJO);
  });

  it("en las guías del blog, también lo que dicen sus fotos a quien no las ve", () => {
    for (const f of ["blog/tombola-con-nombres.html", "blog/premios-para-sorteos.html"]) {
      const doc = new DOMParser().parseFromString(leer(f), "text/html");
      const fotos = [...doc.querySelectorAll('img[src*="bolillas"]')];
      expect(fotos.length, f).toBeGreaterThan(0);
      for (const x of fotos) expect(x.getAttribute("alt") ?? "", f).not.toMatch(VIEJO);
      for (const p of doc.querySelectorAll("p, h2, h3, figcaption, li")) if (/canica|bolilla|marble/iu.test(p.textContent ?? "")) expect(p.textContent, f).not.toMatch(VIEJO);
    }
  });

  it("en los documentos y en la ficha", () => {
    expect(leer("docs/juegos/bolillas.md")).not.toMatch(VIEJO);
    for (const f of ["docs/juegos.md", "docs/games.en.md", "docs/marca.md", "docs/motores.md"]) {
      expect(renglones(f).length, f).toBeGreaterThan(0);
      for (const l of renglones(f)) expect(l, f).not.toMatch(VIEJO);
    }
    // Hoyitos y bizcocho nombran también juegos de sacar monedas: se dice el hoyo.
    for (const f of ["docs/juegos/bolillas.md", "src/i18n.ts", "src/games/pixi/bolillas-textos.ts"]) expect(leer(f), f).not.toMatch(/hoyitos|bizcocho/iu);
  });

  it("en el código del juego", () => {
    for (const carpeta of ["src/games/pixi", "src/games/tres", "src/games/largadas"]) for (const f of readdirSync(join(process.cwd(), carpeta))) {
      if (/^bolillas.*\.ts$/u.test(f)) expect(leer(`${carpeta}/${f}`), f).not.toMatch(/\bsalar\b|uyuni|\btiza\b|vitral/iu);
    }
  });
});
