import { describe, expect, it } from "vitest";
import { T } from "../../i18n";
import { SELECTOR } from "../recomendar";
import { claveNombre, claveRegla } from "../gamecard";

/**
 * Los textos de la vitrina de juegos (#626), en los dos idiomas y con las reglas de escritura: sin punto y coma, sin comillas
 * angulares, sin punto medio, sin rayas largas y sin flechas escritas. El inglés va solo en ASCII.
 */

const IDIOMAS = ["es", "en"] as const;
const CLAVES = ["vitrinaGrupo", "vitrinaAnterior", "vitrinaSiguiente"] as const;
const PROHIBIDO = /[;«»·•—–―→←↑↓⇒⟶➜]/u;
const ASCII = /^[\x20-\x7e]*$/;

/** Lo que dice cada texto, con la posición ya armada. */
const textos = (l: (typeof IDIOMAS)[number]): string[] => [
  ...CLAVES.map((k) => T[l][k] as string),
  T[l].vitrinaPosicion("Ruleta", 5, 7),
];

describe("los textos de la vitrina de juegos", () => {
  it("cada texto, palabra por palabra", () => {
    expect(CLAVES.map((k) => T.es[k])).toEqual(["Elegí el juego", "Juego anterior", "Juego siguiente"]);
    expect(CLAVES.map((k) => T.en[k])).toEqual(["Choose the game", "Previous game", "Next game"]);
    expect(T.es.vitrinaPosicion("Ruleta", 5, 7)).toBe("Ruleta, 5 de 7");
    expect(T.en.vitrinaPosicion("Wheel", 5, 7)).toBe("Wheel, 5 of 7");
  });

  it("sin punto y coma, comillas angulares, punto medio, rayas largas ni flechas, y el inglés en ASCII", () => {
    for (const l of IDIOMAS) for (const s of textos(l)) expect(s, `${l} ${s}`).not.toMatch(PROHIBIDO);
    for (const s of textos("en")) expect(s, s).toMatch(ASCII);
  });

  it("cada juego de la vitrina tiene su nombre y su frase en los dos idiomas", () => {
    expect(SELECTOR).toHaveLength(7);
    for (const g of SELECTOR) {
      for (const l of IDIOMAS) {
        expect(typeof T[l][claveNombre(g)], `${l} ${g} nombre`).toBe("string");
        expect(typeof T[l][claveRegla(g)], `${l} ${g} frase`).toBe("string");
      }
    }
  });
});
