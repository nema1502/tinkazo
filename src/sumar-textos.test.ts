import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { TEXTOS_SUMAR, textoDeSumar } from "./sumar-textos";

/** Los textos de la hoja Sumar sorteos: los mismos en los dos idiomas, el inglés en ASCII y sin los signos que no van. */

const vars = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] as string).sort();

describe("los textos de Sumar sorteos", () => {
  it("las mismas claves y los mismos datos entre llaves en español y en inglés", () => {
    expect(Object.keys(TEXTOS_SUMAR.en).sort()).toEqual(Object.keys(TEXTOS_SUMAR.es).sort());
    for (const [k, es] of Object.entries(TEXTOS_SUMAR.es)) expect(vars(TEXTOS_SUMAR.en[k as keyof typeof TEXTOS_SUMAR.en]), k).toEqual(vars(es));
  });

  it("el inglés va en ASCII", () => {
    for (const [k, en] of Object.entries(TEXTOS_SUMAR.en)) expect(en, k).toMatch(/^[\x20-\x7e]*$/u);
  });

  it("sin punto y coma, comillas angulares, punto medio, rayas, flechas ni signos de exclamación", () => {
    for (const l of ["es", "en"] as const) for (const [k, x] of Object.entries(TEXTOS_SUMAR[l])) expect(x, `${l} ${k}`).not.toMatch(/[;«»·—–→←!¡]/u);
  });

  it("Muy pronto va siempre con M mayúscula, y en ninguna lengua se nombra la moneda ni la red", () => {
    for (const x of Object.values(TEXTOS_SUMAR.es)) expect(x).not.toMatch(/muy pronto/u);
    expect(TEXTOS_SUMAR.es.sumarMuyPronto).toBe("Muy pronto");
    for (const l of ["es", "en"] as const) for (const x of Object.values(TEXTOS_SUMAR[l])) expect(x).not.toMatch(/USDC|Stellar|billetera|wallet|\bred\b|network|token|hash|rifa|raffle|ticket|boleto|apuesta/iu);
  });

  it("no pisa ninguna clave del diccionario del sitio", () => {
    for (const k of Object.keys(TEXTOS_SUMAR.es)) expect(T.es[k], k).toBeUndefined();
  });

  it("reemplaza los datos tal cual", () => {
    expect(textoDeSumar("sumarPagar", "es", { total: "0,50 dólares" })).toBe("Pagar 0,50 dólares");
    expect(textoDeSumar("sumarRegaloTecla", "en", { n: 5 })).toBe("Get my 5 draws");
  });
});
