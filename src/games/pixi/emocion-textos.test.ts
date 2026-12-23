import { describe, expect, it } from "vitest";
import { T } from "../../i18n";
import { TEXTOS_CAMPANA } from "../../campana/textos";
import { TEXTOS as GUAJOJO } from "./guajojo-textos";

/**
 * Las palabras de quien no gana y la palabra de la sala, en los dos idiomas (`docs/juegos.md`). En la piñata nadie
 * queda afuera: cada quien ataja su dulce; el segundo casi del sapo no nombra a
 * nadie; nada invita a volver a intentar. En inglés, sin tildes ni eñes ni punto y coma.
 */
const NOMBRE = "Ana Vargas";
type Fn = (...a: unknown[]) => string;
const todas = (idioma: "es" | "en", clave: string, ...args: unknown[]): string[] => {
  const v = (T[idioma] as Record<string, unknown>)[clave];
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v as string[];
  // Las que sortean una variante (`pick`): se llaman muchas veces para juntarlas todas.
  const vistas = new Set<string>();
  for (let i = 0; i < 400; i++) vistas.add((v as Fn)(...args));
  return [...vistas];
};

describe("la piñata: un dulce para cada quien, y nadie pierde nada", () => {
  it("quien sale ataja su dulce, en una línea, en varias y con «y N más»", () => {
    for (const s of [...todas("es", "cPinOut", NOMBRE), ...todas("es", "cPinOutMany", [NOMBRE, "Beto Paz"]), ...todas("es", "cPinOutMore", NOMBRE, 4)]) {
      expect(s).toMatch(/dulces?|ataj/i);
      expect(s).not.toMatch(/afuera|cay[óe]|pierd|perdi|elimin/i);
    }
    for (const s of [...todas("en", "cPinOut", NOMBRE), ...todas("en", "cPinOutMany", [NOMBRE, "Beto Paz"]), ...todas("en", "cPinOutMore", NOMBRE, 4)]) {
      expect(s).toMatch(/cand(y|ies)|caught/i);
      expect(s).not.toMatch(/\bout\b|\bfell\b|\blost\b|\blose/i);
    }
  });

  it("dice cuántos dulces y cuántas estrellas hay, también con uno solo y con una para cada quien", () => {
    expect(T.es.cPinCount(11, 1)).toBe("¡11 dulces y una estrella!");
    expect(T.es.cPinCount(9, 3)).toBe("¡9 dulces y 3 estrellas!");
    expect(T.es.cPinCount(1, 1)).toBe("¡Un dulce y una estrella!");
    expect(T.es.cPinCount(0, 3)).toBe("¡3 estrellas!");
    expect(T.en.cPinCount(11, 1)).toBe("11 candies and one star!");
    expect(T.en.cPinCount(1, 2)).toBe("One candy, 2 stars!");
    expect(T.en.cPinCount(0, 1)).toBe("One star!");
  });

  it("quiénes faltan: con una estrella, las dos por su nombre; con varias, cuántas personas y cuántas estrellas", () => {
    expect(T.es.cPinLast("Ana", "Iván")).toBe("¡Faltan Ana e Iván!");
    expect(T.es.cPinLastMany(4, 3)).toBe("¡4 personas y 3 estrellas!");
    expect(T.en.cPinLastMany(4, 3)).toBe("4 people, 3 stars!");
    // La cuenta de arriba dice lo mismo que el relator: acá nadie se va, falta que atajen lo suyo.
    expect([T.es.marcadorFaltan, T.en.marcadorFaltan]).toEqual(["FALTAN", "LEFT"]);
  });

  it("el casi es un dulce que casi sale, y no promete quién gana", () => {
    for (const s of [...todas("es", "cPinAlmost", NOMBRE), ...todas("en", "cPinAlmost", NOMBRE)]) {
      expect(s).toContain(NOMBRE);
      expect(s).not.toMatch(/estrella|star|gan|win/i);
    }
  });

  it("la palabra de la sala es «¡DALE, DALE, DALE!», en mayúsculas y en los dos idiomas", () => {
    expect(T.es.cPinDale).toBe("¡DALE, DALE, DALE!");
    expect(T.en.cPinDale).toBe("HIT IT, HIT IT, HIT IT!");
  });
});

describe("el sapo: el casi con nombre, una vez por premio", () => {
  it("el tiro a la madera nombra a quien estaba más cerca sin contarlo como pérdida: sin «Se le escapó a X»", () => {
    const es = todas("es", "cSapMissBy", NOMBRE);
    expect(es.length).toBe(2);
    expect(es.join(" ")).not.toMatch(/escap/);
    const en = todas("en", "cSapMissBy", NOMBRE);
    expect(en.length).toBe(2);
    expect(en.join(" ")).not.toMatch(/watched it roll away/);
  });

  it("el segundo casi del mismo premio no nombra a nadie", () => {
    for (const idioma of ["es", "en"] as const) {
      const v = (T[idioma] as Record<string, unknown>).cSapNearOtra as string[];
      expect(Array.isArray(v), idioma).toBe(true);
      expect(v.length).toBeGreaterThan(0);
      for (const s of v) {
        expect(s).not.toContain(NOMBRE);
        expect(s).not.toMatch(/\$\{|\{n\}/);
      }
    }
  });
});

describe("quien no gana, en el celular, y la palabra del Guajojó", () => {
  it("«Salió otra persona.», sin el «esta vez» que invita a volver a intentar", () => {
    expect(TEXTOS_CAMPANA.es.cpOtraPersona).toBe("Salió otra persona.");
    expect(TEXTOS_CAMPANA.en.cpOtraPersona).toBe("Someone else was picked.");
    expect(TEXTOS_CAMPANA.es.cpOtraPersona).not.toMatch(/esta vez/i);
    expect(TEXTOS_CAMPANA.en.cpOtraPersona).not.toMatch(/this time/i);
  });

  it("el Guajojó grita «¡DESPIERTOS!» (STAY AWAKE!)", () => {
    expect(GUAJOJO.es.despiertos).toBe("¡DESPIERTOS!");
    expect(GUAJOJO.en.despiertos).toBe("STAY AWAKE!");
  });

  it("lo nuevo en inglés va sin tildes, sin eñes y sin punto y coma", () => {
    const nuevas = [
      ...todas("en", "cPinOut", NOMBRE), ...todas("en", "cPinOutMany", [NOMBRE, "Beto Paz"]), ...todas("en", "cPinOutMore", NOMBRE, 4),
      ...todas("en", "cPinAlmost", NOMBRE), T.en.cPinDale as string, T.en.cPinCount(11, 1), T.en.cPinLast(NOMBRE, "Beto"), T.en.cPinLastMany(4, 3), T.en.gcPinata as string, T.en.gcPinataMany as string, T.en.gcStandPinata as string, T.en.gcStandPinataMany as string,
      ...((T.en as Record<string, unknown>).cSapNearOtra as string[]), TEXTOS_CAMPANA.en.cpOtraPersona as string, ...Object.values(GUAJOJO.en).map((v) => (typeof v === "function" ? v("Ana") : v)),
    ];
    for (const s of nuevas) {
      expect(s.replace(NOMBRE, ""), s).toMatch(/^[\x20-\x7e]*$/);
      expect(s).not.toContain(";");
    }
  });
});
