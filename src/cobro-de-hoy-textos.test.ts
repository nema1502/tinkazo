import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { textoDeLaPortadaConRetiro } from "./costo-del-retiro-portada";
import { TEXTOS_SIN_COMISION } from "./comision-en-textos";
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
  es: "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis, y una empresa paga un precio fijo por sorteo.",
  en: "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free, and a company pays one fixed price per draw.",
};

/** El costo del retiro y lo que paga una empresa, como están en producción (docs/operacion.md). */
const PRODUCCION = {
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: "GDALL7OBL7A44KEXQJPQPKUFMS4A56UXWLTHNB3VIARSEJ65ILAZCFIT",
  VITE_EVENTO_EMPRESA_PRECIO: "6.99",
  VITE_EVENTO_EMPRESA_PERSONAS: "250",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("lo que se cobra hoy, en precios y en la respuesta de cuánto cuesta", () => {
  it("precios.html no dice que Tinkazo es gratis para todos ni que no cobra nada", () => {
    for (const frase of YA_NO_ES_CIERTO) expect(precios, frase.source).not.toMatch(frase);
  });

  it("faq3a no lo dice en ningún idioma, ni en el diccionario del modo Oficial ni en el del build sin costo del retiro", () => {
    for (const l of IDIOMAS) {
      for (const texto of [String(T[l].faq3a), TEXTOS_MODO_OFICIAL[l].faq3a as string]) {
        for (const frase of YA_NO_ES_CIERTO) expect(texto, `${l} ${frase.source}`).not.toMatch(frase);
      }
    }
  });

  it("la faq3a que ve producción, con el costo del retiro y la comisión configurados, tampoco lo dice", async () => {
    vi.resetModules();
    vi.unstubAllEnvs();
    for (const k of ["VITE_ALTA", "VITE_ALTA_PAGO", "VITE_VENTA_ABIERTA", "VITE_PATROCINIO_URL_MAINNET"]) vi.stubEnv(k, "");
    for (const [k, v] of Object.entries(PRODUCCION)) vi.stubEnv(k, v);
    const { T: deProduccion } = await import("./i18n");
    // Es la respuesta que arma la configuración, con lo que paga una empresa por su sorteo.
    expect({ es: deProduccion.es.faq3a, en: deProduccion.en.faq3a }).toEqual(textoDeLaPortadaConRetiro(5_000_000n, 69_900_000n));
    for (const l of IDIOMAS) {
      const texto = String(deProduccion[l].faq3a);
      for (const frase of YA_NO_ES_CIERTO) expect(texto, `${l} ${frase.source}`).not.toMatch(frase);
    }
    expect(String(deProduccion.es.faq3a)).toContain("Si tu gente se anota sola, con un QR y tu marca, pagás US$ 6,99");
    expect(String(deProduccion.en.faq3a)).toContain("If people sign up on their own, with a QR code and your brand, you pay US$ 6.99");
  });

  it("la descripción de precios dice que participar y comprobar es gratis, el regalo de quien organiza y que una empresa paga un precio fijo", () => {
    const meta = (atributo: string): string => new RegExp(`<meta ${atributo} content="([^"]*)"`).exec(precios)?.[1] ?? "";
    expect(meta('name="description"')).toBe(DESCRIPCION.es);
    expect(precios).toContain(`"description":"${DESCRIPCION.es}"`);
    expect(meta('property="og:description"')).toBe(DESCRIPCION.es);
    expect(meta('name="twitter:description"')).toBe(DESCRIPCION.es);
    // El diccionario sin la comisión configurada (como en las pruebas) no anuncia el cobro: la frase entra solo con la
    // comisión (comision-en-textos.ts), y el HTML de arriba es el de producción, que la trae.
    expect(T.es.descPrecios).toBe(TEXTOS_SIN_COMISION.es.descPrecios);
    expect(T.en.descPrecios).toBe(TEXTOS_SIN_COMISION.en.descPrecios);
    for (const frase of YA_NO_ES_CIERTO) expect(String(T.en.descPrecios), frase.source).not.toMatch(frase);
  });

  it("faq3a del diccionario dice el regalo, que una campaña con premios en dólares digitales paga y que participar y comprobar es gratis, sin montos", () => {
    // El diccionario del modo Oficial dice lo de la comisión. El del build sin la comisión configurada (como en las
    // pruebas) no la anuncia: la frase entra solo con la comisión (comision-en-textos.ts).
    for (const faq of [T.es.faq3a, TEXTOS_MODO_OFICIAL.es.faq3a]) {
      expect(faq).toContain("Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón.");
      expect(faq).toContain("Participar y comprobar es gratis, siempre.");
    }
    for (const faq of [T.en.faq3a, TEXTOS_MODO_OFICIAL.en.faq3a]) {
      expect(faq).toContain("Run your first 3 Live draws for free. For more, use a coupon.");
      expect(faq).toContain("Taking part and checking are always free.");
    }
    expect(TEXTOS_MODO_OFICIAL.es.faq3a).toContain("Los precios están en la página Precios.");
    expect(TEXTOS_MODO_OFICIAL.en.faq3a).toContain("The prices are on the Pricing page.");
    // Con el verbo de quien organiza: el precio lo paga quien arma la campaña, nunca quien participa.
    expect(String(TEXTOS_MODO_OFICIAL.es.faq3a)).toMatch(/Si tu gente se anota sola, con un QR y tu marca, pagás un precio fijo\./);
    expect(String(TEXTOS_MODO_OFICIAL.en.faq3a)).toMatch(/If people sign up on their own, with a QR code and your brand, you pay one fixed price\./);
    expect(T.es.faq3a).toBe(TEXTOS_SIN_COMISION.es.faq3a);
    expect(T.en.faq3a).toBe(TEXTOS_SIN_COMISION.en.faq3a);
    // Los montos salen de la configuración (costo-del-retiro-portada.ts): escritos a mano, un build sin comisión
    // anunciaría un cobro que no hace.
    for (const l of IDIOMAS) {
      for (const texto of [String(T[l].faq3a), TEXTOS_MODO_OFICIAL[l].faq3a as string]) {
        expect(texto, l).not.toMatch(/\d\s?%|\d+[,.]\d+|centavos|cents/);
      }
    }
  });
});
