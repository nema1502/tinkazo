import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { conGratisMes, conGratisMesEnLaPagina } from "./alta-textos-con-cobro";
import { PAGINAS_CON_LA_COMISION, PORTADA_CON_LA_COMISION, TEXTOS_SIN_COMISION, sinLaComisionEnLaPagina, textosSinComision } from "./comision-en-textos";
import { problemasDeLaPortadaConRetiro, textoDeLaPortadaConRetiro } from "./costo-del-retiro-portada";
import { paginaConCobro } from "./paginas-con-cobro-build";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";

/**
 * La comisión de las campañas solo se anuncia con la comisión configurada. Sin red: se lee el diccionario armado con el
 * entorno que se le pasa y el HTML tal como está escrito.
 */

/** Una cuenta de verdad de testnet (pública): la que recibe el costo del retiro en estas pruebas. */
const CUENTA = "GDALL7OBL7A44KEXQJPQPKUFMS4A56UXWLTHNB3VIARSEJ65ILAZCFIT";
const RETIRO = { VITE_RETIRO_COSTO: "0.50", VITE_RETIRO_CUENTA: CUENTA };
/** El costo del retiro y la comisión como están en producción: retirar 0,50 y el 2 % con mínimo de 1,50. */
const CON_COMISION = {
  ...RETIRO,
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
};
const GRATIS_MES = { VITE_GRATIS_MES: "1", VITE_GRATIS_MES_SORTEOS: "5" };

const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");
const HOY = { "index.html": leer("index.html"), "ruleta-de-nombres.html": leer("ruleta-de-nombres.html"), "precios.html": leer("precios.html") };
const PORTERO = "https://pm.tinkazo.app";
/** El costo del retiro de producción, con la publicación de producción, sin la comisión. */
const PRODUCCION_SIN_COMISION = { ...RETIRO, VERCEL_ENV: "production" };
/** La compra de sorteos abierta a todos. */
const CON_COMPRA = { VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_PATROCINIO_URL_MAINNET: PORTERO };

const largo = (s: string): number => [...s].length;
const meta = (html: string, nombre: string): string => html.match(new RegExp(`<meta (?:name|property)="${nombre}" content="([^"]*)"`))?.[1] ?? "";
const descripcionDelLd = (html: string): string => html.match(/"@id":"https:\/\/tinkazo\.app\/precios\.html#webpage"[^}]*?"description":"([^"]*)"/)?.[1] ?? "";

/** La descripción de Precios de producción, con la comisión: la que está escrita en el HTML. */
const DESCPRECIOS_CON_COMISION = {
  es: "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis, y paga una comisión por premios en dólares digitales.",
  en: "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free and pay a fee on campaigns with prizes in digital dollars.",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("./stellar/deployments.json");
  vi.resetModules();
});

type Claves = Record<"rulF3B" | "descPrecios" | "faq3a", string>;

/** El diccionario como lo arma `i18n.ts` con ese entorno, y con o sin el modo Oficial. */
async function diccionario(env: Record<string, string>, sinModoOficial = false): Promise<Record<"es" | "en", Claves>> {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.doUnmock("./stellar/deployments.json");
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  if (sinModoOficial) {
    const real = (await import("./stellar/deployments.json")).default;
    vi.resetModules();
    vi.doMock("./stellar/deployments.json", () => ({ default: { ...real, mainnet: null } }));
  }
  const { T } = await import("./i18n");
  const de = (l: "es" | "en"): Claves => ({ rulF3B: String(T[l].rulF3B), descPrecios: String(T[l].descPrecios), faq3a: String(T[l].faq3a) });
  return { es: de("es"), en: de("en") };
}

describe("los textos sin la comisión", () => {
  it("son la frase de siempre sin el anuncio del cobro", () => {
    expect(TEXTOS_SIN_COMISION.es.rulF3B).toBe(
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Los gratis que recibís al preparar tu aparato para sellar son una sola vez. Participar y comprobar es gratis, siempre.",
    );
    expect(TEXTOS_SIN_COMISION.en.rulF3B).toBe(
      "Run your first 3 Live draws for free. For more, use a coupon. The free ones you get when you set up your device to seal come only once. Taking part and checking are always free.",
    );
    expect(TEXTOS_SIN_COMISION.es.descPrecios).toBe(
      "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Mirá qué incluye cada sorteo.",
    );
    expect(TEXTOS_SIN_COMISION.en.descPrecios).toBe(
      "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free. For more, use a coupon. See what each draw includes.",
    );
  });

  it("lo único que se saca de la ruleta es la frase del cobro", () => {
    expect(TEXTOS_MODO_OFICIAL.es.rulF3B).toBe(
      `${TEXTOS_SIN_COMISION.es.rulF3B} Si organizás una campaña con premios en dólares digitales, pagás una comisión, como dice la página Precios.`,
    );
    expect(TEXTOS_MODO_OFICIAL.en.rulF3B).toBe(
      `${TEXTOS_SIN_COMISION.en.rulF3B} If you run a campaign with prizes in digital dollars, you pay a fee, as the Pricing page says.`,
    );
  });

  it("lo único que se saca de la respuesta de la portada es el anuncio del cobro y el aviso de los precios", () => {
    expect(TEXTOS_MODO_OFICIAL.es.faq3a).toBe(
      (TEXTOS_SIN_COMISION.es.faq3a as string).replace(
        "siempre. En el modo Oficial",
        "siempre. Si organizás una campaña con premios en dólares digitales, pagás una comisión. Los precios están en la página Precios. En el modo Oficial",
      ),
    );
    expect(TEXTOS_MODO_OFICIAL.en.faq3a).toBe(
      (TEXTOS_SIN_COMISION.en.faq3a as string).replace(
        "always free. In Live mode",
        "always free. If you run a campaign with prizes in digital dollars, you pay a fee. The prices are on the Pricing page. In Live mode",
      ),
    );
  });

  it("no anuncian ninguna comisión de las campañas, y en inglés van en ASCII y sin punto y coma", () => {
    for (const l of ["es", "en"] as const) {
      for (const [clave, texto] of Object.entries(TEXTOS_SIN_COMISION[l])) {
        expect(texto, `${l} ${clave}`).not.toMatch(/pagás una comisión|paga una comisión|you pay a fee|pay a fee/);
        expect(texto, `${l} ${clave}`).not.toMatch(/[;«»·]/);
      }
    }
    for (const texto of Object.values(TEXTOS_SIN_COMISION.en)) expect(texto).toMatch(/^[\x20-\x7E]+$/);
    for (const clave of ["rulF3B", "descPrecios"] as const) {
      expect(TEXTOS_SIN_COMISION.es[clave]).not.toMatch(/comisi[oó]n/);
      expect(TEXTOS_SIN_COMISION.en[clave]).not.toMatch(/\bfee\b/);
    }
  });

  it("la descripción de Precios mide de 140 a 160 caracteres en los dos idiomas, y también con el gratis por mes de 1 a 10", () => {
    for (const l of ["es", "en"] as const) {
      const base = TEXTOS_SIN_COMISION[l].descPrecios;
      expect(largo(base), `${l} sin el gratis por mes`).toBeGreaterThanOrEqual(140);
      expect(largo(base), `${l} sin el gratis por mes`).toBeLessThanOrEqual(160);
      for (let n = 1; n <= 10; n++) {
        const conMes = conGratisMes(base, l, n);
        expect(largo(conMes), `${l} con ${n} por mes`).toBeGreaterThanOrEqual(140);
        expect(largo(conMes), `${l} con ${n} por mes`).toBeLessThanOrEqual(160);
        expect(conMes, `${l} con ${n} por mes`).toContain(`${n} `);
        expect(conMes, `${l} con ${n} por mes`).not.toMatch(/primeros 3|first 3/);
      }
    }
  });

  it("la descripción de producción, con la comisión, también mide de 140 a 160, sola y con el gratis por mes de 1 a 10", () => {
    for (const l of ["es", "en"] as const) {
      expect(largo(DESCPRECIOS_CON_COMISION[l]), l).toBeGreaterThanOrEqual(140);
      expect(largo(DESCPRECIOS_CON_COMISION[l]), l).toBeLessThanOrEqual(160);
      for (let n = 1; n <= 10; n++) expect(largo(conGratisMes(DESCPRECIOS_CON_COMISION[l], l, n)), `${l} con ${n} por mes`).toBeLessThanOrEqual(160);
    }
  });
});

describe("cuándo van encima del diccionario", () => {
  it("sin comisión, devuelve las frases sin el cobro", () => {
    expect(textosSinComision({})).toEqual(TEXTOS_SIN_COMISION);
    // Con el retiro configurado pero sin la comisión, tampoco hay comisión.
    expect(textosSinComision(RETIRO)).toEqual(TEXTOS_SIN_COMISION);
  });

  it("con la comisión configurada no cambia nada", () => {
    expect(textosSinComision(CON_COMISION)).toBeNull();
  });

  it("sin comisión, la descripción de Precios, la ruleta y la portada no anuncian el cobro", async () => {
    const t = await diccionario({});
    for (const l of ["es", "en"] as const) {
      expect(t[l].rulF3B, l).toBe(TEXTOS_SIN_COMISION[l].rulF3B);
      expect(t[l].descPrecios, l).toBe(TEXTOS_SIN_COMISION[l].descPrecios);
      expect(t[l].faq3a, l).toBe(TEXTOS_SIN_COMISION[l].faq3a);
      expect(t[l].rulF3B, l).not.toMatch(/comisi[oó]n|\bfee\b/);
      expect(t[l].descPrecios, l).not.toMatch(/comisi[oó]n|\bfee\b/);
      expect(t[l].faq3a, l).not.toMatch(/pagás una comisión|you pay a fee/);
    }
  });

  it("sin comisión y con el costo del retiro, la portada dice el retiro y no anuncia la comisión", async () => {
    const t = await diccionario(RETIRO);
    expect({ es: t.es.faq3a, en: t.en.faq3a }).toEqual(textoDeLaPortadaConRetiro(5_000_000n));
    for (const l of ["es", "en"] as const) expect(t[l].faq3a, l).not.toMatch(/comisi[oó]n|\bfee\b|2\s?%/);
    expect(t.es.rulF3B).toBe(TEXTOS_SIN_COMISION.es.rulF3B);
  });

  it("con la comisión, la ruleta, la descripción y la portada dicen lo de producción", async () => {
    const t = await diccionario(CON_COMISION);
    expect(t.es.rulF3B).toBe(TEXTOS_MODO_OFICIAL.es.rulF3B);
    expect(t.en.rulF3B).toBe(TEXTOS_MODO_OFICIAL.en.rulF3B);
    expect(t.es.descPrecios).toBe(DESCPRECIOS_CON_COMISION.es);
    expect(t.en.descPrecios).toBe(DESCPRECIOS_CON_COMISION.en);
    expect({ es: t.es.faq3a, en: t.en.faq3a }).toEqual(textoDeLaPortadaConRetiro(5_000_000n, { pb: 200n, minimo: 15_000_000n }));
  });

  it("con la comisión, el diccionario y el HTML de Precios y de la ruleta dicen lo mismo", async () => {
    const t = await diccionario(CON_COMISION);
    const precios = HOY["precios.html"];
    expect(meta(precios, "description")).toBe(t.es.descPrecios);
    expect(descripcionDelLd(precios)).toBe(t.es.descPrecios);
    expect(meta(precios, "og:description")).toBe(t.en.descPrecios);
    expect(meta(precios, "twitter:description")).toBe(t.en.descPrecios);
    const ruleta = HOY["ruleta-de-nombres.html"];
    expect(ruleta).toContain(`data-i="rulF3B">${t.es.rulF3B}</p>`);
    expect(ruleta).toContain(`"text":"${t.es.rulF3B}"`);
    for (const l of ["es", "en"] as const) {
      expect(largo(t[l].descPrecios), l).toBeGreaterThanOrEqual(140);
      expect(largo(t[l].descPrecios), l).toBeLessThanOrEqual(160);
    }
  });

  it("sin comisión, el HTML reescrito de Precios y de la ruleta dice lo mismo que el diccionario", async () => {
    const t = await diccionario({});
    const precios = sinLaComisionEnLaPagina({}, "precios.html", HOY["precios.html"]).html;
    expect(meta(precios, "description")).toBe(t.es.descPrecios);
    expect(descripcionDelLd(precios)).toBe(t.es.descPrecios);
    expect(meta(precios, "og:description")).toBe(t.en.descPrecios);
    expect(meta(precios, "twitter:description")).toBe(t.en.descPrecios);
    const ruleta = sinLaComisionEnLaPagina({}, "ruleta-de-nombres.html", HOY["ruleta-de-nombres.html"]).html;
    expect(ruleta).toContain(`data-i="rulF3B">${t.es.rulF3B}</p>`);
    expect(ruleta).toContain(`"text":"${t.es.rulF3B}"`);
  });

  it("el gratis por mes con la comisión configurada sigue diciendo la comisión, y cabe en 160 caracteres", async () => {
    const t = await diccionario({ ...CON_COMISION, ...GRATIS_MES });
    expect(t.es.descPrecios).toBe("Participar y comprobar es gratis, siempre. Quien organiza recibe hasta 5 sorteos oficiales gratis por mes, y las campañas con premios pagan una comisión.");
    expect(t.en.descPrecios).toBe("Taking part and checking a draw are always free. Organizers get up to 5 free Live draws a month, and campaigns with prizes pay a fee.");
    for (const l of ["es", "en"] as const) expect(largo(t[l].descPrecios), l).toBeLessThanOrEqual(160);
    // El HTML de producción con el gratis por mes dice lo mismo que el diccionario.
    const precios = conGratisMesEnLaPagina(HOY["precios.html"], 5);
    expect(meta(precios, "description")).toBe(t.es.descPrecios);
    expect(meta(precios, "og:description")).toBe(t.en.descPrecios);
  });

  it("el gratis por mes sin comisión dice lo mismo en el diccionario y en el HTML reescrito, y mide de 140 a 160", async () => {
    const t = await diccionario(GRATIS_MES);
    const precios = conGratisMesEnLaPagina(sinLaComisionEnLaPagina({}, "precios.html", HOY["precios.html"]).html, 5);
    expect(t.es.descPrecios).toBe(
      "Participar y comprobar es gratis, siempre. Quien organiza tiene 5 sorteos oficiales gratis cada mes, mientras haya lugar. Para más, usá un cupón.",
    );
    expect(meta(precios, "description")).toBe(t.es.descPrecios);
    expect(meta(precios, "og:description")).toBe(t.en.descPrecios);
    expect(meta(precios, "twitter:description")).toBe(t.en.descPrecios);
    expect(descripcionDelLd(precios)).toBe(t.es.descPrecios);
    for (const l of ["es", "en"] as const) {
      expect(largo(t[l].descPrecios), l).toBeGreaterThanOrEqual(140);
      expect(largo(t[l].descPrecios), l).toBeLessThanOrEqual(160);
    }
  });

  it("sin el modo Oficial, la ruleta y la portada quedan como siempre y la descripción de Precios no anuncia la comisión", async () => {
    const t = await diccionario({}, true);
    // Los de siempre, sin nada del modo Oficial ni de cupones, que ese build no ofrece.
    expect(t.es.rulF3B).toContain("Hoy Tinkazo es gratis también para quien sortea");
    expect(t.en.rulF3B).toContain("Today Tinkazo is also free for whoever runs the draw");
    expect(t.es.faq3a).toContain("Hoy es gratis para todos");
    expect(t.en.faq3a).toContain("It's free for everyone today");
    for (const l of ["es", "en"] as const) {
      expect(t[l].rulF3B, l).not.toMatch(/cup[oó]n|coupon|Oficial|Live/);
      expect(t[l].faq3a, l).not.toMatch(/cup[oó]n|coupon|Oficial|Live/);
      expect(t[l].descPrecios, l).toBe(TEXTOS_SIN_COMISION[l].descPrecios);
    }
  });
});

describe("el HTML de la ruleta y de Precios sin la comisión", () => {
  it("sin comisión, cada frase con la comisión pasa a la del diccionario, en todas sus copias, y no avisa nada", () => {
    const ruleta = sinLaComisionEnLaPagina({}, "ruleta-de-nombres.html", HOY["ruleta-de-nombres.html"]);
    expect(ruleta.avisos).toEqual([]);
    expect(ruleta.html).not.toContain("pagás una comisión, como dice la página Precios");
    // El párrafo y la respuesta de los datos para buscadores.
    expect(ruleta.html.split(TEXTOS_SIN_COMISION.es.rulF3B).length - 1).toBe(HOY["ruleta-de-nombres.html"].split(TEXTOS_MODO_OFICIAL.es.rulF3B as string).length - 1);
    expect(ruleta.html).toContain(`data-i="rulF3B">${TEXTOS_SIN_COMISION.es.rulF3B}</p>`);
    expect(ruleta.html).toContain(`"text":"${TEXTOS_SIN_COMISION.es.rulF3B}"`);

    const precios = sinLaComisionEnLaPagina({}, "precios.html", HOY["precios.html"]);
    expect(precios.avisos).toEqual([]);
    expect(precios.html).not.toMatch(/paga una comisión por premios|pay a fee on campaigns/);
    expect(meta(precios.html, "description")).toBe(TEXTOS_SIN_COMISION.es.descPrecios);
    expect(descripcionDelLd(precios.html)).toBe(TEXTOS_SIN_COMISION.es.descPrecios);
    expect(meta(precios.html, "og:description")).toBe(TEXTOS_SIN_COMISION.en.descPrecios);
    expect(meta(precios.html, "twitter:description")).toBe(TEXTOS_SIN_COMISION.en.descPrecios);
  });

  it("solo cambia esas frases: lo demás de la página queda igual", () => {
    for (const [pagina, html] of Object.entries(HOY)) {
      const nuevo = sinLaComisionEnLaPagina({}, pagina, html).html;
      let vuelta = nuevo;
      if (pagina === "ruleta-de-nombres.html") vuelta = vuelta.split(TEXTOS_SIN_COMISION.es.rulF3B).join(TEXTOS_MODO_OFICIAL.es.rulF3B as string);
      else if (pagina === "index.html") vuelta = vuelta.split(TEXTOS_SIN_COMISION.es.faq3a).join(PORTADA_CON_LA_COMISION);
      else {
        vuelta = vuelta.split(TEXTOS_SIN_COMISION.es.descPrecios).join(DESCPRECIOS_CON_COMISION.es);
        vuelta = vuelta.split(TEXTOS_SIN_COMISION.en.descPrecios).join(DESCPRECIOS_CON_COMISION.en);
      }
      expect(vuelta, pagina).toBe(html);
    }
  });

  it("con la comisión configurada el HTML sale idéntico", () => {
    for (const [pagina, html] of Object.entries(HOY)) {
      const r = sinLaComisionEnLaPagina(CON_COMISION, pagina, html);
      expect(r.html, pagina).toBe(html);
      expect(r.avisos, pagina).toEqual([]);
    }
  });

  it("una página que no es de la lista sale idéntica", () => {
    const otra = leer("terminos.html");
    expect(sinLaComisionEnLaPagina({}, "terminos.html", otra)).toEqual({ html: otra, avisos: [] });
    expect([...PAGINAS_CON_LA_COMISION].sort()).toEqual(["index.html", "precios.html", "ruleta-de-nombres.html"]);
  });

  it("aplicarlo dos veces no cambia nada ni avisa", () => {
    for (const [pagina, html] of Object.entries(HOY)) {
      const una = sinLaComisionEnLaPagina({}, pagina, html);
      const dos = sinLaComisionEnLaPagina({}, pagina, una.html);
      expect(dos.html, pagina).toBe(una.html);
      expect(dos.avisos, pagina).toEqual([]);
    }
  });

  it("nunca frena: si la frase no está, no toca la página y avisa", () => {
    for (const [pagina, html] of Object.entries({ "index.html": "<p>otra cosa</p>", "ruleta-de-nombres.html": "<p>otra cosa</p>", "precios.html": "<p>otra cosa</p>" })) {
      let r: { html: string; avisos: string[] } | undefined;
      expect(() => {
        r = sinLaComisionEnLaPagina({ VERCEL_ENV: "production" }, pagina, html);
      }).not.toThrow();
      expect(r?.html, pagina).toBe(html);
      expect(r?.avisos.length, pagina).toBeGreaterThan(0);
      expect(r?.avisos.join(" "), pagina).toContain(pagina);
    }
  });

  it("no escribe los valores de las variables", () => {
    const r = sinLaComisionEnLaPagina({ VITE_COMISION_MINIMO: "1.50", VITE_COMISION_PB: "777" }, "precios.html", "<p>otra cosa</p>");
    expect(r.avisos.join(" ")).not.toMatch(/1\.50|777/);
  });

  it("vite.config.ts lo hace con un plugin que no lanza ningún error, después de la compra y antes del gratis por mes", () => {
    const config = leer("vite.config.ts");
    expect(config).toMatch(/import \{ sinLaComisionEnLaPagina \} from "\.\/src\/comision-en-textos"/);
    expect(config).not.toMatch(/validarComisionFija|problemasDeLaComisionFija/);
    const plugin = /function sinLaComisionEnLasPaginas\(\): Plugin \{[\s\S]*?\r?\n\}\r?\n/.exec(config)?.[0] ?? "";
    expect(plugin).toContain("sinLaComisionEnLaPagina(entorno, basename(ctx.filename), html)");
    expect(plugin).toContain("console.warn");
    expect(plugin).not.toMatch(/throw\b/);
    const lista = /plugins: \[([^\]]*)\]/.exec(config)?.[1] ?? "";
    const orden = ["compraEnLasPaginas()", "sinLaComisionEnLasPaginas()", "gratisPorMesEnLasPaginas()"].map((p) => lista.indexOf(p));
    expect(orden.every((i) => i >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });
});

describe("la portada sin la comisión", () => {
  /** La portada como la ve el freno del costo del retiro en vite.config.ts: con la compra y sin el anuncio de la comisión. */
  const construida = (env: Record<string, string>): string => sinLaComisionEnLaPagina(env, "index.html", paginaConCobro(env, HOY["index.html"])).html;
  const faq = (html: string): string => /data-i="faq3a">([^<]*)</.exec(html)?.[1] ?? "";

  it("el HTML de origen trae la respuesta de producción, con la comisión y el costo del retiro, una sola vez", () => {
    expect(HOY["index.html"].split(PORTADA_CON_LA_COMISION).length - 1).toBe(1);
    expect(faq(HOY["index.html"])).toBe(PORTADA_CON_LA_COMISION);
  });

  it("sin comisión y con el costo del retiro, sale con la respuesta del retiro sin la comisión y el freno del retiro no se queja", () => {
    const html = construida(PRODUCCION_SIN_COMISION);
    expect(faq(html)).toBe(textoDeLaPortadaConRetiro(5_000_000n).es);
    expect(faq(html)).not.toMatch(/2\s?%|1,50|premios en dólares digitales/);
    expect(problemasDeLaPortadaConRetiro(PRODUCCION_SIN_COMISION, { "index.html": html })).toEqual([]);
    // Lo demás de la página queda igual.
    expect(html.split(faq(html)).join(PORTADA_CON_LA_COMISION)).toBe(HOY["index.html"]);
  });

  it("sin comisión y sin el costo del retiro, sale con la respuesta del modo Oficial sin el anuncio, como el diccionario", () => {
    const html = construida({ VERCEL_ENV: "production" });
    expect(faq(html)).toBe(TEXTOS_SIN_COMISION.es.faq3a);
    expect(faq(html)).not.toMatch(/Retirar|2\s?%|1,50/);
    expect(problemasDeLaPortadaConRetiro({ VERCEL_ENV: "production" }, { "index.html": html })).toEqual([]);
  });

  it("con la compra abierta y el costo del retiro, sale con la respuesta de la compra y el freno no se queja", () => {
    const env = { ...PRODUCCION_SIN_COMISION, ...CON_COMPRA };
    const html = construida(env);
    expect(html).not.toBe(HOY["index.html"]);
    expect(faq(html)).toBe(textoDeLaPortadaConRetiro(5_000_000n, null, true).es);
    expect(problemasDeLaPortadaConRetiro(env, { "index.html": html })).toEqual([]);
  });

  it("con las variables de producción, la portada sale idéntica al fuente y el freno no se queja", () => {
    const env = { ...CON_COMISION, VERCEL_ENV: "production" };
    expect(construida(env)).toBe(HOY["index.html"]);
    expect(problemasDeLaPortadaConRetiro(env, { "index.html": construida(env) })).toEqual([]);
  });

  it("el retiro a medio poner sigue frenando: la portada que no dice el costo no sale, con o sin comisión", () => {
    const vieja = HOY["index.html"].replace(PORTADA_CON_LA_COMISION, "Hoy es gratis para todos.");
    for (const env of [PRODUCCION_SIN_COMISION, { ...CON_COMISION, VERCEL_ENV: "production" }]) {
      const construidaVieja = sinLaComisionEnLaPagina(env, "index.html", paginaConCobro(env, vieja)).html;
      expect(problemasDeLaPortadaConRetiro(env, { "index.html": construidaVieja }), JSON.stringify(Object.keys(env))).toHaveLength(1);
    }
    // El costo que dice la portada es el del entorno: con otro monto, sin comisión, la portada se arma con ese monto.
    const otro = { ...PRODUCCION_SIN_COMISION, VITE_RETIRO_COSTO: "1.25" };
    expect(faq(construida(otro))).toBe(textoDeLaPortadaConRetiro(12_500_000n).es);
    expect(problemasDeLaPortadaConRetiro(otro, { "index.html": construida(otro) })).toEqual([]);
  });

  it("vite.config.ts le pasa al freno del costo del retiro la portada ya reescrita", () => {
    const config = leer("vite.config.ts");
    expect(config).toMatch(/sinLaComisionEnLaPagina\(env, "index\.html", conLaCompra\)/);
    expect(config).toMatch(/problemasDeLaPortadaConRetiro\(env, portada\)/);
  });
});
