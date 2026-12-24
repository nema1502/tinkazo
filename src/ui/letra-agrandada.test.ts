import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lo que se encimaba con la letra agrandada o en una pantalla chica (#854). Lo muestra el navegador: acá queda en qué medidas rige cada
 * arreglo, para que un cambio de al lado no lo saque sin querer.
 */
const hoja = (cual: string): string => readFileSync(join(process.cwd(), "src", cual), "utf8").replace(/\r/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

type Pantalla = readonly [ancho: number, alto: number];
/** Si una medida de `@media` le toca a esa pantalla. Conoce solo las que se usan en estas reglas. */
function toca(medida: string, [w, h]: Pantalla): boolean {
  return medida.split(",").some((una) => una.split(" and ").every((parte) => {
    const [, que = "", n = "", de] = /\(([\w-]+): (\d+)(?:px)?(?:\/(\d+))?\)/.exec(parte) ?? [], cuanto = Number(n) / Number(de ?? 1);
    if (que === "max-width") return w <= cuanto;
    if (que === "min-width") return w >= cuanto;
    if (que === "max-height") return h <= cuanto;
    if (que === "min-height") return h >= cuanto;
    if (que === "min-aspect-ratio") return w / h >= cuanto;
    if (que === "max-aspect-ratio") return w / h <= cuanto;
    throw new Error(`medida que no se conoce: ${parte}`);
  }));
}
/** En qué medidas está escrita la regla que contiene ese texto. */
function medidasDe(css: string, regla: string): string[] {
  const salen: string[] = [];
  let medida = "";
  for (const linea of css.split("\n")) {
    if (linea.startsWith("@media")) medida = linea.slice(7, linea.indexOf("{")).trim();
    if (linea.includes(regla)) salen.push(medida);
    if (linea.startsWith("}") || (linea.startsWith("@media") && linea.trimEnd().endsWith("}"))) medida = "";
  }
  expect(salen.length, `no hay una regla con ${regla}`).toBeGreaterThan(0);
  return salen;
}
const rige = (css: string, regla: string, p: Pantalla): boolean => medidasDe(css, regla).some((m) => m === "" || toca(m, p));

/** Al 130 % cada pantalla mide 1,3 veces menos. */
const grande = (w: number, h: number): Pantalla => [Math.round(w / 1.3), Math.round(h / 1.3)];
const PARADOS = [[412, 785], [360, 640], [320, 568], grande(412, 785), grande(360, 640), grande(375, 667), grande(390, 664)] as const;

describe("Ganaron", () => {
  const falta = hoja("ui/show/quien-falta.css"), ganaron = hoja("ui/show/ganaron.css");
  it("la lista va al lado del QR solo con el celular acostado: parado quedaba una letra por renglón", () => {
    const alLado = ".sg-tabla:not(.sg-bloques:not(.sg-en-lista)) { margin-left: calc(var(--sg-lq) + 8px); }";
    for (const p of PARADOS) expect(rige(falta, alLado, p), p.join("x")).toBe(false);
    for (const p of [[800, 360], [844, 390], grande(800, 360)] as const) expect(rige(falta, alLado, p), p.join("x")).toBe(true);
  });
  it("en uno angosto el título entra entre el QR y la X, y le gana al tamaño de siempre", () => {
    const titulo = "body[data-mundo] :is(.sg-con-qr .sg-titulo, #_#_#_) { padding: 0 56px 0 106px; font-size: min(27px, 13vw - 14px); }";
    for (const p of [[320, 568], grande(360, 640), grande(412, 785)] as const) expect(rige(ganaron, titulo, p), p.join("x")).toBe(true);
    expect(rige(ganaron, titulo, [412, 785])).toBe(false);
  });
  it("con Más abierto en un celular corto el QR no tapa el menú", () => {
    for (const p of [[320, 568], grande(412, 785)] as const) expect(rige(falta, ":has(#mas-resultado[open]) .sg-qr", p), p.join("x")).toBe(true);
  });
  it("una lista que no entra se desvanece abajo", () => {
    expect(medidasDe(falta, ".sg-todos .sg-hay-mas { padding-bottom: 36px; mask-image:")).toEqual([""]);
  });
});

describe("de vuelta en la herramienta, los botones no tapan a quien ganó ni su premio", () => {
  const despues = hoja("ui/mundo/despues.css");
  it("la mesa ocupa lo que mide, así la escena termina arriba de ella", () => {
    expect(medidasDe(despues, "#momento-mesa#momento-mesa { z-index: 3; min-height: auto; }")).toEqual([""]);
  });
  it("con poco alto la gente deja su lugar y el cartel se ensancha", () => {
    for (const p of [[360, 640], [320, 568], [800, 360], [1024, 600], grande(412, 785), grande(1366, 768)] as const) {
      expect(rige(despues, "body[data-mundo-salio] .mu-publico { display: none; }", p), p.join("x")).toBe(true);
      expect(rige(despues, "--ancho: min(290px, (min(100vw, 760px) - 30px) / var(--son));", p), p.join("x")).toBe(true);
    }
    expect(rige(despues, "body[data-mundo-salio] .mu-publico { display: none; }", [412, 785])).toBe(false);
  });
});

describe("la herramienta", () => {
  const mundo = hoja("ui/mundo/mundo.css"), ventanas = hoja("ui/mundo/ventanas.css");
  it("la tecla queda siempre a la vista, abajo", () => {
    expect(medidasDe(mundo, ".mu-hoja > :is(.mu-tecla, .mu-cuantas, #momento-mesa#momento-mesa) { position: sticky; bottom: 0;")).toEqual([""]);
    expect(mundo).not.toContain("data-mu-bajo");
  });
  it("Pantalla y Detalles van con su dibujo donde el cartel de Prueba tapaba lo de al lado", () => {
    const solo = "header :is(.mu-pantalla, .mu-detalles) { gap: 0; padding: 0; }";
    for (const p of [grande(1440, 900), [1240, 800], [1366, 768], [768, 1024]] as const) expect(rige(mundo, solo, p), p.join("x")).toBe(true);
    for (const p of [[1024, 600], [1440, 900]] as const) expect(rige(mundo, solo, p), p.join("x")).toBe(false);
  });
  it("el nombre de un premio tiene todo el renglón en cualquier celular, y tres renglones en la repisa", () => {
    for (const p of PARADOS) expect(rige(ventanas, ".mu-tarjeta { grid-template-columns: 44px 58px minmax(0, 1fr); row-gap: 0; }", p), p.join("x")).toBe(true);
    expect(mundo).toMatch(/\.mu-repisa:not\(\.mu-salieron\) \.mu-n \{[^}]*-webkit-line-clamp: 3/);
  });
});

describe("la pantalla con el QR", () => {
  const css = hoja("juntos/mundo/pantalla.css");
  it("en un celular chico con la letra agrandada va una cosa debajo de la otra", () => {
    const columna = ".vp { display: flex; flex-direction: column; }", encimada = ".vp:has(.vp-nom .nom) .vp-premios { display: none; }";
    for (const p of [grande(360, 640), grande(375, 667), [206, 392]] as const) {
      expect(rige(css, columna, p), p.join("x")).toBe(true);
      expect(rige(css, encimada, p), p.join("x")).toBe(false);
    }
    expect(rige(css, columna, [320, 568])).toBe(false);
  });
  it("acostado y agrandado la gente no tapa los premios", () => {
    const sinGente = "(max-height: 300px) { .vp-gente { display: none; } }";
    expect(rige(css, sinGente, grande(800, 360))).toBe(true);
    expect(rige(css, sinGente, [800, 360])).toBe(false);
  });
});
