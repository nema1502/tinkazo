import { describe, expect, it } from "vitest";
import { MAX_BYTES_DEL_TEXTO, MAX_LETRAS, MAX_PUNTOS_POR_LETRA, acortarSinCortarPalabras, contarLetras, entraEnLaSala, pasaDeLetras, sinSeparadores } from "./nombre-de-sala";

const ANGELES = "María de los Ángeles Fernández de Córdova y Villarroel";
const FAMILIA = "👨‍👩‍👧‍👦";

describe("las letras que se ven", () => {
  it("una letra con tilde suelta o en dos caracteres cuenta una vez", () => {
    expect(contarLetras("Á")).toBe(1);
    expect(contarLetras("A\u0301")).toBe(1);
    expect(contarLetras("Marí\u0061\u0301")).toBe(5);
  });

  it("una familia de emojis cuenta una vez, aunque tenga once caracteres", () => {
    expect(FAMILIA.length).toBeGreaterThan(8);
    expect(contarLetras(FAMILIA)).toBe(1);
    expect(contarLetras(`Ana ${FAMILIA}`)).toBe(5);
  });

  it("el nombre de 54 letras del ejemplo tiene 54", () => {
    expect(contarLetras(ANGELES)).toBe(54);
  });
});

describe("el tope de la sala", () => {
  it("son 60 letras", () => {
    expect(MAX_LETRAS).toBe(60);
  });

  it("entran 40, 41, 54 y 60 letras, y no entran 61", () => {
    for (const n of [40, 41, 54, 60]) expect(entraEnLaSala("a".repeat(n)), String(n)).toBe(true);
    expect(entraEnLaSala("a".repeat(61))).toBe(false);
  });

  it("60 letras con tilde entran: pesan 120 bytes", () => {
    expect(entraEnLaSala("á".repeat(60))).toBe(true);
  });

  it("lo que no cabe en lo cifrado tampoco entra, aunque sean pocas letras", () => {
    // 60 emojis de cuatro bytes pesan 240, y el servicio guarda como mucho 256 bytes con el IV y la etiqueta.
    expect(MAX_BYTES_DEL_TEXTO).toBe(256 - 1 - 12 - 16);
    expect(entraEnLaSala("🦙".repeat(60))).toBe(false);
    expect(entraEnLaSala("🦙".repeat(56))).toBe(true);
  });
});

describe("el tope de lo que apila una sola letra", () => {
  it("una letra con unas pocas marcas entra, y una familia de emojis también", () => {
    expect(entraEnLaSala("a" + "́".repeat(3))).toBe(true);
    expect(entraEnLaSala(FAMILIA)).toBe(true);
    expect(entraEnLaSala("a" + "́".repeat(MAX_PUNTOS_POR_LETRA - 1))).toBe(true);
  });

  it("una letra con marcas apiladas de más no entra, aunque pese poco y sea una sola letra", () => {
    const zalgo = "a" + "́".repeat(MAX_PUNTOS_POR_LETRA);
    expect(contarLetras(zalgo)).toBe(1);
    expect(new TextEncoder().encode(zalgo).length).toBeLessThan(MAX_BYTES_DEL_TEXTO);
    expect(entraEnLaSala(zalgo)).toBe(false);
    expect(entraEnLaSala(`Ana ${zalgo}`)).toBe(false);
  });

  it("pasaDeLetras dice si lo que sobra son letras, y no marcas ni bytes", () => {
    expect(pasaDeLetras("a".repeat(61))).toBe(true);
    expect(pasaDeLetras("a".repeat(60))).toBe(false);
    expect(pasaDeLetras("🦙".repeat(57))).toBe(false);
    expect(pasaDeLetras("a" + "́".repeat(MAX_PUNTOS_POR_LETRA))).toBe(false);
  });
});

describe("lo que separa palabras", () => {
  it("la coma, el punto y coma y el tabulador pasan a ser un espacio", () => {
    expect(sinSeparadores("Quispe Mamani, Juan")).toBe("Quispe Mamani Juan");
    expect(sinSeparadores("Quispe Mamani;Juan")).toBe("Quispe Mamani Juan");
    expect(sinSeparadores("Quispe\tJuan")).toBe("Quispe Juan");
    expect(sinSeparadores("Ana,Pérez")).toBe("Ana Pérez");
    expect(sinSeparadores("Ana,, ;Pérez,")).toBe("Ana Pérez");
  });

  it("un nombre sin esos separadores queda igual", () => {
    expect(sinSeparadores(ANGELES)).toBe(ANGELES);
  });
});

describe("acortar sin cortar palabras", () => {
  it.each([
    ["María de los Ángeles Guadalupe Fernández de Córdova y Aramayo viuda de Peñaranda", "María de los Ángeles Guadalupe Fernández de Córdova"],
    ["Valentina Alejandra del Carmen Montenegro Villarroel de la Quintana Zambrana", "Valentina Alejandra del Carmen Montenegro Villarroel"],
    ["Beatriz Antonieta Guadalupe Santisteban Arancibia Gutiérrez del Castillo", "Beatriz Antonieta Guadalupe Santisteban Arancibia Gutiérrez"],
  ])("%s no termina en una palabra que pide otra", (entero, corto) => {
    expect(acortarSinCortarPalabras(entero)).toBe(corto);
  });

  it("lo que entra queda como estaba", () => {
    expect(acortarSinCortarPalabras(ANGELES)).toBe(ANGELES);
  });

  it("deja las palabras enteras que entran en 60 letras", () => {
    const largo = "María Guadalupe de los Ángeles Fernández de Córdova y Villarroel Quispe Mamani";
    const corto = acortarSinCortarPalabras(largo);
    expect(contarLetras(corto)).toBeLessThanOrEqual(60);
    expect(largo.startsWith(corto)).toBe(true);
    expect(corto.endsWith(" ")).toBe(false);
    // Termina donde terminaba una palabra del original, y no en la y.
    expect(largo.charAt(corto.length)).toBe(" ");
    expect(corto).toBe("María Guadalupe de los Ángeles Fernández de Córdova");
  });

  it("una sola palabra más larga que el tope se corta en el tope", () => {
    const corto = acortarSinCortarPalabras("a".repeat(80));
    expect(corto).toBe("a".repeat(60));
  });

  it("cuenta las letras que se ven y no parte una familia de emojis", () => {
    const corto = acortarSinCortarPalabras(FAMILIA.repeat(70));
    expect(contarLetras(corto)).toBeLessThanOrEqual(60);
    expect(entraEnLaSala(corto)).toBe(true);
    expect(corto.endsWith(FAMILIA)).toBe(true);
  });
});
