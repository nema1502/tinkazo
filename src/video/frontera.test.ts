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
    for (const [f, codigo] of FUENTES) for (const palabra of ["fetch(", "XMLHttpRequest", "WebSocket", "sendBeacon", "indexedDB", "document.cookie"]) expect(codigo.includes(palabra), `${f} usa ${palabra}`).toBe(false);
  });

  it("no usa el azar, y las escenas no miran el reloj: el mismo sorteo da el mismo video", () => {
    for (const [f, codigo] of FUENTES) {
      expect(codigo.includes("Math.random"), f).toBe(false);
      if (/^(escena|publico|lienzo|micro|caras|guion|sonido|letra)/.test(f)) expect(/performance\.now|Date\b/.test(codigo), f).toBe(false);
    }
  });

  it("de un juego sale solo su 3D: el que no lo tiene llega en micro", () => {
    for (const juego of SALEN_EN_EL_VIDEO) expect(JUEGOS_CON_3D as readonly string[]).toContain(juego);
  });
});

describe("lo que se lee", () => {
  const deUno = (l: "es" | "en"): string[] => Object.values(TEXTOS_DEL_VIDEO[l]).map((v) => (typeof v === "function" ? (v as (...x: number[]) => string)(3, 12) : v));

  it("está en los dos idiomas y son textos distintos", () => {
    const es = deUno("es"), en = deUno("en");
    expect(Object.keys(TEXTOS_DEL_VIDEO.es)).toEqual(Object.keys(TEXTOS_DEL_VIDEO.en));
    es.forEach((x, i) => expect(x).not.toBe(en[i]));
    expect([1, 3].map((n) => TEXTOS_DEL_VIDEO.es.seSortea(n, 1))).toEqual(["Se sortea entre 1 persona", "3 premios entre 1 persona"]);
    for (const x of en) expect(x).toMatch(/^[\x20-\x7e]+$/);
  });
});
