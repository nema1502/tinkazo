// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { sinLaComisionEnLaPagina } from "./comision-en-textos";
import { comisionTexto } from "./comision-texto";
import { costoDelEnvioTexto, pintarElCostoDelEnvio } from "./costo-del-envio";
import { costoDelRetiroTexto, pintarElCostoDelRetiro } from "./costo-del-retiro";
import { faqConElRetiro, problemasDeLaPortadaConRetiro } from "./costo-del-retiro-portada";
import { T, setLang } from "./i18n";
import { textosPt } from "./idiomas/pt";
import { paginaConNumeros, textosConSusNumeros } from "./numeros-en-las-paginas-build";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

/** Lo que se lee cuando mandar un premio y retirar tienen cada uno su costo. Los números son un ejemplo. */
const HOY = {
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: cuentaDePrueba(1),
  VITE_EVENTO_EMPRESA_PRECIO: "6.99",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
};
const DOS = { ...HOY, VITE_RETIRO_COSTO: "0.30", VITE_PREMIO_COSTO: "1.20", VITE_RETIRO_COSTO_ANTES: "0.50" };
const pagina = (nombre: string): string => readFileSync(nombre, "utf8");
/** Lo que dice una clave en una página ya armada. */
function dice(html: string, clave: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.querySelector(`[data-i="${clave}"]`)?.textContent ?? "").replace(/\s+/g, " ");
}

afterEach(() => {
  setLang("es");
  document.body.innerHTML = "";
});

describe("precios y términos", () => {
  it.each([
    ["precios.html", "prEnvio", "prRetiro"],
    ["terminos.html", "tmEnvioB", "tmRetiroB"],
  ])("en %s, el texto del envío dice el costo de mandar un premio y el del retiro, el suyo", (nombre, envio, retiro) => {
    const { html, claves } = paginaConNumeros(DOS, pagina(nombre), T.es);
    expect(dice(html, envio)).toContain("cuesta 1,20 dólares digitales por premio");
    expect(dice(html, retiro)).toContain("cuesta 0,30 dólares digitales por retiro");
    const en = textosConSusNumeros(DOS, "en", T.en, claves);
    expect(en[envio]).toContain("costs 1.20 digital dollars per prize");
    expect(en[retiro]).toContain("costs 0.30 digital dollars per withdrawal");
  });

  it.each([
    ["precios.html", "prEnvio", "prRetiro"],
    ["terminos.html", "tmEnvioB", "tmRetiroB"],
  ])("con la cara nueva, %s también, ya en el HTML que se sirve", (nombre, envio, retiro) => {
    const html = paginaNueva(nombre, pagina(nombre), DOS, { ...T.es, ...TEXTOS_SITIO.es }) ?? "";
    expect(dice(html, envio)).toContain("cuesta 1,20 dólares digitales por premio");
    expect(dice(html, retiro)).toContain("cuesta 0,30 dólares digitales por retiro");
    const deHoy = paginaNueva(nombre, pagina(nombre), HOY, { ...T.es, ...TEXTOS_SITIO.es }) ?? "";
    for (const clave of [envio, retiro]) expect(dice(deHoy, clave)).toContain("cuesta 0,50 dólares digitales");
  });

  it("al cambiar de idioma el navegador escribe cada uno con el suyo, y sin un costo propio no toca nada", () => {
    const cuerpo = `<section data-retiro><p data-i="prRetiro"></p><p data-i="prEnvio"></p></section>`;
    for (const [env, envio] of [[DOS, "costs 1.20"], [HOY, "costs 0.50"]] as const) {
      document.body.innerHTML = cuerpo;
      setLang("en");
      pintarElCostoDelRetiro(document, costoDelRetiroTexto("en", env));
      pintarElCostoDelEnvio(document, env);
      expect(document.querySelector('[data-i="prEnvio"]')?.textContent).toContain(envio);
      expect(document.querySelector('[data-i="prRetiro"]')?.textContent).toContain(env === DOS ? "costs 0.30" : "costs 0.50");
    }
  });

  it("lo que pone una empresa cuenta cada envío con su costo", () => {
    expect(comisionTexto("es", DOS)).toMatchObject({ c: "1,20", e: "70,59" });
    expect(comisionTexto("es", HOY)).toMatchObject({ c: "0,50", e: "68,49" });
    expect(costoDelEnvioTexto("es", HOY)).toBe("0,50");
    expect(costoDelEnvioTexto("es", {})).toBeNull();
  });
});

describe("la portada", () => {
  const portada = pagina("index.html");

  it("dice los dos costos con su moneda, en los tres idiomas", () => {
    const faq = faqConElRetiro(DOS);
    expect(faq?.es).toContain("Mandar cada premio en dólares cuesta US$ 1,20 más.");
    expect(faq?.es).toMatch(/Retirar cuesta US\$ 0,30\.$/);
    expect(faq?.en).toContain("Sending each prize in dollars costs US$ 1.20 more.");
    expect(faq?.en).toMatch(/Withdrawing costs US\$ 0\.30\.$/);
    const pt = String(textosPt({ faq3a: faq?.es ?? "" }).faq3a);
    expect(pt).toContain("Enviar cada prêmio em dólares custa US$ 1,20 a mais.");
    expect(pt).toMatch(/Sacar custa US\$ 0,30\.$/);
    // Una frase que no se conoce no se traduce a medias: la respuesta entera queda en español.
    expect(textosPt({ faq3a: `${faq?.es ?? ""} Otra cosa cuesta US$ 9,99.` }).faq3a).toBeUndefined();
  });

  it("el HTML se escribe con ellos al armar, y la publicación sale sin tocar la página", () => {
    const { html } = sinLaComisionEnLaPagina(DOS, "index.html", portada);
    expect(dice(html, "faq3a")).toBe(faqConElRetiro(DOS)?.es);
    expect(problemasDeLaPortadaConRetiro({ ...DOS, VERCEL_ENV: "production" }, { "index.html": html })).toEqual([]);
    const sinComision = { ...DOS, VITE_EVENTO_EMPRESA_PRECIO: "" };
    const otra = sinLaComisionEnLaPagina(sinComision, "index.html", portada).html;
    expect(dice(otra, "faq3a")).toBe(faqConElRetiro(sinComision)?.es);
  });

  it("con las dos nuevas sin definir, vacías o con un espacio, las tres páginas salen iguales, letra por letra", () => {
    for (const v of ["", " "]) {
      const env = { ...HOY, VITE_PREMIO_COSTO: v, VITE_RETIRO_COSTO_ANTES: v };
      expect(sinLaComisionEnLaPagina(env, "index.html", portada).html).toBe(sinLaComisionEnLaPagina(HOY, "index.html", portada).html);
      expect(faqConElRetiro(env)).toEqual(faqConElRetiro(HOY));
      for (const nombre of ["precios.html", "terminos.html"]) {
        expect(paginaConNumeros(env, pagina(nombre), T.es).html).toBe(paginaConNumeros(HOY, pagina(nombre), T.es).html);
      }
    }
  });
});
