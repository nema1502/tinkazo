// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { conMotivo, conVoto, fechaDe, guardarRegistro, leerRegistro, MOTIVOS, porVolverAVotar, registroEnTexto, votoNuevo, type VotoDeRitmo } from "./escucha-registro";
import { TEXTOS_ESCUCHA } from "./escucha-textos";

/** El registro de escucha de los ritmos: qué guarda y qué dice el mensaje que se manda. */
const cuando = new Date(2027, 0, 5, 9, 7).toISOString();
const VOTOS: VotoDeRitmo[] = [{ ...votoNuevo("caporal", false, cuando), motivo: "rapido" }, { ritmo: "saya", va: true, cuando, mandado: true }];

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

describe("los votos por estilo", () => {
  it("los de los estilos nuevos van aparte: una versión anterior de la página no los ve ni los pisa", () => {
    const suyo = votoNuevo("saya", false, cuando, "8bits");
    expect(guardarRegistro(localStorage, [...VOTOS, suyo])).toBe(true);
    // Lo que lee esa versión, que no sabe de estilos y deja un voto por ritmo.
    expect(JSON.parse(localStorage.getItem("tinkazo.escucha.ritmos")!)).toEqual(VOTOS);
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([VOTOS[0]]));
    expect(leerRegistro(localStorage)).toEqual([VOTOS[0], suyo]);
    // Al sacar el último no queda nada de él.
    guardarRegistro(localStorage, VOTOS);
    expect(leerRegistro(localStorage)).toEqual(VOTOS);
  });

  it("si lo de un estilo quedó roto, los votos con tambores siguen", () => {
    guardarRegistro(localStorage, VOTOS);
    localStorage.setItem("tinkazo.escucha.ritmos.estilos", "{roto");
    expect(leerRegistro(localStorage)).toEqual(VOTOS);
  });

  it("hay uno por ritmo y por estilo, y los guardados sin estilo son de los tambores", () => {
    const suyo = votoNuevo("saya", false, cuando, "8bits");
    expect(votoNuevo("saya", true, cuando)).toEqual({ ritmo: "saya", va: true, cuando });
    expect(suyo).toEqual({ ritmo: "saya", va: false, cuando, estilo: "8bits" });
    const todos = conVoto(VOTOS, suyo);
    expect(todos).toEqual([...VOTOS, suyo]);
    expect(conVoto(todos, votoNuevo("saya", true, cuando, "8bits"))).toEqual([...VOTOS, { ...suyo, va: true }]);
    expect(conMotivo(todos, "saya", "cosa", "8bits")).toEqual([...VOTOS, { ...suyo, motivo: "cosa" }]);
    expect(guardarRegistro(localStorage, todos)).toBe(true);
    expect(leerRegistro(localStorage)).toEqual(todos);
  });

  it("un estilo que no existe no es un voto", () => {
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([{ ritmo: "saya", va: true, cuando, estilo: "rock" }, { ritmo: "saya", va: true, cuando, estilo: 3 }]));
    expect(leerRegistro(localStorage)).toEqual([]);
  });

  it("votar el caporal en otro estilo no borra que falta volver a votarlo con tambores", () => {
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify([{ ritmo: "caporal", va: false, cuando }]));
    guardarRegistro(localStorage, conVoto(leerRegistro(localStorage), votoNuevo("caporal", true, cuando, "8bits")));
    expect(porVolverAVotar(localStorage)).toEqual(["caporal"]);
    expect(porVolverAVotar(localStorage, "8bits")).toEqual([]);
  });
});

describe("los ritmos que se hicieron de nuevo", () => {
  // Así quedaron guardados los votos de la primera vuelta.
  const DE_ANTES = (["caporal", "morenada", "saya", "cueca"] as const).map((ritmo) => ({ ritmo, va: ritmo !== "caporal", cuando, mandado: true as const }));

  it("el voto de antes por el caporal y la morenada no vale, y el de los demás queda", () => {
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify(DE_ANTES));
    expect(leerRegistro(localStorage)).toEqual(DE_ANTES.slice(2));
    expect(porVolverAVotar(localStorage)).toEqual(["caporal", "morenada"]);
    const dice = registroEnTexto(leerRegistro(localStorage), "es", new Date());
    expect(dice).toContain("Sin votar: Caporal, Taquirari, Morenada");
    expect(dice).not.toContain("No va");
  });

  it("se siguen pidiendo hasta que se votan, aunque se vote otro o se cierre la página", () => {
    localStorage.setItem("tinkazo.escucha.ritmos", JSON.stringify(DE_ANTES));
    guardarRegistro(localStorage, conVoto(leerRegistro(localStorage), votoNuevo("cumbia", true, cuando)));
    expect(porVolverAVotar(localStorage)).toEqual(["caporal", "morenada"]);
    guardarRegistro(localStorage, conVoto(leerRegistro(localStorage), votoNuevo("caporal", true, cuando)));
    expect(porVolverAVotar(localStorage)).toEqual(["morenada"]);
    expect(leerRegistro(localStorage).map((v) => [v.ritmo, v.va])).toEqual([["saya", true], ["cueca", true], ["cumbia", true], ["caporal", true]]);
    expect(porVolverAVotar(null)).toEqual([]);
  });
});

describe("el mensaje", () => {
  it("dice los votos de cada ritmo con sus motivos, y cuáles faltan, sin contar nada que no pasó", () => {
    const t = registroEnTexto(VOTOS, "es", new Date(2027, 0, 5, 10, 32));
    expect(t.split("\n")).toEqual([
      "Votos de los ocho ritmos de Tinkazo, 2027-01-05 10:32",
      "",
      "Con tambores",
      "Caporal, versión nueva: No va (va muy rápido)",
      "Saya: Sí va",
      "Sin votar: Taquirari, Morenada, Kullawada, Cueca, Cumbia, Marinera",
    ]);
    expect(registroEnTexto(VOTOS, "en", new Date())).toContain("Caporal, new version: Not this one (too fast)");
    expect(t).not.toMatch(/[;«»\u00b7\u2014\u2013\u2192]/);
  });

  it("dice de qué estilo es cada voto, y de los estilos que nadie votó no dice nada", () => {
    const t = registroEnTexto([...VOTOS, votoNuevo("cueca", true, cuando, "mezcla"), votoNuevo("saya", false, cuando, "mezcla")], "es", new Date(2027, 0, 5, 10, 32));
    expect(t.split("\n").slice(2)).toEqual([
      "Con tambores",
      "Caporal, versión nueva: No va (va muy rápido)",
      "Saya: Sí va",
      "Sin votar: Taquirari, Morenada, Kullawada, Cueca, Cumbia, Marinera",
      "",
      "Mezcla",
      "Cueca: Sí va",
      "Saya: No va",
      "Sin votar: Caporal, Taquirari, Morenada, Kullawada, Cumbia, Marinera",
    ]);
    expect(t).not.toContain("8 bits");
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
