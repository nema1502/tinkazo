// La fecha de cada página en el mapa del sitio sigue a su texto: un buscador le hace caso solo si es cierta. La primera prueba
// es la que va a fallar cuando alguien cambie un texto, y dice qué correr.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { T } from "../../src/i18n";
import { MAPA, REGISTRO, alDia, fechasDelMapa, huellasDeHoy, problemasDelMapa, registroEnTexto } from "./fechas-del-mapa.mjs";
import { huellaDeLaPagina } from "./texto-de-la-pagina.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const registro = JSON.parse(readFileSync(join(raiz, REGISTRO), "utf8"));
const xml = readFileSync(join(raiz, MAPA), "utf8");
const huellas = huellasDeHoy(raiz, T);

describe("las fechas del mapa del sitio", () => {
  it("cada página lleva la del último cambio de su texto", () => {
    const problemas = problemasDelMapa({ huellas, registro, xml });
    expect(problemas, `${problemas.join("\n")}\nCorré node scripts/fechas-del-mapa.mjs y sumá al commit ${MAPA} y ${REGISTRO}.`).toEqual([]);
  });

  it("ninguna es del futuro", () => {
    const manana = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    for (const [pagina, { fecha }] of Object.entries(registro)) {
      expect(fecha, pagina).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(fecha <= manana, `${pagina}: ${fecha}`).toBe(true);
    }
  });

  it("el registro está escrito como lo escribe el guion, un renglón por página", () => {
    expect(readFileSync(join(raiz, REGISTRO), "utf8").replace(/\r\n/g, "\n")).toBe(registroEnTexto(registro));
  });
});

describe("cuándo cambia la huella de una página", () => {
  const dicc = { es: { t: "Precios", d: "Cuánto cuesta", a: "Gratis", b: "Paga {p}" }, en: { t: "Pricing", d: "What it costs", a: "Free", b: "Pays {p}" } };
  const pagina = ({ texto = "Gratis", menu = "Juegos", titulo = "Precios", extra = "", molde = "Paga {p}" } = {}) =>
    `<!doctype html><html lang="es" data-titulo-clave="t" data-desc-clave="d"><head><title>${titulo}</title><meta name="description" content="Cuánto cuesta" /></head>` +
    `<body><header><nav><a href="/">${menu}</a></nav></header><main><h1 data-i="a">${texto}</h1>${extra}<template data-con-comision><p data-i="b">${molde}</p></template></main><footer>${menu}</footer></body></html>`;
  const base = huellaDeLaPagina(pagina(), dicc);

  it("con el texto, el título o lo que entra con algo prendido", () => {
    expect(huellaDeLaPagina(pagina({ texto: "Gratis siempre" }), dicc)).not.toBe(base);
    expect(huellaDeLaPagina(pagina({ titulo: "Otros precios" }), dicc)).not.toBe(base);
    expect(huellaDeLaPagina(pagina({ molde: "Paga {p} y {m}" }), dicc)).not.toBe(base);
  });

  it("con el texto en inglés, aunque el español quede igual", () => {
    expect(huellaDeLaPagina(pagina(), { ...dicc, en: { ...dicc.en, a: "Always free" } })).not.toBe(base);
    expect(huellaDeLaPagina(pagina(), { ...dicc, en: { ...dicc.en, d: "The price" } })).not.toBe(base);
  });

  it("no con el menú, el pie, un guion, un dibujo, los espacios ni la herramienta de sortear", () => {
    expect(huellaDeLaPagina(pagina({ menu: "Los juegos" }), dicc)).toBe(base);
    expect(huellaDeLaPagina(pagina({ extra: "\n   <script>1</script><svg><title>x</title></svg>\n" }), dicc)).toBe(base);
    expect(huellaDeLaPagina(pagina({ extra: '<section class="block app-only"><p>Sellar la lista</p></section>' }), dicc)).toBe(base);
    expect(huellaDeLaPagina(pagina(), { ...dicc, en: { ...dicc.en, otra: "Unused" } })).toBe(base);
  });
});

describe("problemasDelMapa y alDia", () => {
  const mapa = (a, b) =>
    `<urlset>\n  <url><loc>https://tinkazo.app/</loc><lastmod>${a}</lastmod>\n  </url>\n  <url><loc>https://tinkazo.app/precios.html</loc><lastmod>${b}</lastmod>\n  </url>\n</urlset>\n`;
  const ayer = { "index.html": { fecha: "2026-12-01", huella: "aa" }, "precios.html": { fecha: "2026-12-02", huella: "bb" } };

  it("todo igual: nada que decir y nada que cambiar", () => {
    const x = mapa("2026-12-01", "2026-12-02");
    const hoy = { "index.html": "aa", "precios.html": "bb" };
    expect(problemasDelMapa({ huellas: hoy, registro: ayer, xml: x })).toEqual([]);
    expect(alDia({ huellas: hoy, registro: ayer, xml: x, hoy: "2026-12-22" })).toEqual({ registro: ayer, xml: x, cambiaron: [] });
  });

  it("un texto que cambió se dice por su nombre, y el guion le pone la fecha de hoy solo a esa página", () => {
    const x = mapa("2026-12-01", "2026-12-02");
    const hoy = { "index.html": "aa", "precios.html": "cc" };
    expect(problemasDelMapa({ huellas: hoy, registro: ayer, xml: x })).toEqual(["Cambió el texto de precios.html y su fecha en el mapa del sitio no."]);
    const nuevo = alDia({ huellas: hoy, registro: ayer, xml: x, hoy: "2026-12-22" });
    expect(nuevo.cambiaron).toEqual(["precios.html"]);
    expect(nuevo.xml).toBe(mapa("2026-12-01", "2026-12-22"));
    expect(problemasDelMapa({ huellas: hoy, registro: nuevo.registro, xml: nuevo.xml })).toEqual([]);
  });

  it("una fecha cambiada a mano en el mapa, una página sin entrada y una que ya no está también se dicen", () => {
    const hoy = { "index.html": "aa", "precios.html": "bb" };
    expect(problemasDelMapa({ huellas: hoy, registro: ayer, xml: mapa("2026-12-20", "2026-12-02") })).toEqual([
      "public/sitemap.xml dice 2026-12-20 para index.html, y su texto cambió por última vez el 2026-12-01.",
    ]);
    expect(problemasDelMapa({ huellas: { ...hoy, "nueva.html": "dd" }, registro: ayer, xml: mapa("2026-12-01", "2026-12-02") })).toEqual(["nueva.html no está en public/sitemap.xml: sumá su entrada, igual que las otras."]);
    expect(() => alDia({ huellas: { ...hoy, "nueva.html": "dd" }, registro: ayer, xml: mapa("2026-12-01", "2026-12-02"), hoy: "2026-12-22" })).toThrow(/nueva\.html no está/);
    expect(problemasDelMapa({ huellas: { "index.html": "aa" }, registro: ayer, xml: mapa("2026-12-01", "2026-12-02") })).toEqual(["precios.html ya no es una página pública y sigue en scripts/lib/fechas-del-mapa.json."]);
  });

  it("lee la fecha de cada página por su dirección", () => {
    expect(fechasDelMapa(mapa("2026-12-01", "2026-12-02"), ["precios.html", "index.html", "otra.html"])).toEqual({ "precios.html": "2026-12-02", "index.html": "2026-12-01", "otra.html": null });
  });
});
