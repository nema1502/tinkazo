import { describe, expect, it } from "vitest";
import { enDolares, enPartes, enPedazos, enTiempo, type Idioma, TEXTOS, type Textos } from "./textos";

/** Cada texto de una lengua con el camino de su clave, y las funciones llamadas con ejemplos. */
function todos(t: Textos): [string, string][] {
  const salida: [string, string][] = [];
  const mirar = (camino: string, v: unknown): void => {
    if (typeof v === "string") salida.push([camino, v]);
    else if (typeof v === "function") salida.push([camino, String((v as (...a: unknown[]) => string)(camino === "paso" ? 2 : "20 dólares", "casa"))]);
    else for (const [k, x] of Object.entries(v as object)) mirar(camino ? `${camino}.${k}` : k, x);
  };
  mirar("", t);
  return salida;
}
const ES = todos(TEXTOS.es), EN = todos(TEXTOS.en);

describe("los textos", () => {
  it("las dos lenguas dicen lo mismo: las mismas claves, y ninguna vacía", () => {
    expect(EN.map(([k]) => k)).toEqual(ES.map(([k]) => k));
    for (const [k, v] of [...ES, ...EN]) expect(v.trim(), k).not.toBe("");
  });

  it("sin signos de máquina: ni punto y coma, ni comillas angulares, ni rayas largas, ni flechas, ni punto medio", () => {
    for (const [k, v] of [...ES, ...EN]) expect(v, k).not.toMatch(/[;\u00ab\u00bb\u2013\u2014\u2190-\u21ff\u00b7\u2022]/);
  });

  it("el inglés va con letras de siempre, salvo el nombre de la otra lengua", () => {
    for (const [k, v] of EN) if (k !== "otraLengua") expect(v.replace(/20 dólares|\u00a0/g, ""), k).toMatch(/^[\x20-\x7e]*$/);
  });

  it("sin palabras de la técnica", () => {
    const es = /\b(billetera|red|redes|contrato|firm\w*|passkey|llave|token|hash|transacci\w*|cadena|nodo|servidor\w*|xlm|blockchain|wallet|comisi\w*)\b/i;
    const en = /\b(wallet|network|contract|sign|signed|signature|passkey|key pair|token|hash|transaction|chain|node|server|xlm|blockchain|fee|fees|gas)\b/i;
    for (const [k, v] of ES) expect(v, k).not.toMatch(es);
    for (const [k, v] of EN) expect(v, k).not.toMatch(en);
  });

  it("nada que huela a apuesta", () => {
    for (const [k, v] of [...ES, ...EN]) expect(v, k).not.toMatch(/\b(rifa|loter\w*|apuesta\w*|boleto|raffle|lottery|ticket|bet|jackpot)\b/i);
  });

  it("los botones no piden la huella: hay aparatos que miran la cara o piden un PIN", () => {
    for (const t of [TEXTOS.es, TEXTOS.en]) for (const b of [t.soyYo, t.siMandar, t.sacarTodo, t.mandar("1"), t.preparar("1")]) expect(b).not.toMatch(/huella|finger/i);
  });

  it("si algo no salió, dice dónde están los dólares", () => {
    for (const t of [TEXTOS.es, TEXTOS.en]) {
      const dicen = [t.noSeSabe, t.faltaPagar, t.faltaPagarAjeno, t.noSalio.otra, t.noSalio.destino, t.noSalioAjeno, t.aviso["paso-el-tiempo"], t.aviso["sigue-sin-andar"], t.aviso["otra-no-quiso"], t.otroNavegador, t.noLlego("1"), t.noLlegoCuenta, t.llegoLaPruebaCuenta, t.sinLugar, t.enCaminoLaPrueba, t.tardaLaPrueba];
      for (const s of dicen) expect(s).toMatch(/siguen|sigue en|no se movi(eron|ó nada)|still|did not move|nothing moved/i);
      // Con una duda no se dice dónde están, porque no se sabe: se dice que no se perdieron.
      for (const s of [t.noSeSabeSiSalio, t.noSeSabeSiSalioAjeno, t.tarda, t.sinTerminar]) expect(s).toMatch(/no se (perdieron|pierden)|not lost/i);
    }
  });

  it("en español se habla de vos", () => {
    for (const [k, v] of ES) expect(v, k).not.toMatch(/\b(tienes|puedes|quieres|necesitas)\b|(^|[.:] )(Toca|Copia|Pega|Elige|Abre|Mira|Prueba|Espera)\b/);
  });
});

describe("los montos", () => {
  const D = 10_000_000n;
  it.each<[bigint, "tiene" | "cuesta", string, string]>([
    [0n, "tiene", "0 dólares", "0 dollars"],
    [D, "tiene", "1 dólar", "1 dollar"],
    [20n * D, "tiene", "20 dólares", "20 dollars"],
    [199_473_630n, "tiene", "19,94 dólares", "19.94 dollars"],
    [10_500_000n, "tiene", "1,05 dólares", "1.05 dollars"],
    [526_370n, "cuesta", "6 centavos", "6 cents"],
    [500_000n, "cuesta", "5 centavos", "5 cents"],
    [100_000n, "tiene", "1 centavo", "1 cent"],
    [7n, "tiene", "menos de 1 centavo", "less than 1 cent"],
    [7n, "cuesta", "1 centavo", "1 cent"],
    [1234n * D, "tiene", "1.234 dólares", "1,234 dollars"],
    [1_234_567n * D + 9_900_000n, "tiene", "1.234.567,99 dólares", "1,234,567.99 dollars"],
  ])("%s se dice bien", (monto, como, es, en) => {
    expect(enDolares(monto, "es", como)).toBe(es);
    expect(enDolares(monto, "en", como)).toBe(en);
  });

  it("cuánto falta, en minutos o en horas", () => {
    expect([1, 12, 60, 61, 120].map((m) => enTiempo(m, "es"))).toEqual(["1 minuto", "12 minutos", "60 minutos", "2 horas", "2 horas"]);
    expect([1, 12, 118].map((m) => enTiempo(m, "en"))).toEqual(["1 minute", "12 minutes", "2 hours"]);
  });

  it("nunca dice que hay más de lo que hay, ni que cuesta menos de lo que cuesta", () => {
    const aNumero = (m: bigint, como: "tiene" | "cuesta", idioma: Idioma = "en"): number => {
      const { numero, palabra } = enPartes(m, idioma, como);
      return Number(numero.replace(/,/g, "").replace("less than 1", "0")) * (palabra.startsWith("cent") ? 100_000 : 10_000_000);
    };
    for (let i = 0; i < 400; i++) {
      const m = BigInt(Math.floor(Math.random() * 3e9));
      expect(aNumero(m, "tiene")).toBeLessThanOrEqual(Number(m));
      expect(aNumero(m, "cuesta")).toBeGreaterThanOrEqual(Number(m));
    }
  });

  it("una dirección va en pedazos, y juntos son la misma", () => {
    const base = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed", stellar = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
    expect(enPedazos(base)).toHaveLength(10);
    expect(enPedazos(base)[0]).toBe("0x5aAe");
    expect(enPedazos(stellar)).toHaveLength(14);
    for (const a of [base, stellar]) expect(enPedazos(a).join("")).toBe(a);
  });
});
