import { describe, expect, it } from "vitest";
import { NOMBRE_DE_LA_HUELLA, TEXTOS } from "./textos";

function planas(x: unknown, donde = ""): [string, string][] {
  if (typeof x === "string") return [[donde, x]];
  return Object.entries(x as Record<string, unknown>).flatMap(([k, v]) => planas(v, `${donde}.${k}`));
}
const es = planas(TEXTOS.es).concat([["huella", NOMBRE_DE_LA_HUELLA.es]]);
const en = planas(TEXTOS.en).concat([["huella", NOMBRE_DE_LA_HUELLA.en]]);

describe("los textos de la página", () => {
  it("son los mismos en los dos idiomas, y ninguno quedó sin traducir", () => {
    expect(en.map(([k]) => k)).toEqual(es.map(([k]) => k));
    for (const [i, [clave, texto]] of es.entries()) {
      expect(texto.trim(), clave).not.toBe("");
      expect(en[i]?.[1], clave).not.toBe(texto);
    }
  });

  it("sin punto y coma, comillas angulares, punto medio, rayas largas ni flechas, y el inglés solo en ASCII", () => {
    const prohibidos = [";", "\u00ab", "\u00bb", "\u00b7", "\u2014", "\u2013", "\u2192"];
    for (const [clave, texto] of [...es, ...en]) for (const p of prohibidos) expect(texto.includes(p), `${clave}: ${texto}`).toBe(false);
    for (const [clave, texto] of en) expect(Array.from(texto).every((c) => c.charCodeAt(0) < 128), `${clave}: ${texto}`).toBe(true);
  });

  it("sin palabras técnicas", () => {
    for (const [clave, texto] of [...es, ...en]) expect(/passkey|secret|token|hash|blockchain|billetera|wallet|usdc|xlm|kyc/i.test(texto), `${clave}: ${texto}`).toBe(false);
  });
});
