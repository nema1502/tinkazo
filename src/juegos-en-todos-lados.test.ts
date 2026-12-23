// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";
import { PT } from "./idiomas/pt";
import { JUEGOS } from "./sitio/paginas/portada";
import { PISOS } from "./ui/mundo/escenario";
import { SELECTOR } from "./ui/recomendar";
import { fotoDelJuego } from "./ui/show/carta-juego";

/**
 * Prender un juego en el selector cambia más que el selector: la portada nueva, el fondo de la herramienta, la carta para cambiar de
 * juego entre premios y cada frase que dice cuántos hay. Si algo queda atrás, falla acá con su nombre.
 */
const NUMEROS = { es: { 7: "siete", 8: "ocho", 9: "nueve" }, en: { 7: "seven", 8: "eight", 9: "nine" }, pt: { 7: "sete", 8: "oito", 9: "nove" } } as Record<string, Record<number, string>>;
const publico = (ruta: string): string => resolve(ruta.startsWith("/mundos/") ? `src/sitio${ruta}` : `public${ruta}`);

describe("un juego del selector está en todos lados", () => {
  it("la portada los muestra a todos, en el orden del selector", () => {
    expect(JUEGOS.map(([id]) => id)).toEqual([...SELECTOR]);
  });

  it.each([...SELECTOR])("%s tiene su foto en la portada, en su página y en la carta, de noche y de día, y su piso", (g) => {
    for (const dia of ["", "-light"]) {
      for (const foto of [`/mundos/${g}${dia}.webp`, `/mundos/${g}-chica${dia}.webp`, `/juegos/portada/${g}${dia}.webp`]) expect(existsSync(publico(foto)), foto).toBe(true);
      const carta = fotoDelJuego(g, dia !== "");
      expect(carta).toBe(`/juegos/carta/${g}${dia}.webp`);
      expect(existsSync(publico(carta)), carta).toBe(true);
    }
    expect(PISOS[g]).toHaveLength(2);
  });

  it("cada frase que cuenta los juegos dice cuántos hay, en los tres idiomas", () => {
    const claves = ["s3b", "pjT", "masJuegosT", "jgKicker", "maSpD100"] as const;
    for (const [idioma, textos] of [["es", T.es], ["en", T.en], ["pt", PT]] as const) {
      const cuantos = NUMEROS[idioma]?.[SELECTOR.length] ?? "";
      expect(cuantos).not.toBe("");
      const estan = claves.filter((k) => typeof (textos as Record<string, unknown>)[k] === "string");
      expect(estan.length, idioma).toBeGreaterThan(1);
      for (const k of estan) expect(String((textos as Record<string, unknown>)[k]).toLowerCase(), `${idioma} ${k}`).toContain(cuantos);
    }
    expect(readFileSync(resolve("marca.html"), "utf8")).toContain(`con ${NUMEROS.es?.[SELECTOR.length]} juegos de Bolivia`);
  });
});
