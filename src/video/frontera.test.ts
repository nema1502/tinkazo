import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JUEGOS_CON_3D } from "../games/tres/ofrecidos";
import { TEXTOS_DEL_VIDEO } from "./textos";
import { SALEN_EN_EL_VIDEO } from "./trato";

const DIR = new URL("./", import.meta.url);
/** El código de la carpeta, sin comentarios: un comentario puede nombrar lo que no se usa. */
const FUENTES = readdirSync(DIR).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => [f, readFileSync(new URL(f, DIR), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")] as const);

describe("lo que el video no hace", () => {
  it("no manda nada a ningún lado ni lo guarda", () => {
    for (const [f, codigo] of FUENTES) for (const palabra of [...(f === "sonido.ts" ? [] : ["fetch("]), "XMLHttpRequest", "WebSocket", "sendBeacon", "indexedDB", "document.cookie"]) expect(codigo.includes(palabra), `${f} usa ${palabra}`).toBe(false);
  });

  it("lo único que pide son los sonidos del sitio, por su nombre y sin mandar nada", () => {
    const pide = FUENTES.flatMap(([, codigo]) => [...codigo.matchAll(/fetch\(([^)]*)\)/g)].map((x) => x[1]));
    // Lo segundo es para poder cortarlo, y no lleva nada.
    expect(pide).toEqual(["`/sonidos/${nombre}.mp3`, { signal: corta.signal }"]);
  });

  it("no usa el azar, y las escenas no miran el reloj: el mismo sorteo da el mismo video", () => {
    for (const [f, codigo] of FUENTES) {
      expect(codigo.includes("Math.random"), f).toBe(false);
      if (/^(escena|plato|lienzo|cuerpos|caras|guion|compas|tomas|camara|sonido|sonoridad|letr)/.test(f)) expect(/performance\.now|Date\b/.test(codigo), f).toBe(false);
    }
  });

  it("de un juego sale solo su 3D: el que no lo tiene llega en micro", () => {
    for (const juego of SALEN_EN_EL_VIDEO) expect(JUEGOS_CON_3D as readonly string[]).toContain(juego);
  });
});

describe("lo que se lee", () => {
  const deUno = (l: "es" | "en"): string[] => Object.values(TEXTOS_DEL_VIDEO[l]).flatMap((v) => (typeof v === "function" ? (v as (x: number) => string | readonly string[])(3) : v) as string | string[]);

  it("está en los dos idiomas, y en inglés sin ninguna letra de otro teclado", () => {
    const en = deUno("en");
    expect(Object.keys(TEXTOS_DEL_VIDEO.es)).toEqual(Object.keys(TEXTOS_DEL_VIDEO.en));
    expect(deUno("es")).toHaveLength(en.length);
    for (const x of en) expect(x).toMatch(/^[\x20-\x7e]+$/);
    for (const x of [...deUno("es"), ...en]) expect(x).not.toMatch(/[;«»·—–→]/);
  });

  it("habla de uno o de varios como corresponde", () => {
    const { es, en } = TEXTOS_DEL_VIDEO;
    expect([es.quien(1).join(" "), es.quien(6).join(" ")]).toEqual(["¿Quién se lo lleva?", "¿Quién se los lleva?"]);
    expect([en.quien(1).join(" "), en.quien(6).join(" ")]).toEqual(["Who takes it home?", "Who takes them home?"]);
    expect([es.personas(1), es.personas(180), en.personas(1), en.personas(180)]).toEqual(["persona", "personas", "person", "people"]);
  });
});
