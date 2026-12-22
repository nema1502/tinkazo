import { describe, expect, it } from "vitest";
import { T } from "../../i18n";
import { TEXTOS_CAMPANA } from "../../campana/textos";
import { TEXTOS as GUAJOJO } from "./guajojo-textos";

/**
 * Las palabras de quien no gana y la palabra de la sala, en los dos idiomas (`docs/juegos.md`). Quien cae en la piñata es
 * un caramelo que cae, no alguien que queda afuera; el casi pregunta y no promete; el segundo casi del sapo no nombra a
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

describe("la piñata: caramelos que caen, no gente que sale", () => {
  it("quien cae es su caramelo, en una línea, en varias y con «y N más»", () => {
    for (const s of [...todas("es", "cPinOut", NOMBRE), ...todas("es", "cPinOutMany", [NOMBRE, "Beto Paz"]), ...todas("es", "cPinOutMore", NOMBRE, 4)]) {
      expect(s).toMatch(/caramelo/);
      expect(s).not.toMatch(/afuera/i);
    }
    for (const s of [...todas("en", "cPinOut", NOMBRE), ...todas("en", "cPinOutMany", [NOMBRE, "Beto Paz"]), ...todas("en", "cPinOutMore", NOMBRE, 4)]) {
      expect(s).toMatch(/cand(y|ies)/);
      expect(s).not.toMatch(/\bis out\b|\bare out\b/i);
    }
  });

  it("la lista de los que cayeron dice CAYERON (FELL OUT), no AFUERA", () => {
    expect(T.es.cPinListaOut).toBe("CAYERON");
    expect(T.en.cPinListaOut).toBe("FELL OUT");
  });

  it("el casi pregunta y no promete: «¿Se queda X?», nunca «¡Se agarra X!»", () => {
    const es = todas("es", "cPinAlmost", NOMBRE);
    expect(es).toContain(`¿Se queda ${NOMBRE}?`);
    expect(es.join(" ")).not.toMatch(/agarra/);
    const en = todas("en", "cPinAlmost", NOMBRE);
    expect(en).toContain(`Will ${NOMBRE} hold on?`);
    expect(en.join(" ")).not.toMatch(/holds on!/);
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

  it("el Guajojó grita «¡QUIETOS!» (FREEZE!)", () => {
    expect(GUAJOJO.es.quietos).toBe("¡QUIETOS!");
    expect(GUAJOJO.en.quietos).toBe("FREEZE!");
  });

  it("lo nuevo en inglés va sin tildes, sin eñes y sin punto y coma", () => {
    const nuevas = [
      ...todas("en", "cPinOut", NOMBRE), ...todas("en", "cPinOutMany", [NOMBRE, "Beto Paz"]), ...todas("en", "cPinOutMore", NOMBRE, 4),
      ...todas("en", "cPinAlmost", NOMBRE), T.en.cPinListaOut as string, T.en.cPinDale as string,
      ...((T.en as Record<string, unknown>).cSapNearOtra as string[]), TEXTOS_CAMPANA.en.cpOtraPersona as string, GUAJOJO.en.quietos as string,
    ];
    for (const s of nuevas) {
      expect(s.replace(NOMBRE, ""), s).toMatch(/^[\x20-\x7e]*$/);
      expect(s).not.toContain(";");
    }
  });
});
