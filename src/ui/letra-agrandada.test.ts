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
    const titulo = "body[data-mundo] :is(.sg-con-qr .sg-titulo, #_#_#_) { padding: 0 56px 0 calc(var(--sg-lq) + 10px); font-size: clamp(20px, 15vw - 20px, 27px); }";
    for (const p of [[320, 568], grande(360, 640), grande(412, 785)] as const) expect(rige(ganaron, titulo, p), p.join("x")).toBe(true);
    expect(rige(ganaron, titulo, [412, 785])).toBe(false);
    // Donde no entra entre los dos, va debajo del QR: achicarlo lo dejaba en 8 px con el zoom al doble.
    const debajo = "body[data-mundo] :is(.sg-con-qr .sg-titulo, #_#_#_#_) { min-height: 0; margin-top: calc(var(--sg-lq) + 10px) !important; padding: 0; }";
    for (const p of [[206, 392], [180, 320], grande(320, 568)] as const) expect(rige(falta, debajo, p), p.join("x")).toBe(true);
    for (const p of [[320, 568], grande(360, 640)] as const) expect(rige(falta, debajo, p), p.join("x")).toBe(false);
  });
  it("la pregunta de No está se ve como tal aunque no haya bajado lo de quién falta: sus reglas van con el botón", () => {
    const show = hoja("ui/show/show.css");
    expect(medidasDe(show, ".sg-abajo .sg-ausente:has(.ausente-q) { position: absolute; left: 0; bottom: calc(100% + 14px); flex-wrap: wrap;")).toEqual([""]);
    expect(medidasDe(show, "body[data-mundo] :is(.sg .ausente-btn.si, #_#_#_) { background: var(--sg-tinta); color: #191919; }")).toEqual([""]);
    expect(medidasDe(show, "body[data-mundo] :is(.sg .ausente-q, #_#_) { flex: 1 0 100%;")).toEqual([""]);
  });
  it("con Más abierto en un celular corto el QR no tapa el menú", () => {
    for (const p of [[320, 568], grande(412, 785)] as const) expect(rige(falta, ":has(#mas-resultado[open]) .sg-qr", p), p.join("x")).toBe(true);
  });
  it("una lista que no entra se desvanece abajo", () => {
    // En proporción: con el zoom al doble la lista es baja, y 44 px fijos tapaban el nombre y el premio.
    expect(medidasDe(falta, ".sg-todos .sg-hay-mas { padding-bottom: min(36px, 4vh); mask-image: linear-gradient(#000 calc(100% - min(44px, 12%)), #0000); }")).toEqual([""]);
  });
  it("con el zoom al doble los botones son más bajos, y el lugar es de los nombres", () => {
    const bajos = ":not(.row *, .sg-falta-panel *), #_#_#_#_) { min-height: 46px;", css = hoja("ui/show/despues.css");
    for (const p of [[180, 320], [206, 392]] as const) expect(rige(css, bajos, p), p.join("x")).toBe(true);
    for (const p of [[360, 640], [320, 568], grande(360, 640), [800, 360]] as const) expect(rige(css, bajos, p), p.join("x")).toBe(false);
  });
  it("una palabra larga del premio, de a dos por renglón, no se sale del cartel", () => {
    expect(falta).toContain(".sg-dos .sg-premio { overflow-wrap: anywhere; hyphens: auto;");
  });
  it("lo que dice el QR baja con el anuncio, no después", () => {
    expect(hoja("ui/show/show.css")).toContain(".sg-con-letra .sg-qr:not(.sg-grande) .sg-qr-letra {");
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
    // En una compu con proyector la gente festeja y la línea del sello se lee, como siempre.
    const linea = "body[data-mundo-salio] main #sec-participants #tecla#tecla > .txstatus.ok:has(> a):not([style*=\"none\"]) { display: none !important; }";
    for (const p of [[412, 785], [1366, 650], [1280, 680]] as const) for (const regla of ["body[data-mundo-salio] .mu-publico { display: none; }", linea]) expect(rige(despues, regla, p), p.join("x")).toBe(false);
  });
  it("de cuatro a ocho en un celular corto: el nombre del juego deja su lugar, y en uno más corto también las figuras", () => {
    const nivel = "body[data-mundo-salio] .mu-escena:has(> .mu-varios) > .mu-nivel { display: none; }", figuras = "body[data-mundo-salio] .mu-varios .mu-levanta { display: none; }";
    for (const p of [[320, 568], grande(360, 640)] as const) expect(rige(despues, nivel, p), p.join("x")).toBe(true);
    expect([rige(despues, figuras, grande(360, 640)), rige(despues, figuras, [320, 568]), rige(despues, nivel, [412, 785])]).toEqual([true, false, false]);
  });
  it("en el celular más angosto van uno debajo del otro: tres al lado partían los apellidos", () => {
    const columna = "body[data-mundo-salio] .mu-pocos { --ancho: calc(100vw - 30px); flex-direction: column;";
    for (const p of [grande(320, 568), [206, 392]] as const) expect(rige(despues, columna, p), p.join("x")).toBe(true);
    expect(rige(despues, columna, [320, 568])).toBe(false);
  });
  it("con el zoom al doble queda pegada solo la tecla, a todo el ancho: Ver a todos y Mandar tapaban a quien ganó", () => {
    const sola = "#momento-mesa#momento-mesa#momento-mesa { grid-area: 2 / 1 / 3 / -1; bottom: -112px; }";
    for (const p of [[206, 392], [180, 320], grande(320, 568)] as const) expect(rige(despues, sola, p), p.join("x")).toBe(true);
    for (const p of [[320, 568], [360, 640], grande(360, 640), [400, 180]] as const) expect(rige(despues, sola, p), p.join("x")).toBe(false);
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
  it("Sorprendeme sigue a la vista con el celular acostado, y solo deja su lugar en uno parado y agrandado", () => {
    const sin = ".mu-abajo { display: none; }";
    // Un celular chico, o el navegador de adentro de una app, también es bajo: ahí se queda.
    for (const p of [[844, 390], [915, 412], [932, 430], [800, 360], [412, 785], [320, 568], [360, 500], [375, 515], [320, 454]] as const) expect(rige(mundo, sin, p), p.join("x")).toBe(false);
    for (const p of [grande(360, 640), grande(320, 568)] as const) expect(rige(mundo, sin, p), p.join("x")).toBe(true);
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
  it("y ahí el QR va arriba, justo después de los botones: es lo que se vino a mostrar", () => {
    const orden = (cual: string): number => Number(new RegExp(`${cual} \\{ order: (-?\\d+)`).exec(css)?.[1] ?? 0);
    expect([orden("\\.vp-mandos"), orden("\\.vp > \\.vp-qr")]).toEqual([-2, -1]);
    expect(rige(css, ".vp > .vp-qr { order: -1;", grande(360, 640))).toBe(true);
    expect(rige(css, ".vp > .vp-qr { order: -1;", [412, 785])).toBe(false);
  });
  it("acostado y agrandado la gente no tapa los premios", () => {
    const sinGente = "(max-height: 300px) { .vp-gente { display: none; } }";
    expect(rige(css, sinGente, grande(800, 360))).toBe(true);
    expect(rige(css, sinGente, [800, 360])).toBe(false);
  });
  it("acostado con seis premios o más, la gente deja su lugar a la segunda fila y queda cuántos son", () => {
    const fila = ".vp-dice:has(.vp-premios > :nth-child(6)) ~ .vp-gente .vp-grupo { display: none; }";
    for (const p of [[800, 360], [844, 390], [915, 412]] as const) expect(rige(css, fila, p), p.join("x")).toBe(true);
    for (const p of [[412, 785], [1366, 768]] as const) expect(rige(css, fila, p), p.join("x")).toBe(false);
  });
  it("acostado y con el zoom al doble los botones van al lado del QR y no encima", () => {
    const alLado = ".vp { display: grid; grid-template-columns: calc(100vh - 24px) minmax(0, 1fr);";
    for (const p of [[400, 180], [422, 195]] as const) expect(rige(css, alLado, p), p.join("x")).toBe(true);
    for (const p of [[800, 360], grande(800, 360), [206, 392]] as const) expect(rige(css, alLado, p), p.join("x")).toBe(false);
  });
});
