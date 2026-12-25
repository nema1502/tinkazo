import { describe, expect, it } from "vitest";
import { T } from "../../src/i18n.ts";
import {
  accionDeLugaresCorrecta,
  bordeParaLoQueSigue,
  distanciasDeLoQueSigue,
  leerLugaresDelResultado,
  motivoDeLugarIncorrecto,
  motivoDeTarjetasIncorrectas,
  soloUnaPrincipal,
} from "./flujo-lugares.mjs";

const IDIOMAS = ["es", "en"];
const otro = (lang) => (lang === "es" ? "en" : "es");

describe("la acción principal del resultado es una sola, y la que toca (#854)", () => {
  const con = (cual) => ({ sin: "ghost", prueba: "ghost", otra: "ghost", [cual]: "primary otro-sorteo" });
  it.each([
    ["con lugares por mostrar, Siguiente premio", { pendientes: true, sinResto: false }, "sin"],
    ["con lugares por mostrar, aunque después no quede nadie", { pendientes: true, sinResto: true }, "sin"],
    ["con todos a la vista, Otro sorteo", { pendientes: false, sinResto: false }, "sin"],
    ["si no queda con quién sortear, el que vuelve a la lista", { pendientes: false, sinResto: true }, "otra"],
  ])("%s", (_, caso, toca) => {
    expect(["sin", "prueba", "otra"].filter((cual) => soloUnaPrincipal({ ...caso, clases: con(cual) }))).toEqual([toca]);
    expect(soloUnaPrincipal({ ...caso, clases: { ...con(toca), prueba: "primary" } })).toBe(false);
    expect(soloUnaPrincipal({ ...caso, clases: {} })).toBe(false);
  });

  it("el recorrido mide el botón que de verdad es el principal, y no Compartir", async () => {
    const { readFileSync } = await import("node:fs");
    const guion = readFileSync(new URL("../audit-flujo.mjs", import.meta.url), "utf8");
    expect(guion).toContain('otroSorteo: "#btn-again-sin.primary"');
    expect(guion).toContain('caso === "sin-resto" ? REAL.otraLista : REAL.otroSorteo');
    expect(guion).not.toContain("REAL.comprobante");
  });
});

describe("los textos del sitio son los que el auditor sabe leer", () => {
  it("Otro sorteo no es un lugar del mismo sello: es otro sorteo", () => {
    for (const lang of IDIOMAS) {
      const otroPremio = T[lang].againSin;
      const lugares = leerLugaresDelResultado({ contador: "", boton: otroPremio, lang });
      expect(lugares).toBeNull();
      expect(accionDeLugaresCorrecta({ lugares: null, boton: otroPremio, lang })).toBe(true);
    }
  });

  it("el botón del lugar y la línea del que sigue salen de i18n", () => {
    for (const lang of IDIOMAS) {
      const t = T[lang];
      const lugares = leerLugaresDelResultado({ contador: t.lugarDe(1, 2), boton: t.againLugarBoton, lang });
      expect(lugares).toEqual({ actual: 1, total: 2, pendientes: true, ilegible: false });
      expect(accionDeLugaresCorrecta({ lugares, boton: t.againLugarBoton, linea: t.againLugar(2, 2), lang })).toBe(true);
    }
  });

  it("después del último lugar, el botón pasa a ofrecer otro premio", () => {
    for (const lang of IDIOMAS) {
      const t = T[lang];
      const lugares = leerLugaresDelResultado({ contador: t.lugarDe(2, 2), boton: t.againSin, lang });
      expect(lugares).toEqual({ actual: 2, total: 2, pendientes: false, ilegible: false });
      expect(accionDeLugaresCorrecta({ lugares, boton: t.againSin, linea: "", lang })).toBe(true);
    }
  });

  it("el contador acepta el premio del lugar después de los dos puntos", () => {
    for (const lang of IDIOMAS) {
      const t = T[lang];
      const lugares = leerLugaresDelResultado({ contador: `${t.lugarDe(1, 3)}: Bici`, boton: t.againLugarBoton, lang });
      expect(lugares).toEqual({ actual: 1, total: 3, pendientes: true, ilegible: false });
    }
  });
});

describe("la lectura visible de los lugares del mismo sello", () => {
  it("un contador intermedio pide mostrar el lugar que sigue", () => {
    expect(leerLugaresDelResultado({ contador: "Lugar 1 de 2", boton: "Siguiente premio", lang: "es" })).toMatchObject({ actual: 1, total: 2, pendientes: true });
    expect(leerLugaresDelResultado({ contador: "Place 1 of 3: Bike", boton: "Next prize", lang: "en" })).toMatchObject({ actual: 1, total: 3, pendientes: true });
  });

  it("el botón Siguiente premio avisa que queda otro lugar si no hay contador", () => {
    expect(leerLugaresDelResultado({ contador: "", boton: "Siguiente premio", lang: "es" })).toEqual({ actual: null, total: null, pendientes: true, ilegible: false });
    expect(leerLugaresDelResultado({ contador: "", boton: "Next prize", lang: "en" })).toEqual({ actual: null, total: null, pendientes: true, ilegible: false });
  });

  it("sin contador ni botón de lugares devuelve null", () => {
    expect(leerLugaresDelResultado({ contador: "", boton: "Otra acción", lang: "es" })).toBeNull();
    expect(leerLugaresDelResultado({ contador: "   ", boton: "", lang: "en" })).toBeNull();
  });

  it("un contador con texto que no se entiende no da null: es ilegible", () => {
    expect(leerLugaresDelResultado({ contador: "Lugar 0 de 0", boton: "Otra acción", lang: "es" })).toMatchObject({ ilegible: true });
    expect(leerLugaresDelResultado({ contador: "Lugar tres de dos", boton: "Siguiente premio", lang: "es" })).toMatchObject({ ilegible: true, pendientes: true });
    expect(leerLugaresDelResultado({ contador: "Lugar 3 de 2", boton: "Otro sorteo", lang: "es" })).toMatchObject({ ilegible: true });
  });

  it("el texto del otro idioma no se lee: el contador sale ilegible y el botón no cuenta", () => {
    for (const lang of IDIOMAS) {
      const x = T[otro(lang)];
      expect(leerLugaresDelResultado({ contador: x.lugarDe(1, 2), boton: x.againLugarBoton, lang })).toMatchObject({ ilegible: true, pendientes: false });
      expect(leerLugaresDelResultado({ contador: "", boton: x.againLugarBoton, lang })).toBeNull();
    }
  });

  it("un idioma que no existe es un error y no un acierto", () => {
    expect(() => leerLugaresDelResultado({ contador: "", boton: "", lang: "fr" })).toThrow();
    expect(() => accionDeLugaresCorrecta({ lugares: null, boton: "", lang: undefined })).toThrow();
  });
});

describe("la acción principal del resultado con lugares", () => {
  const pendiente = { actual: 1, total: 2, pendientes: true, ilegible: false };
  const ultimo = { actual: 2, total: 2, pendientes: false, ilegible: false };

  it("mientras queda otro lugar exige Siguiente premio y la línea del lugar que sigue", () => {
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio", linea: "Sigue el lugar 2 de 2.", lang: "es" })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Otro sorteo", linea: "Sigue el lugar 2 de 2.", lang: "es" })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio", linea: "Quedan 16 personas sin premio.", lang: "es" })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio", linea: "Sigue el lugar 3 de 2.", lang: "es" })).toBe(false);
  });

  it("hace la misma comprobación en inglés", () => {
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Next prize", linea: "Place 2 of 2 is next.", lang: "en" })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Another draw", linea: "Place 2 of 2 is next.", lang: "en" })).toBe(false);
  });

  it("el botón o la línea en el otro idioma fallan", () => {
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Next prize", linea: "Sigue el lugar 2 de 2.", lang: "es" })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio", linea: "Place 2 of 2 is next.", lang: "es" })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: pendiente, boton: "Siguiente premio", linea: "Place 2 of 2 is next.", lang: "en" })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: ultimo, boton: T.en.againSin, linea: "", lang: "es" })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: null, boton: T.es.againSin, linea: "", lang: "en" })).toBe(false);
  });

  it("si solo se puede leer el botón, la línea igual tiene que anunciar un lugar", () => {
    const lugares = { actual: null, total: null, pendientes: true, ilegible: false };
    expect(accionDeLugaresCorrecta({ lugares, boton: "Siguiente premio", linea: "Sigue el lugar 2 de 2.", lang: "es" })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares, boton: "Next prize", linea: "16 people are left without a prize.", lang: "en" })).toBe(false);
  });

  it("al terminar los lugares, o sin progresión, el botón es Otro sorteo", () => {
    expect(accionDeLugaresCorrecta({ lugares: ultimo, boton: "Otro sorteo", linea: "Quedan 16 personas sin premio.", lang: "es" })).toBe(true);
    expect(accionDeLugaresCorrecta({ lugares: ultimo, boton: "Siguiente premio", linea: "Quedan 16 personas sin premio.", lang: "es" })).toBe(false);
    expect(accionDeLugaresCorrecta({ lugares: null, boton: "Another draw", linea: "16 people are left without a prize.", lang: "en" })).toBe(true);
  });

  it("un contador ilegible nunca da por buena la acción", () => {
    const ilegible = { actual: null, total: null, pendientes: false, ilegible: true };
    expect(accionDeLugaresCorrecta({ lugares: ilegible, boton: "Otro sorteo", linea: "", lang: "es" })).toBe(false);
  });
});

describe("el contador que el recorrido espera", () => {
  const lugares = (actual, total) => ({ actual, total, pendientes: actual < total, ilegible: false });

  it("sin contador, ilegible o con otro total o lugar es una falla", () => {
    expect(motivoDeLugarIncorrecto({ lugares: null, actual: 1, total: 2 })).toMatch(/no muestra el contador/);
    expect(motivoDeLugarIncorrecto({ lugares: { actual: null, total: null, pendientes: true, ilegible: true }, actual: 1, total: 2 })).toMatch(/no se entiende/);
    expect(motivoDeLugarIncorrecto({ lugares: { actual: null, total: null, pendientes: true, ilegible: false }, actual: 1, total: 2 })).toMatch(/no se pudo leer/);
    expect(motivoDeLugarIncorrecto({ lugares: lugares(2, 3), actual: 2, total: 2 })).toMatch(/3 lugares/);
    expect(motivoDeLugarIncorrecto({ lugares: lugares(1, 2), actual: 2, total: 2 })).toMatch(/lugar 2/);
  });

  it("el lugar y el total esperados pasan", () => {
    expect(motivoDeLugarIncorrecto({ lugares: lugares(1, 2), actual: 1, total: 2 })).toBeNull();
    expect(motivoDeLugarIncorrecto({ lugares: lugares(2, 2), actual: 2, total: 2 })).toBeNull();
  });
});

describe("las tarjetas del lugar mostrado", () => {
  it("tantas como el lugar, las de antes en su orden y la nueva sin repetir", () => {
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 1, nombres: ["Ana"], actual: 1, anteriores: [] })).toBeNull();
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 2, nombres: ["Ana", "Beto"], actual: 2, anteriores: ["Ana"] })).toBeNull();
  });

  it("una tarjeta de más o de menos que el lugar es una falla", () => {
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 1, nombres: ["Ana"], actual: 2, anteriores: ["Ana"] })).toMatch(/1 tarjetas/);
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 2, nombres: ["Ana", "Beto"], actual: 1, anteriores: [] })).toMatch(/2 tarjetas/);
  });

  it("la tarjeta nueva no repite a la persona anterior", () => {
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 2, nombres: ["Ana", "Ana"], actual: 2, anteriores: ["Ana"] })).toMatch(/repite a Ana/);
  });

  it("las tarjetas de antes no cambian y ninguna queda sin nombre", () => {
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 2, nombres: ["Carla", "Beto"], actual: 2, anteriores: ["Ana"] })).toMatch(/cambió/);
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 1, nombres: ["  "], actual: 1, anteriores: [] })).toMatch(/no lleva nombre/);
    expect(motivoDeTarjetasIncorrectas({ tarjetas: 2, nombres: ["Ana"], actual: 2, anteriores: [] })).toMatch(/nombres/);
  });
});

describe("el borde desde el que se mide lo que sigue", () => {
  const cajas = {
    ganadores: { top: 300, bottom: 400 },
    lugarActual: { top: 410, bottom: 510 },
    lugaresFijos: { top: 520, bottom: 620 },
  };

  it("usa el último elemento visible entre ganadores, contador y línea", () => {
    expect(bordeParaLoQueSigue(cajas)).toBe(620);
    expect(bordeParaLoQueSigue({ ...cajas, lugarActual: { bottom: 700 } })).toBe(700);
  });

  it("sin esas ayudas visibles conserva el borde de los ganadores", () => {
    expect(bordeParaLoQueSigue({ ganadores: { bottom: 400 }, lugarActual: null, lugaresFijos: null })).toBe(400);
    expect(bordeParaLoQueSigue({ ganadores: null, lugarActual: null, lugaresFijos: null })).toBeNull();
  });

  it("mide aparte el tramo de los ganadores al contador y el del último elemento a lo que sigue", () => {
    expect(distanciasDeLoQueSigue({ ...cajas, otro: { top: 630 } })).toEqual({ hastaElContador: 10, hastaLoQueSigue: 10 });
    // Un bloque entre las tarjetas y el contador se ve aunque lo que sigue quede pegado al final.
    const hueco = { ...cajas, lugarActual: { top: 700, bottom: 750 }, lugaresFijos: { top: 760, bottom: 800 }, otro: { top: 810 } };
    expect(distanciasDeLoQueSigue(hueco)).toEqual({ hastaElContador: 300, hastaLoQueSigue: 10 });
  });

  it("sin contador visible solo hay el tramo hasta lo que sigue", () => {
    expect(distanciasDeLoQueSigue({ ganadores: { top: 300, bottom: 400 }, lugarActual: null, lugaresFijos: null, otro: { top: 450 } })).toEqual({ hastaElContador: null, hastaLoQueSigue: 50 });
  });
});
