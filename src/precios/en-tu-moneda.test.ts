import { describe, expect, it } from "vitest";
import { CAMBIOS, DIAS_DE_AVISO, DIAS_QUE_VALE, type Cambio, type Moneda } from "./cambios";
import { alCambio, elegirMoneda, escribir, leerDolares, MONEDAS, porVencer, precioEnTuMoneda, redondear, vale, ZONAS } from "./en-tu-moneda";
import { TEXTOS_DE_MONEDAS } from "./textos";

const DIA = 86_400_000;
const MIRADO = Date.parse("2026-12-24T00:00:00Z");
/** Un cambio de prueba por moneda, con números redondos: si mañana cambia el archivo, estas pruebas siguen diciendo lo mismo. */
const con = (porDolar: number): Cambio => ({ porDolar, fecha: "2026-12-24", rango: [porDolar * 0.9, porDolar * 1.1] });
const DE_PRUEBA: Record<Moneda, Cambio> = { BOB: con(12), ARS: con(1750), BRL: con(5.7), MXN: con(20), COP: con(3480), PEN: con(3.5), CLP: con(1020), UYU: con(42.6), PYG: con(6250) };
const usd = (x: string): bigint => leerDolares(x) ?? -1n;
/** Con espacios comunes: que el del monto no se parta lo mira su prueba. */
const lee = (moneda: Moneda | "USD", precio: string, idioma: "es" | "en" = "es", ahora = MIRADO, cambios = DE_PRUEBA) => {
  const r = precioEnTuMoneda({ usd: usd(precio), moneda, idioma, ahora, cambios });
  return { ...r, ...(r.alLado ? { alLado: r.alLado.replaceAll("\u00a0", " ") } : {}) };
};

describe("las dos clases de precio no se mezclan", () => {
  it("si se paga con dólares digitales, va al lado, con unos adelante", () => {
    expect(lee("ARS", "6.99")).toEqual({ alLado: "unos ARS 12.500" });
    expect(lee("ARS", "6.99", "en")).toEqual({ alLado: "about ARS 12,500" });
  });
  it("si se cobra en esa moneda, va ese número solo, sin redondear, sin unos y aunque el archivo haya vencido", () => {
    for (const m of MONEDAS) {
      for (const idioma of ["es", "en"] as const) {
        const r = precioEnTuMoneda({ usd: usd("0.49"), moneda: m, idioma, ahora: MIRADO + 400 * DIA, cobro: { moneda: m, centavos: 612n }, cambios: DE_PRUEBA });
        expect(Object.keys(r)).toEqual(["solo"]);
        expect(r.solo).not.toMatch(/unos|about/);
        expect(r.solo).toContain(idioma === "es" ? "6,12" : "6.12");
      }
    }
    expect(precioEnTuMoneda({ usd: usd("0.49"), moneda: "BOB", idioma: "es", ahora: MIRADO, cobro: { moneda: "BOB", centavos: 600n } }).solo).toBe("Bs\u00a06");
  });
  it("quien está de viaje ve lo que se le cobra, no lo de su país", () => {
    expect(precioEnTuMoneda({ usd: usd("0.49"), moneda: "ARS", idioma: "es", ahora: MIRADO, cobro: { moneda: "BOB", centavos: 600n } })).toEqual({ solo: "Bs\u00a06" });
  });
  it("sin un cobro en esa moneda nunca sale un número exacto", () => {
    for (const m of MONEDAS) for (const p of ["0.39", "0.49", "4.99", "19.99", "1000"]) expect(Object.keys(lee(m, p)), `${m} ${p}`).toEqual(["alLado"]);
  });
  it("en dólares, sin monto o en cero, queda el dólar y nada más", () => {
    expect(lee("USD", "6.99")).toEqual({});
    expect(lee("BOB", "0")).toEqual({});
    expect(leerDolares("6,99")).toBeNull();
    expect(leerDolares("")).toBeNull();
  });
});

describe("el redondeo", () => {
  it.each<[Moneda, string, string]>([
    ["BOB", "0.49", "unos Bs 6"], ["BOB", "4.99", "unos Bs 60"], ["BOB", "19.99", "unos Bs 240"],
    ["ARS", "0.49", "unos ARS 860"], ["BRL", "0.49", "unos R$ 3"], ["MXN", "0.49", "unos MXN 10"], ["COP", "4.99", "unos COP 17.500"],
    ["PEN", "0.39", "unos S/ 1,50"], ["CLP", "6.99", "unos CLP 7.200"], ["UYU", "4.99", "unos UYU 220"], ["PYG", "4.99", "unos Gs 32.000"],
  ])("%s, US$ %s: %s", (m, p, dice) => expect(lee(m, p).alLado).toBe(dice));

  it("nunca da menos que el precio al cambio del archivo, ni mucho más, y es un número que se dice fácil", () => {
    for (const m of MONEDAS) {
      for (let centavos = 1; centavos <= 60_000; centavos += centavos < 300 ? 1 : 97) {
        const justo = alCambio(BigInt(centavos) * 100_000n, DE_PRUEBA[m]), dicho = redondear(justo);
        const donde = `${m} US$ ${centavos / 100}`;
        // Se compara en enteros con el precio exacto: dólares por cambio, sin pasar por un decimal del navegador.
        expect(dicho * 10_000n >= BigInt(centavos) * BigInt(Math.round(DE_PRUEBA[m].porDolar * 100)) * 100n, donde).toBe(true);
        expect(dicho - justo < 50n || (dicho - justo) * 10n <= justo, donde).toBe(true);
        if (dicho > 1_000n) expect(String(dicho / 100n).replace(/0+$/, "").length, donde).toBeLessThanOrEqual(3);
        expect(redondear(dicho), donde).toBe(dicho);
      }
    }
  });
});

describe("cómo se escribe cada moneda", () => {
  it.each<[Moneda, string, string]>([
    ["BOB", "Bs 1.234.500,50", "Bs 1,234,500.50"], ["ARS", "ARS 1.234.500,50", "ARS 1,234,500.50"], ["BRL", "R$ 1.234.500,50", "R$ 1,234,500.50"],
    ["MXN", "MXN 1.234.500,50", "MXN 1,234,500.50"], ["COP", "COP 1.234.500,50", "COP 1,234,500.50"], ["PEN", "S/ 1.234.500,50", "S/ 1,234,500.50"],
    ["CLP", "CLP 1.234.500,50", "CLP 1,234,500.50"], ["UYU", "UYU 1.234.500,50", "UYU 1,234,500.50"], ["PYG", "Gs 1.234.500,50", "Gs 1,234,500.50"],
  ])("%s", (m, es, en) => {
    expect(escribir(123_450_050n, m, "es").replaceAll("\u00a0", " ")).toBe(es);
    expect(escribir(123_450_050n, m, "en").replaceAll("\u00a0", " ")).toBe(en);
    // El monto no se parte en dos renglones.
    expect(escribir(600n, m, "es")).toMatch(/^[^ ]+\u00a06$/);
  });
  it("los nombres están en los dos idiomas, y el inglés va en ASCII", () => {
    expect(Object.keys(TEXTOS_DE_MONEDAS.en).sort()).toEqual(Object.keys(TEXTOS_DE_MONEDAS.es).sort());
    for (const m of [...MONEDAS, "USD"] as const) for (const t of [TEXTOS_DE_MONEDAS.es, TEXTOS_DE_MONEDAS.en]) expect(t[m].length).toBeGreaterThan(3);
    for (const v of Object.values(TEXTOS_DE_MONEDAS.en)) expect(v).toMatch(/^[\x20-\x7e]+$/);
    for (const v of [...Object.values(TEXTOS_DE_MONEDAS.es), ...Object.values(TEXTOS_DE_MONEDAS.en)]) expect(v).not.toMatch(/[«»;·—–]|USDC|XLM|billetera|wallet/i);
  });
});

describe("el archivo de los cambios", () => {
  it("cada moneda dice su número, su fecha y su rango, y los tres tienen sentido", () => {
    expect(MONEDAS).toHaveLength(9);
    for (const m of MONEDAS) {
      const c = CAMBIOS[m];
      expect(c.fecha, m).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(new Date(`${c.fecha}T00:00:00Z`).toISOString().slice(0, 10), m).toBe(c.fecha);
      expect(c.rango[0] < c.rango[1] && c.rango[1] < c.rango[0] * 1.5, m).toBe(true);
      expect(vale(c, Date.parse(`${c.fecha}T00:00:00Z`)), m).toBe(true);
      expect(Math.round(c.porDolar * 100), m).toBeCloseTo(c.porDolar * 100, 6);
    }
  });
  it("en Bolivia un dólar son 12", () => expect(CAMBIOS.BOB.porDolar).toBe(12));

  it("vale 45 días, y después queda solo el dólar", () => {
    for (const m of MONEDAS) {
      expect(lee(m, "4.99", "es", MIRADO + DIAS_QUE_VALE * DIA).alLado, m).toBeDefined();
      expect(lee(m, "4.99", "es", MIRADO + DIAS_QUE_VALE * DIA + 1), m).toEqual({});
    }
    expect(DIAS_QUE_VALE).toBe(45);
  });
  it("cada una vence por su lado, y un número fuera de su rango no se muestra", () => {
    const cambios = { ...DE_PRUEBA, ARS: { ...DE_PRUEBA.ARS, fecha: "2026-10-01" }, CLP: { ...DE_PRUEBA.CLP, porDolar: 10_200 } };
    expect(lee("ARS", "4.99", "es", MIRADO, cambios)).toEqual({});
    expect(lee("CLP", "4.99", "es", MIRADO, cambios)).toEqual({});
    expect(lee("BOB", "4.99", "es", MIRADO, cambios).alLado).toBe("unos Bs 60");
  });
  it("se avisa desde 10 días antes", () => {
    expect(DIAS_DE_AVISO).toBe(10);
    expect(porVencer(MIRADO + 35 * DIA - 1, DE_PRUEBA)).toEqual([]);
    expect(porVencer(MIRADO + 35 * DIA, DE_PRUEBA)).toEqual(Object.keys(DE_PRUEBA));
  });
  it("hoy: si alguna está por vencer, lo dice en la corrida y no la frena", () => {
    const viejas = porVencer(Date.now());
    if (viejas.length) console.warn(`::warning file=src/precios/cambios.ts,title=Cambios del dólar por vencer::Hay que poner al día ${viejas.join(", ")} en src/precios/cambios.ts. A los ${DIAS_QUE_VALE} días de su fecha dejan de mostrarse.`);
    for (const m of viejas) expect(MONEDAS).toContain(m);
  });
});

describe("qué moneda, sin preguntar", () => {
  it("cada zona horaria que se nombra lleva a la suya, y ninguna está en dos países", () => {
    const todas = MONEDAS.flatMap((m) => ZONAS[m].map((z) => [z, m] as const));
    expect(new Set(todas.map(([z]) => z)).size).toBe(todas.length);
    for (const [zona, m] of todas) {
      expect(elegirMoneda({ usada: null, zona }), zona).toBe(m);
      // Es una zona de verdad: si estuviera mal escrita, el navegador no la conoce.
      expect(() => new Intl.DateTimeFormat("es", { timeZone: zona }), zona).not.toThrow();
    }
  });
  it.each([["America/La_Paz", "BOB"], ["America/Argentina/Buenos_Aires", "ARS"], ["America/Sao_Paulo", "BRL"], ["America/Mexico_City", "MXN"], ["America/Bogota", "COP"], ["America/Lima", "PEN"], ["America/Santiago", "CLP"], ["America/Montevideo", "UYU"], ["America/Asuncion", "PYG"]])("%s: %s", (zona, m) => expect(elegirMoneda({ usada: null, zona })).toBe(m));
  it("en cualquier otro lugar, o sin saber dónde, dólares", () => {
    for (const zona of ["Europe/Madrid", "America/New_York", "America/Caracas", "America/Guayaquil", "UTC", "", null, "constructor"]) expect(elegirMoneda({ usada: null, zona }), String(zona)).toBe("USD");
  });
  it("alguien de viaje sigue viendo la que ya usó, también si eligió dólares", () => {
    expect(elegirMoneda({ usada: "BOB", zona: "America/Mexico_City" })).toBe("BOB");
    expect(elegirMoneda({ usada: "USD", zona: "America/La_Paz" })).toBe("USD");
    expect(elegirMoneda({ usada: null, zona: "America/Mexico_City" })).toBe("MXN");
  });
  it("algo guardado que no es una moneda no cuenta", () => {
    for (const usada of ["", "EUR", "bob", "toString", 7, {}, undefined]) expect(elegirMoneda({ usada, zona: "America/Lima" })).toBe("PEN");
  });
});
