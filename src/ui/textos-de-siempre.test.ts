import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../i18n";
import { TEXTOS_VIVO } from "../juntos/mundo/textos";
import { TEXTOS_JUNTOS } from "../juntos/textos";
import { TEXTOS as MUNDO } from "./mundo/textos";

/**
 * Dos textos de la herramienta de siempre, que se ven sin bandera.
 * `salaBtn` nombra lo que hace el botón (agrandar la lista) y
 * `againQuitados` une los nombres como se habla, con `Intl.ListFormat`.
 */

describe("el botón de la lista en grande", () => {
  it("dice que la muestra en grande, en español y en inglés", () => {
    expect(T.es.salaBtn).toBe("Ver la lista en grande");
    expect(T.en.salaBtn).toBe("Show the list full screen");
  });

  it("la guía del meetup nombra los botones de la herramienta de hoy, con su texto exacto, en cada idioma", () => {
    const guia = readFileSync(new URL("../../sorteo-para-meetup.html", import.meta.url), "utf8");
    for (const l of ["es", "en"] as const) {
      const botones = [MUNDO[l].traer, MUNDO[l].detalles, T[l].momDesdeLuma, T[l].momOpPegar, TEXTOS_VIVO[l].vvPantalla, TEXTOS_JUNTOS[l].jvInvitar];
      for (const boton of botones) expect(guia).toContain(`<strong>${boton}</strong>`);
    }
    // Ningún botón de la herramienta de antes queda en la guía.
    const viejos = ["Mostrar la lista en grande", "Show the list on the big screen", "Mostrar la lista a la pantalla", "Mostrar la lista a la sala", "Show the list on the screen", "Show the list big", "Show the list to the room"];
    for (const viejo of [...viejos, T.es.salaBtn, T.en.salaBtn, "Pegar lista", "Más opciones", "More options"]) expect(guia).not.toContain(viejo);
  });
});

describe("quién salió, arriba del cuadro", () => {
  it("une dos nombres con «y» en español y con «and» en inglés", () => {
    expect(T.es.againQuitados(["Carlos Choque", "María Quispe"], 5)).toBe(
      "Carlos Choque y María Quispe ya ganaron y no están en esta lista. Quedan 5.",
    );
    expect(T.en.againQuitados(["Carlos Choque", "María Quispe"], 5)).toBe(
      "Carlos Choque and María Quispe already won and are off this list. 5 left.",
    );
  });

  it("une tres nombres como se habla, sin comas solas", () => {
    expect(T.es.againQuitados(["Ana", "Beto", "Carla"], 4)).toBe(
      "Ana, Beto y Carla ya ganaron y no están en esta lista. Quedan 4.",
    );
    expect(T.en.againQuitados(["Ana", "Beto", "Carla"], 4)).toBe(
      "Ana, Beto, and Carla already won and are off this list. 4 left.",
    );
  });

  it("con uno o con más de tres queda como siempre", () => {
    expect(T.es.againQuitados(["Ana"], 4)).toBe("Ana ya ganó y no está en esta lista. Quedan 4.");
    expect(T.es.againQuitados(["Ana", "Beto", "Carla", "Dora"], 3)).toBe(
      "4 personas ya ganaron y no están en esta lista. Quedan 3.",
    );
    expect(T.en.againQuitados(["Ana"], 4)).toBe("Ana already won and is off this list. 4 left.");
    expect(T.en.againQuitados(["Ana", "Beto", "Carla", "Dora"], 3)).toBe(
      "4 people already won and are off this list. 3 left.",
    );
  });
});
