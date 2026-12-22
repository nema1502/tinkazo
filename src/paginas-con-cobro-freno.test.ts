import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { ESTATICOS_CON_COBRO, FRASES_SIN_COBRO, conCobroEnLaPagina, problemasDeLasPaginasConCobro, textosConCobro } from "./alta-textos-con-cobro";
import { paginaConCobro, paginasConCobro, textosDeLasPaginasConCobro } from "./paginas-con-cobro-build";
import { textoDeLaPortadaConRetiro } from "./costo-del-retiro-portada";

/**
 * La publicación de producción con la venta abierta no sale mientras el HTML, como sale construido, diga lo de antes: que
 * es gratis para todos, que los precios se publican pronto o que no se venden paquetes, o con lo de la compra todavía en un
 * template. Las páginas se leen tal como están escritas y se arman como las construye `vite.config.ts` con la venta
 * abierta (`paginasConCobro`). Con la venta cerrada o en piloto salen tal cual: el sitio de hoy.
 */

const raiz = new URL("../", import.meta.url);
const HOY: Readonly<Record<string, string>> = Object.fromEntries(
  readdirSync(raiz)
    .filter((f) => f.endsWith(".html"))
    .map((f) => [f, readFileSync(new URL(f, raiz), "utf8")]),
);
// La venta abierta para todos: es cuando las páginas tienen que decir la compra.
const PRODUCCION = { VERCEL_ENV: "production", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_PATROCINIO_URL_MAINNET: "https://pm.tinkazo.app" };
const FECHA = "2026-11-18";

/** Las páginas como las construye `vite.config.ts` con la venta abierta y la fecha puesta. */
const prendidas = (): Record<string, string> => paginasConCobro(PRODUCCION, HOY, FECHA);

describe("problemasDeLasPaginasConCobro", () => {
  it("fuera de la publicación de producción, o sin la compra, nunca frena: las vistas previas sirven para la prueba", () => {
    for (const env of [
      { ...PRODUCCION, VERCEL_ENV: "preview" },
      { ...PRODUCCION, VERCEL_ENV: undefined },
      { ...PRODUCCION, VITE_ALTA_PAGO: "" },
      { ...PRODUCCION, VITE_ALTA_PAGO: "0" },
      { ...PRODUCCION, VITE_ALTA: "" },
    ]) expect(problemasDeLasPaginasConCobro(env, HOY, null), JSON.stringify(env)).toEqual([]);
  });

  it("con la venta en piloto (sin VITE_VENTA_ABIERTA), la publicación de producción sale con las páginas de hoy: nadie sin la marca ve la compra", () => {
    for (const abierta of [undefined, "", "0"]) {
      const env = { ...PRODUCCION, VITE_VENTA_ABIERTA: abierta };
      expect(problemasDeLasPaginasConCobro(env, HOY, null), JSON.stringify(env)).toEqual([]);
    }
  });

  it("con las páginas de hoy, la publicación de producción con la compra no sale, y dice qué falta en cada una", () => {
    const p = problemasDeLasPaginasConCobro(PRODUCCION, HOY, FECHA);
    const en = (pagina: string): string[] => p.filter((x) => x.startsWith(pagina));
    expect(en("precios.html").join("\n")).toMatch(/template data-con-cobro/);
    expect(en("terminos.html").join("\n")).toMatch(/template data-con-cobro/);
    expect(en("precios.html").join("\n")).toMatch(/data-i="prNote"/);
    expect(en("index.html").join("\n")).toMatch(/data-i="faq3a"/);
    expect(en("index.html").join("\n")).toMatch(/ni paquetes de sorteos/);
    expect(en("ruleta-de-nombres.html").join("\n")).toMatch(/data-i="rulF3B"/);
    expect(en("terminos.html").join("\n")).toMatch(/data-i="tmMore4"/);
    expect(en("como-funciona.html").join("\n")).toMatch(/data-i-html="cfCostoB"/);
  });

  it("la descripción de la portada dice que participar es gratis, no que todo es gratis", () => {
    const frase =
      "Herramienta para elegir con justicia en eventos y clases. Participar es gratis, siempre. " +
      "No vende participaciones ni paquetes de sorteos.";
    expect(HOY["index.html"]).toContain(frase);
    expect((HOY["index.html"] as string).split(frase).length - 1).toBe(2);
    expect(HOY["index.html"]).not.toContain("Herramienta gratuita");
  });

  it("sin FECHA_DEL_COBRO tampoco sale: los términos dicen desde qué día valen", () => {
    expect(problemasDeLasPaginasConCobro(PRODUCCION, prendidas(), null)).toEqual([expect.stringMatching(/^Falta FECHA_DEL_COBRO/)]);
  });

  it("con el HTML como sale construido con la venta abierta, sale", () => {
    expect(problemasDeLasPaginasConCobro(PRODUCCION, prendidas(), FECHA)).toEqual([]);
  });

  it("construidas con la venta abierta: sin templates de la compra, sin frases de antes y con lo de ESTATICOS_CON_COBRO", () => {
    const p = prendidas();
    for (const [pagina, html] of Object.entries(p)) {
      expect(html, pagina).not.toMatch(/<template\b[^>]*\bdata-con-cobro\b/);
      for (const f of FRASES_SIN_COBRO) expect(html, `${pagina} ${f.source}`).not.toMatch(f);
    }
    for (const [pagina, textos] of Object.entries(ESTATICOS_CON_COBRO)) for (const t of textos) expect(p[pagina], pagina).toContain(t);
    // Las claves de textosConCobro() con su texto en español, y la fecha de los términos.
    const nuevos = textosConCobro(FECHA).es;
    expect(p["precios.html"]).toContain(`data-i="prNote">${nuevos.prNote}<`);
    expect(p["terminos.html"]).toContain(`data-i="tmPatrocinio">${nuevos.tmPatrocinio}<`);
    expect(p["terminos.html"]).toContain(`data-i="tmMore4">${nuevos.tmMore4}<`);
    expect(p["index.html"]).toContain(`data-i="faq3a">${nuevos.faq3a}<`);
    expect(p["como-funciona.html"]).toContain(`data-i-html="cfCostoB">${nuevos.cfCostoB}<`);
    // La lista de precios y los términos de la compra, fuera del template.
    expect(p["precios.html"]).toContain("data-paquetes");
    expect(p["terminos.html"]).toContain('id="compras"');
    // Lo del QR del banco, escondido: la compra con QR no está en el build.
    expect(p["terminos.html"]).toContain('data-con-qr hidden data-i="tmCompraPagoQr">');
    // Las descripciones dicen que participar es gratis, no que todo lo es. La de la portada lo dice siempre, con compra o sin ella.
    expect(p["index.html"]).toMatch(/<meta name="description" content="[^"]*Participar es gratis, siempre\." \/>/);
    expect(p["sorteo-para-meetup.html"]).toContain(`<meta name="description" content="${nuevos.descMeetup}" />`);
    expect(p["precios.html"]).toContain(`<meta name="description" content="${nuevos.descPrecios}" />`);
    // Aplicarlo dos veces no cambia nada.
    for (const [pagina, html] of Object.entries(p)) expect(conCobroEnLaPagina(html, { fecha: FECHA }), pagina).toBe(html);
  });

  it("con la compra con QR en el build, lo del QR se ve", () => {
    const html = paginaConCobro({ ...PRODUCCION, VITE_COMPRA_QR: "1" }, HOY["terminos.html"] as string, FECHA);
    expect(html).toContain('data-con-qr data-i="tmCompraPagoQr">');
    expect(html).not.toContain("data-con-qr hidden");
  });

  it("con la venta cerrada o en piloto, cada página sale tal cual: el sitio de hoy", () => {
    for (const env of [
      {},
      { VERCEL_ENV: "production" },
      { ...PRODUCCION, VITE_VENTA_ABIERTA: undefined },
      { ...PRODUCCION, VITE_VENTA_ABIERTA: "0" },
      { ...PRODUCCION, VITE_ALTA_PAGO: undefined },
      { ...PRODUCCION, VITE_ALTA: undefined },
      { ...PRODUCCION, VITE_PATROCINIO_URL_MAINNET: undefined },
    ]) {
      expect(textosDeLasPaginasConCobro(env, FECHA), JSON.stringify(env)).toBeNull();
      expect(paginasConCobro(env, HOY, FECHA), JSON.stringify(env)).toEqual(HOY);
    }
  });

  it("con el costo del retiro, la portada construida dice la respuesta de la compra con el costo, y sale", () => {
    const env = { ...PRODUCCION, VITE_RETIRO_COSTO: "0.50", VITE_RETIRO_CUENTA: "GDALL7OBL7A44KEXQJPQPKUFMS4A56UXWLTHNB3VIARSEJ65ILAZCFIT" };
    const p = paginasConCobro(env, HOY, FECHA);
    const faq = textoDeLaPortadaConRetiro(5_000_000n, null, true).es;
    expect(p["index.html"]).toContain(`data-i="faq3a">${faq}<`);
    expect(problemasDeLasPaginasConCobro(env, p, FECHA, textosDeLasPaginasConCobro(env, FECHA) ?? undefined)).toEqual([]);
  });

  it("un solo texto de antes alcanza para frenarla, y el problema nombra la página", () => {
    const listas = prendidas();
    const conTemplate = { ...listas, "terminos.html": HOY["terminos.html"] as string };
    expect(problemasDeLasPaginasConCobro(PRODUCCION, conTemplate, FECHA).every((x) => x.startsWith("terminos.html"))).toBe(true);
    const faq = { ...listas, "index.html": (listas["index.html"] as string).replace(textosConCobro(FECHA).es.faq3a as string, T.es.faq3a as string) };
    const p = problemasDeLasPaginasConCobro(PRODUCCION, faq, FECHA);
    expect(p.length).toBeGreaterThan(0);
    expect(p.every((x) => x.startsWith("index.html"))).toBe(true);
    // También si está solo en la vista previa al compartir.
    const previa = '<meta property="og:description" content="';
    const og = { ...listas, "precios.html": (listas["precios.html"] as string).replace(previa + (ESTATICOS_CON_COBRO["precios.html"] as string[])[0], `${previa}Los precios salen muy pronto.`) };
    expect(problemasDeLasPaginasConCobro(PRODUCCION, og, FECHA).length).toBeGreaterThan(0);
  });

  it("no escribe el valor de ninguna variable", () => {
    expect(problemasDeLasPaginasConCobro({ ...PRODUCCION, VITE_PATROCINIO_URL_MAINNET: "https://secreto.example" }, HOY, FECHA).join(" ")).not.toMatch(/secreto|https?:\/\/pm/);
  });

  it("vite.config.ts frena el build con esta regla y le pasa el entorno de la publicación", () => {
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
    expect(config).toMatch(/const entorno = loadEnv\(mode, __dirname, \["VITE_", "VERCEL_ENV"\]\);\s+\/\/[^\n]*\n\s+const paginas = paginasConCobro\(\s*entorno,/);
    expect(config).toMatch(/problemasDeLasPaginasConCobro\(entorno, paginas, undefined, textosDeLasPaginasConCobro\(entorno\) \?\? undefined\)/);
    expect(config).toMatch(/plugins: \[[^\]]*validarPaginasConCobro\(\)/);
    // La compra en el HTML va antes que el gratis por mes, como en el diccionario.
    expect(config).toMatch(/plugins: \[[^\]]*compraEnLasPaginas\(\),\s*(?:sinLaComisionEnLasPaginas\(\),\s*)?gratisPorMesEnLasPaginas\(\)/);
  });
});
