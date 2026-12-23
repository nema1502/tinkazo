import { describe, expect, it } from "vitest";
import { TEXTOS_V3, decirEn } from "./verificar";

/** Cómo se escribe lo que ve la gente (docs/marca.md): en los dos idiomas, sin tecnicismos y sin signos raros. */

const llaves = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string).sort();

describe("los textos de la página de un evento", () => {
  it("están en los dos idiomas, con las mismas llaves", () => {
    expect(Object.keys(TEXTOS_V3.en).sort()).toEqual(Object.keys(TEXTOS_V3.es).sort());
    for (const [clave, texto] of Object.entries(TEXTOS_V3.es)) {
      expect([clave, llaves(TEXTOS_V3.en[clave as keyof typeof TEXTOS_V3.en])]).toEqual([clave, llaves(texto)]);
    }
  });

  it.each(["es", "en"] as const)("%s: sin signos que no van, sin tecnicismos y sin palabras de apuesta", (idioma) => {
    for (const [clave, texto] of Object.entries(TEXTOS_V3[idioma])) {
      expect([clave, /[;«»·—–→←]/.test(texto)]).toEqual([clave, false]);
      expect([clave, /\b(hash|ledger|drand|token|blockchain|transacci[oó]n|transaction|testnet|XLM|firma|signature|wallet|tanda|batch)\b/i.test(texto)]).toEqual([clave, false]);
      expect([clave, /\b(rifa|loter[ií]a|boleto|apuesta|raffle|lottery|ticket|bet)\b/i.test(texto)]).toEqual([clave, false]);
      if (idioma === "en") expect([clave, /^[\x20-\x7e]*$/.test(texto)]).toEqual([clave, true]);
    }
  });

  it("pone cada cosa en su lugar, y lo que falta queda a la vista", () => {
    expect(decirEn("es")("malDonde", { s: 2 })).toBe("El problema está en el sorteo 2.");
    expect(decirEn("en")("malDonde")).toBe("The problem is in draw {s}.");
  });
});
