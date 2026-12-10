import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "./campana/cuentas-de-prueba";
import { TEXTOS_SIN_COMISION, problemasDeLaComisionFija, textosSinComision } from "./comision-en-textos";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";

/**
 * La comisión de las campañas solo se anuncia con la comisión configurada. Sin red: se lee el diccionario armado con el
 * entorno que se le pasa y el HTML tal como está escrito.
 */

/** Una cuenta de verdad de testnet (pública): la que recibe el costo del retiro en estas pruebas. */
const CUENTA = "GDALL7OBL7A44KEXQJPQPKUFMS4A56UXWLTHNB3VIARSEJ65ILAZCFIT";
/** El costo del retiro y la comisión como están en producción: retirar 0,50 y el 2 % con mínimo de 1,50. */
const CON_COMISION = {
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: CUENTA,
  VITE_COMISION_PB: "200",
  VITE_COMISION_MINIMO: "1.50",
  VITE_COMISION_CUENTA: cuentaDePrueba(2),
};

const HOY = {
  "ruleta-de-nombres.html": readFileSync(new URL("../ruleta-de-nombres.html", import.meta.url), "utf8"),
  "precios.html": readFileSync(new URL("../precios.html", import.meta.url), "utf8"),
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("los textos sin la comisión", () => {
  it("son la frase de siempre sin el anuncio del cobro", () => {
    expect(TEXTOS_SIN_COMISION.es.rulF3B).toBe(
      "Organizá tus primeros 3 sorteos oficiales gratis. Para más, usá un cupón. Participar y comprobar es gratis, siempre.",
    );
    expect(TEXTOS_SIN_COMISION.en.rulF3B).toBe(
      "Run your first 3 Live draws for free. For more, use a coupon. Taking part and checking are always free.",
    );
    expect(TEXTOS_SIN_COMISION.es.descPrecios).toBe(
      "Participar y comprobar es gratis, siempre. Quien organiza tiene sus primeros 3 sorteos oficiales gratis.",
    );
    expect(TEXTOS_SIN_COMISION.en.descPrecios).toBe(
      "Taking part and checking a draw are always free. Organizers run their first 3 Live draws for free.",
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
});

describe("cuándo van encima del diccionario", () => {
  it("sin comisión, devuelve las frases sin el cobro", () => {
    expect(textosSinComision({})).toEqual(TEXTOS_SIN_COMISION);
  });

  it("con la comisión configurada no cambia nada", () => {
    expect(textosSinComision(CON_COMISION)).toBeNull();
  });

  async function diccionario(env: Record<string, string>): Promise<Record<"es" | "en", { rulF3B: string; descPrecios: string }>> {
    vi.resetModules();
    vi.unstubAllEnvs();
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const { T } = await import("./i18n");
    return {
      es: { rulF3B: String(T.es.rulF3B), descPrecios: String(T.es.descPrecios) },
      en: { rulF3B: String(T.en.rulF3B), descPrecios: String(T.en.descPrecios) },
    };
  }

  it("sin comisión, la ruleta y la descripción de Precios no anuncian el cobro", async () => {
    const t = await diccionario({});
    expect(t.es.rulF3B).toBe(TEXTOS_SIN_COMISION.es.rulF3B);
    expect(t.en.rulF3B).toBe(TEXTOS_SIN_COMISION.en.rulF3B);
    expect(t.es.descPrecios).toBe(TEXTOS_SIN_COMISION.es.descPrecios);
    expect(t.en.descPrecios).toBe(TEXTOS_SIN_COMISION.en.descPrecios);
    for (const l of ["es", "en"] as const) {
      expect(t[l].rulF3B).not.toMatch(/comisi[oó]n|\bfee\b/);
      expect(t[l].descPrecios).not.toMatch(/comisi[oó]n|\bfee\b/);
    }
  });

  it("con la comisión, la ruleta y la descripción sí la anuncian", async () => {
    const t = await diccionario(CON_COMISION);
    expect(t.es.rulF3B).toContain("pagás una comisión, como dice la página Precios.");
    expect(t.en.rulF3B).toContain("you pay a fee, as the Pricing page says.");
    expect(t.es.descPrecios).toContain("paga una comisión por premios en dólares digitales.");
    expect(t.en.descPrecios).toContain("pay a fee on campaigns with prizes in digital dollars.");
  });
});

describe("el freno de la publicación de producción", () => {
  it("sin comisión y con el HTML de hoy, en producción, no sale", () => {
    const p = problemasDeLaComisionFija({ VERCEL_ENV: "production" }, HOY);
    expect(p).toHaveLength(2);
    expect(p.join("\n")).toContain("ruleta-de-nombres.html");
    expect(p.join("\n")).toContain("precios.html");
  });

  it("con la comisión configurada nunca frena", () => {
    expect(problemasDeLaComisionFija({ ...CON_COMISION, VERCEL_ENV: "production" }, HOY)).toEqual([]);
  });

  it("fuera de producción nunca frena: las vistas previas sirven para probar", () => {
    for (const VERCEL_ENV of ["preview", "development", "", undefined]) {
      expect(problemasDeLaComisionFija({ VERCEL_ENV }, HOY), String(VERCEL_ENV)).toEqual([]);
    }
  });

  it("sin la frase en el HTML, en producción sin comisión, sale", () => {
    const limpio = {
      "ruleta-de-nombres.html": (HOY["ruleta-de-nombres.html"] as string)
        .split(" Si organizás una campaña con premios en dólares digitales, pagás una comisión, como dice la página Precios.")
        .join(""),
      "precios.html": (HOY["precios.html"] as string)
        .split(", y paga una comisión por premios en dólares digitales")
        .join("")
        .split(" and pay a fee on campaigns with prizes in digital dollars")
        .join(""),
    };
    expect(problemasDeLaComisionFija({ VERCEL_ENV: "production" }, limpio)).toEqual([]);
  });

  it("no escribe los valores de las variables", () => {
    const p = problemasDeLaComisionFija({ VERCEL_ENV: "production", VITE_COMISION_MINIMO: "1.50" }, HOY);
    expect(p.join(" ")).not.toContain("1.50");
  });

  it("vite.config.ts frena el build con esta regla y le pasa el entorno de la publicación", () => {
    const config = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
    expect(config).toMatch(/import \{ problemasDeLaComisionFija \} from "\.\/src\/comision-en-textos"/);
    expect(config).toMatch(/problemasDeLaComisionFija\(env, paginas\)/);
    expect(config).toMatch(/plugins: \[[^\]]*validarComisionFija\(\)/);
  });
});
