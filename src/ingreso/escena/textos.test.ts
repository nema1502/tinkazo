import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { claveDeLoGratis, TEXTOS_DE_LA_ENTRADA, TEXTOS_DE_LA_HUELLA, tx } from "./textos";

const { es, en, conEventos } = TEXTOS_DE_LA_ENTRADA, CLAVES = Object.keys(es) as Array<keyof typeof es>;
const HUELLA = Object.keys(TEXTOS_DE_LA_HUELLA.es) as Array<keyof typeof TEXTOS_DE_LA_HUELLA.es>;
const TODOS = [...Object.entries(es), ...Object.entries(en), ...Object.entries(TEXTOS_DE_LA_HUELLA.es), ...Object.entries(TEXTOS_DE_LA_HUELLA.en), ...Object.entries(conEventos.es), ...Object.entries(conEventos.en)];
const huecos = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? "").sort();

describe("lo que dice la ventana de entrar", () => {
  it("lo mismo en los dos idiomas, con los mismos huecos", () => {
    expect(Object.keys(en)).toEqual(CLAVES);
    expect(Object.keys(conEventos.en)).toEqual(Object.keys(conEventos.es));
    for (const k of CLAVES) expect(huecos(en[k]), k).toEqual(huecos(es[k]));
    expect(Object.keys(TEXTOS_DE_LA_HUELLA.en)).toEqual(HUELLA);
  });

  it("el inglés en ASCII, y ninguno con signos que no usamos, nombres de proveedores ni palabras de azar", () => {
    for (const t of [...Object.values(en), ...Object.values(conEventos.en), ...Object.values(TEXTOS_DE_LA_HUELLA.en)]) expect(t).toMatch(/^[\x20-\x7e]+$/);
    for (const [k, t] of TODOS) {
      expect(t, k).not.toMatch(/[;«»“”—–·→←]/u);
      expect(t, k).not.toMatch(/pollar|didit|passkey|token|hash|blockchain/iu);
      expect(t, k).not.toMatch(/\b(rifas?|loter[ií]a|boletos?|tickets?|apuestas?|raffles?|lottery|bets?)\b/iu);
    }
  });

  it("en voseo", () => {
    for (const k of CLAVES) expect(es[k], k).not.toMatch(/\b(elige|prueba de|escribe|pon|puedes|eres|tienes|instala|vuelve|abre|entra)(?![\p{L}])/iu);
  });
});

describe("lo que se dice si la huella no salió", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("dice qué botón tocar, y sin la bandera no se dice", () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    for (const k of HUELLA) expect(tx(k)).toBe(TEXTOS_DE_LA_HUELLA.es[k]);
    expect(tx("noSalio")).toBe(es.noSalio);
    vi.stubEnv("VITE_HUELLA_ENTRA", "");
    for (const k of HUELLA) expect(tx(k)).toBeUndefined();
  });
});

describe("lo que se promete gratis", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("dice el número de este armado, y si no se dan cada mes no lo promete", () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    for (const n of ["5", "3"]) {
      vi.stubEnv("VITE_GRATIS_MES_SORTEOS", n);
      expect(claveDeLoGratis()).toBe("g1");
      expect(tx("g1")).toContain(`Hasta ${n} `);
    }
    vi.stubEnv("VITE_GRATIS_MES", "");
    expect(claveDeLoGratis()).toBe("g1Prueba");
    for (const [k, t] of TODOS) expect(t, k).not.toMatch(/\b[35] (sorteos|eventos|free)\b/u);
  });
});

/** Todo lo que se escribe en el sitio y en los guiones, sin las pruebas. */
function* fuentes(carpeta: string): Generator<string> {
  for (const e of readdirSync(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) yield* fuentes(ruta);
    else if (/\.(?:ts|css|mjs|html)$/.test(e.name) && !/\.test\./.test(e.name)) yield ruta;
  }
}

describe("nada queda plegado", () => {
  it("en el sitio no queda ningún Más formas ni Otras formas de entrar", () => {
    const viejo = /M[aá]s formas de entrar|Otras formas de entrar|More ways to sign in|Other ways to sign in|data-otras-formas|login-otras|login-mas|hero-otras/;
    const quedan = ["index.html", ...fuentes("src"), ...fuentes("scripts")].filter((f) => viejo.test(readFileSync(f, "utf8")));
    expect(quedan).toEqual([]);
  });
});
