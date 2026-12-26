// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { conMotivo, conVoto, fechaDe, guardarRegistro, leerRegistro, MOTIVOS, registroEnTexto, type VotoDeRitmo } from "./escucha-registro";
import { TEXTOS_ESCUCHA } from "./escucha-textos";

/** El registro de escucha de los ritmos: qué guarda y qué dice el mensaje que se manda. */
const cuando = new Date(2027, 0, 5, 9, 7).toISOString();
const VOTOS: VotoDeRitmo[] = [{ ritmo: "caporal", va: false, motivo: "rapido", cuando }, { ritmo: "saya", va: true, cuando, mandado: true }];

afterEach(() => localStorage.clear());

describe("los votos", () => {
  it("se guardan en este navegador y vuelven igual", () => {
    expect(leerRegistro(localStorage)).toEqual([]);
    expect(guardarRegistro(localStorage, VOTOS)).toBe(true);
    expect(leerRegistro(localStorage)).toEqual(VOTOS);
  });

  it("lo guardado que no es un voto se ignora, y sin almacén no se rompe nada", () => {
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([VOTOS[0], { ritmo: "tango", va: true, cuando }, { ritmo: "saya", va: "si", cuando }, { ritmo: "saya", va: true, cuando: "ayer" }, { ritmo: "saya", va: false, motivo: "constructor", cuando }, null, 3]));
    expect(leerRegistro(localStorage)).toEqual([VOTOS[0]]);
    localStorage.setItem("tinkazo.escucha.ritmos", "{roto");
    expect(leerRegistro(localStorage)).toEqual([]);
    expect(leerRegistro(null)).toEqual([]);
    expect(guardarRegistro(null, VOTOS)).toBe(false);
  });

  it("hay un voto por ritmo: vale el último, también en lo que ya estaba guardado, y el motivo se suma a ese", () => {
    const cambia: VotoDeRitmo = { ritmo: "saya", va: false, cuando };
    expect(conVoto(VOTOS, cambia)).toEqual([VOTOS[0], cambia]);
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([...VOTOS, cambia]));
    expect(leerRegistro(localStorage)).toEqual([VOTOS[0], cambia]);
    expect(conMotivo([VOTOS[0]!, cambia], "saya", "cosa")).toEqual([VOTOS[0], { ...cambia, motivo: "cosa" }]);
    // Un voto a favor no lleva motivo.
    expect(conMotivo(VOTOS, "saya", "cosa")).toEqual(VOTOS);
  });
});

describe("el mensaje", () => {
  it("dice los votos de cada ritmo con sus motivos, y cuáles faltan, sin contar nada que no pasó", () => {
    const t = registroEnTexto(VOTOS, "es", new Date(2027, 0, 5, 10, 32));
    expect(t.split("\n")).toEqual([
      "Votos de los ocho ritmos de Tinkazo, 2027-01-05 10:32",
      "",
      "Caporal: No va (va muy rápido)",
      "Saya: Sí va",
      "Sin votar: Taquirari, Morenada, Kullawada, Cueca, Cumbia, Marinera",
    ]);
    expect(registroEnTexto(VOTOS, "en", new Date())).toContain("Caporal: Not this one (too fast)");
    expect(t).not.toMatch(/[;«»\u00b7\u2014\u2013\u2192]/);
  });

  it("cada motivo tiene su texto en los dos idiomas", () => {
    for (const clave of Object.values(MOTIVOS)) for (const l of ["es", "en"] as const) expect(TEXTOS_ESCUCHA[l][clave].length).toBeGreaterThan(3);
    expect(fechaDe(new Date(2027, 10, 3, 4, 5))).toBe("2027-11-03 04:05");
  });

  it("ninguna frase de la página promete que un ritmo quedó apagado o guardado", () => {
    for (const l of ["es", "en"] as const) for (const [clave, dice] of Object.entries(TEXTOS_ESCUCHA[l])) {
      if (/^(?:ritmo|registro|motivo|mandar)/.test(clave)) expect(dice, clave).not.toMatch(/apagad|qued[aó] guardad|\boff\b|\bsaved\b/i);
    }
  });
});
