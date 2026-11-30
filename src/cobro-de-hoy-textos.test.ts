import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";

/**
 * Desde el 26 de noviembre de 2026 Tinkazo cobra la comisión de las campañas con premios en dólares digitales (issue
 * 339). Precios y la respuesta de cuánto cuesta (`faq3a`) no pueden volver a decir que Tinkazo es gratis para todos o
 * que no cobra nada. Lo que sí sigue siendo cierto, y se dice: participar y comprobar es gratis, siempre.
 */

const precios = readFileSync(new URL("../precios.html", import.meta.url), "utf8");
const IDIOMAS = ["es", "en"] as const;

/** Lo que dejó de ser cierto, en los dos idiomas. */
const YA_NO_ES_CIERTO = [
  /Hoy Tinkazo es gratis/i,
  /Hoy es gratis para todos/i,
  /no cobra nada/i,
  /Tinkazo is free today/i,
  /free for everyone today/i,
  /charges nothing/i,
];

const DESCRIPCION = {
  es: "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis. Acá ves cuánto cuesta organizar más.",
  en: "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free. Here you can see what it costs to run more.",
};

describe("lo que se cobra hoy, en precios y en la respuesta de cuánto cuesta", () => {
  it("precios.html no dice que Tinkazo es gratis para todos ni que no cobra nada", () => {
    for (const frase of YA_NO_ES_CIERTO) expect(precios, frase.source).not.toMatch(frase);
  });

  it("faq3a no lo dice en ningún idioma, ni en el diccionario del modo Oficial ni en el que se usa", () => {
    for (const l of IDIOMAS) {
      for (const texto of [String(T[l].faq3a), TEXTOS_MODO_OFICIAL[l].faq3a as string]) {
        for (const frase of YA_NO_ES_CIERTO) expect(texto, `${l} ${frase.source}`).not.toMatch(frase);
      }
    }
  });

  it("la descripción de precios dice que participar y comprobar es gratis y que quien organiza paga después de sus 3 sorteos oficiales", () => {
    const meta = (atributo: string): string => new RegExp(`<meta ${atributo} content="([^"]*)"`).exec(precios)?.[1] ?? "";
    expect(meta('name="description"')).toBe(DESCRIPCION.es);
    expect(precios).toContain(`"description":"${DESCRIPCION.es}"`);
    expect(meta('property="og:description"')).toBe(DESCRIPCION.en);
    expect(meta('name="twitter:description"')).toBe(DESCRIPCION.en);
    expect(T.es.descPrecios).toBe(DESCRIPCION.es);
    expect(String(T.en.descPrecios)).toMatch(/^Taking part and checking a draw are always free\. Organizers run their first 3 Live draws for free/);
    for (const frase of YA_NO_ES_CIERTO) expect(String(T.en.descPrecios), frase.source).not.toMatch(frase);
  });

  it("faq3a dice el regalo, lo que paga una campaña con premios en dólares digitales y que participar y comprobar es gratis", () => {
    expect(T.es.faq3a).toContain("Organizá tus primeros 3 sorteos oficiales gratis.");
    expect(T.es.faq3a).toContain("Participar y comprobar es gratis, siempre.");
    expect(T.es.faq3a).toContain("el 2 % de los premios, con un mínimo de 1,50 dólares digitales, y 0,50 por cada envío.");
    expect(T.en.faq3a).toContain("Run your first 3 Live draws for free.");
    expect(T.en.faq3a).toContain("Taking part and checking are always free.");
    expect(T.en.faq3a).toContain("2% of the prizes, with a minimum of 1.50 digital dollars, and 0.50 for each transfer.");
    // Con el verbo de quien organiza: el precio lo paga quien arma la campaña, nunca quien participa.
    expect(String(T.es.faq3a)).toMatch(/Si organizás una campaña [^.]*, pagás a Tinkazo/);
    expect(String(T.en.faq3a)).toMatch(/If you run a campaign [^.]*, you pay Tinkazo/);
  });
});
