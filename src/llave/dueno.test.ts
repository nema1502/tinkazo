import { sha256 } from "@noble/hashes/sha2.js";
import { describe, expect, it } from "vitest";
import { esDe, esDeOtra, esMarca, marcaPara, resumenDe } from "./dueno";

/** De quién es lo que la llave guarda: una marca con sal que no deja leer a la persona y solo responde si es de quien está adentro. */

const ANA = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const BETO = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

describe("el resumen", () => {
  it("es el SHA-256 de la librería, en todos los largos que cruzan un bloque y con tildes", () => {
    for (const t of ["", "abc", "ñandú y Ana", ...Array.from({ length: 140 }, (_, i) => "x".repeat(i)), "y".repeat(5000)]) {
      expect(resumenDe(t), `${t.length}`).toBe(hex(sha256(new TextEncoder().encode(t))));
    }
  });
});

describe("la marca", () => {
  it("es de la persona que la dejó y de nadie más, y no deja leer su dirección", () => {
    const m = marcaPara(ANA) as string;
    expect(esMarca(m)).toBe(true);
    expect(esDe(m, ANA)).toBe(true);
    expect(esDe(m, BETO)).toBe(false);
    expect(m).not.toContain(ANA);
    expect(m).not.toContain(ANA.slice(0, 8));
  });

  it("cada una lleva su sal: dos de la misma persona no se parecen", () => {
    expect(marcaPara(ANA)).not.toBe(marcaPara(ANA));
  });

  it("sin persona, sin marca o con una rota, no es de nadie", () => {
    expect(marcaPara(null)).toBeUndefined();
    expect(marcaPara("")).toBeUndefined();
    for (const mala of [undefined, null, "", "x", 7, "ab".repeat(48), `${"a".repeat(32)}.${"b".repeat(64)}`]) expect(esDe(mala, ANA), String(mala)).toBe(false);
    expect(esDe(marcaPara(ANA), null)).toBe(false);
  });

  it("de otra persona es solo lo que tiene marca y no es la suya: lo que no la tiene no se sabe", () => {
    const m = marcaPara(ANA);
    expect(esDeOtra(m, BETO)).toBe(true);
    expect(esDeOtra(m, ANA)).toBe(false);
    expect(esDeOtra(undefined, BETO)).toBe(false);
    expect(esDeOtra(m, null)).toBe(false);
  });
});
