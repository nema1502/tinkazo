import { describe, expect, it } from "vitest";
import { PREFIJO_DE_PERSONA } from "../campana/forma-persona";
import { clave, SEPARADOR } from "./clave";

describe("del nombre a la clave", () => {
  it("saca las tildes, las mayúsculas y los espacios de más", () => {
    expect(clave("  María   ELENA\tGutiérrez ")).toBe("maria elena gutierrez");
    expect(clave("Ñusta Huanca")).toBe("nusta huanca");
  });

  it("da lo mismo con la tilde pegada a la letra o suelta", () => {
    expect(clave("Jose\u0301 Pe\u0301rez")).toBe(clave("José Pérez"));
  });

  it("saca lo que no se ve, también entre una letra y su tilde", () => {
    expect(clave("Ana\u200B Quispe\uFEFF")).toBe("ana quispe");
    expect(clave("Ana \u200B Quispe")).toBe("ana quispe");
    expect(clave("Jose\u200D\u0301")).toBe("jose");
    expect(clave("Ana\u0000 Quispe\u0007")).toBe("ana quispe");
  });

  it("las letras anchas y las voladas cuentan como las comunes", () => {
    expect(clave("Ｍａｒíａ Ｐｅñａ")).toBe("maria pena");
    expect(clave("Mª Elena")).toBe("ma elena");
  });

  it("un nombre nunca trae lo que suma una lista", () => {
    expect(clave(`Ana${SEPARADOR}7${SEPARADOR}?`)).toBe("ana7?");
  });

  it("cuenta como espacio todo lo que se ve como un espacio", () => {
    for (const espacio of ["\u00A0", "\u2003", "\u3000", "\u2800", "\n", "\u0085"]) expect(clave(`Ana${espacio}Quispe`), escape(espacio)).toBe("ana quispe");
  });

  it("sin nada que se vea da null", () => {
    for (const nada of ["", "   ", "\u200B", "\u3164", "\u2800 \u2800", "\n\t", "\u0000", "\u0301"]) expect(clave(nada), escape(nada)).toBeNull();
    expect(clave(null)).toBeNull();
    expect(clave(undefined)).toBeNull();
  });

  it("una línea interna de persona da null: no es un nombre", () => {
    expect(clave(`${PREFIJO_DE_PERSONA}aaaaaaaaaaaaaaaaaaaaaaaaaa`)).toBeNull();
    expect(clave(" \u200BP1:AAAA")).toBeNull();
    // Lo que se parece y no lo es sigue siendo un nombre.
    expect(clave("p10: Ana")).toBe("p10: ana");
    expect(clave("Ana p1:")).toBe("ana p1:");
  });

  it("deja en paz lo que no es del alfabeto latino, los emojis y los signos", () => {
    expect(clave("田中太郎")).toBe("田中太郎");
    expect(clave("Иван Петров")).toBe("иван петров");
    expect(clave("محمد علي")).toBe("محمد علي");
    expect(clave("🔥🔥🔥")).toBe("🔥🔥🔥");
    expect(clave('Ana "La Profe" <b>')).toBe('ana "la profe" <b>');
    expect(clave("ana@example.org")).toBe("ana@example.org");
  });

  it("la clave de una clave es la misma", () => {
    const largo = "María Fernanda ".repeat(14);
    for (const nombre of ["María Fernanda Gutiérrez Villarroel", "ΟΔΟΣ ΑΣ", "İstanbul", "김민준", "ก็ได้", "Brian D’Angelo Vega", largo, `G${"A".repeat(55)}`]) {
      const una = clave(nombre);
      expect(una, nombre).not.toBeNull();
      expect(clave(una), nombre).toBe(una);
    }
  });
});
