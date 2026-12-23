import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AGUJEROS_SAPO, CARRILES_CARRERA, JUEGO_DE_SIEMPRE, SELECTOR, cabenLosPremios, juegoPorDefecto, juegoSiguiente, rangoParaLeer, rangoVisible, recomendar, type Recomendacion } from "./recomendar";
import { T } from "../i18n";
import { JUEGOS } from "../games/pixi/kit/catalogo";
import { FINALISTAS } from "../games/llamas/carrera-base";
import { SAPO_MAX } from "../games/pixi/sapo-plan";
import { MAX_WINNERS } from "../protocol/select";
import type { Game } from "../state";

describe("los textos de la recomendación, en es y en en", () => {
  it("cada nota que puede salir tiene su frase en los dos idiomas", () => {
    const claves = new Set<string>(["recBadge", "recHead"]);
    for (let n = 1; n <= 210; n++) for (const premios of [1, 9, 13, MAX_WINNERS]) for (const r of recomendar(n, premios).games) if (r.note) claves.add(r.note);
    for (const l of ["es", "en"] as const) {
      const faltan = [...claves].filter((k) => {
        const v = T[l][k];
        return typeof v !== "string" && typeof v !== "function";
      });
      expect(faltan, l).toEqual([]);
    }
  });

  it("no usa palabras de apuesta, rifa, boleto, lotería ni casino", () => {
    for (const l of ["es", "en"] as const) {
      const textos = Object.entries(T[l])
        .filter(([k]) => k.startsWith("rec"))
        .map(([, v]) => (typeof v === "function" ? (v as (...a: number[]) => string)(3, 2, 8) : String(v)));
      expect(textos.filter((x) => /apuest|rifa|boleto|loter|casino|\bbet|raffle|lotter|ticket/i.test(x)), l).toEqual([]);
    }
  });
});

/** Los que salieron del selector con botón (apagado) en `index.html`, en el orden del HTML. */
const FUERA = ["chovena", "quien", "trueque", "teleferico", "oruro"];

describe("el selector y su recomendación hablan de los mismos juegos", () => {
  it("SELECTOR son los botones de GAME_BUTTONS en freeze.ts, en el mismo orden", () => {
    const fuente = readFileSync(new URL("./freeze.ts", import.meta.url), "utf8");
    const botones = [...fuente.matchAll(/\["g-[a-z]+", "([a-z]+)"\]/g)].map((m) => m[1] as string);
    // Los que salieron (De pie y El Trueque el 26 de octubre de 2026; la chovena, el teleférico y La Entrada el 8 de diciembre)
    // siguen en GAME_BUTTONS: sus botones quedan en el HTML, apagados.
    // Más los del kit ya encendidos, que freeze.ts y recomendar.ts suman del catálogo.
    const encendidos = JUEGOS.filter((j) => j.selector && !botones.includes(j.id)).map((j) => j.id as string);
    expect([...botones.filter((b) => !FUERA.includes(b)), ...encendidos]).toEqual([...SELECTOR]);
  });

  it("la tómbola sale del selector: sigue existiendo, pero sin botón", () => {
    expect(SELECTOR).not.toContain("tombola");
  });

  it("son ocho desde fines de diciembre de 2026 (el 8 salieron la chovena, el teleférico y La Entrada): el Guajojó, El Toborochi y Bolillas al final", () => {
    expect([...SELECTOR]).toEqual(["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"]);
  });

  it("el Aguayo y la Constelación salen del selector, y el 26 de octubre de 2026 también De pie y El Trueque", () => {
    expect(SELECTOR).not.toContain("pasanaku");
    expect(SELECTOR).not.toContain("stellar");
    expect(SELECTOR).not.toContain("trueque");
    expect(SELECTOR).not.toContain("quien");
    for (const fuera of ["chovena", "teleferico", "oruro"]) expect(SELECTOR).not.toContain(fuera);
  });

  it("los botones g-* de index.html son los mismos, en el mismo orden", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const selector = html.slice(html.indexOf('id="gamepick"'), html.indexOf("</div>", html.indexOf('id="gamepick"')));
    const botones = [...selector.matchAll(/<button id="g-([a-z]+)"/g)].map((m) => m[1]);
    // Los cinco que salieron quedan en el HTML, apagados (`hidden`): audit-game los marca así.
    const apagados = [...selector.matchAll(/<button id="g-([a-z]+)"( hidden)?/g)].filter((m) => m[2]).map((m) => m[1]);
    expect(apagados).toEqual(FUERA);
    expect(botones.filter((b) => !apagados.includes(b))).toEqual([...SELECTOR]);
  });
});

/** Los juegos de cada grupo, en el orden en que `recomendar` los da. */
function grupos(n: number) {
  const { games } = recomendar(n);
  const de = (f: (r: Recomendacion) => boolean): Game[] => games.filter(f).map((r) => r.game);
  return {
    encajan: de((r) => r.fits === true),
    neutral: de((r) => r.fits === null),
    no: de((r) => r.fits === false),
  };
}

describe("recomendar: qué juegos sirven para cuántas personas (auditoría, sección 6)", () => {
  // Las listas salen de la sección 6 y de la regla de la 8.1: los que encajan
  // primero (los del ideal antes), los neutrales (sin rango claro) en medio, y
  // los que no encajan al final, atenuados.

  it("con 1 persona no encaja nadie que tenga rango; la piñata y la ruleta, que solo tienen tope, quedan neutrales", () => {
    expect(grupos(1)).toEqual({
      encajan: [],
      neutral: ["pinata", "wheel"],
      no: ["race", "sapo", "trompo", "guajojo", "toborochi", "bolillas"],
    });
  });

  it("con 2, la mesa, la carrera y el trompo encajan (ninguno ideal), y también el Guajojó, El Toborochi y Bolillas", () => {
    expect(grupos(2)).toEqual({
      encajan: ["sapo", "race", "trompo", "guajojo", "toborochi", "bolillas"],
      neutral: ["pinata", "wheel"],
      no: [],
    });
  });

  it("con 8 y con 12, todos los que tienen rango están en su ideal: el sapo, la carrera y el trompo van primero por puntaje", () => {
    for (const n of [8, 12]) {
      expect(grupos(n), String(n)).toEqual({
        encajan: ["sapo", "race", "trompo", "guajojo", "toborochi", "bolillas"],
        neutral: ["pinata", "wheel"],
        no: [],
      });
    }
  });

  it("con 16, el trompo pasa de sus 14 y el sapo y Bolillas ya no están en su ideal (tanda previa)", () => {
    expect(grupos(16)).toEqual({
      encajan: ["race", "guajojo", "toborochi", "sapo", "bolillas"],
      neutral: ["pinata", "wheel"],
      no: ["trompo"],
    });
  });

  it("con 30, la carrera (el pelotón entero), el Guajojó y El Toborochi están en su ideal", () => {
    expect(grupos(30)).toEqual({
      encajan: ["race", "guajojo", "toborochi", "sapo", "bolillas"],
      neutral: ["pinata", "wheel"],
      no: ["trompo"],
    });
  });

  it("con 50, ninguno está en su ideal; el sapo pasa de su clasificatoria", () => {
    expect(grupos(50)).toEqual({
      encajan: ["race", "guajojo", "toborochi", "bolillas"],
      neutral: ["pinata", "wheel"],
      no: ["sapo", "trompo"],
    });
  });

  it("con 100 y con 200, el Guajojó pasa de sus 64: quedan la carrera (con sus tandas), El Toborochi y Bolillas", () => {
    for (const n of [100, 200]) {
      expect(grupos(n), String(n)).toEqual({
        encajan: ["race", "toborochi", "bolillas"],
        neutral: ["pinata", "wheel"],
        no: ["sapo", "trompo", "guajojo"],
      });
    }
  });

  it("el Guajojó llega a 64 personas y con 65 no se ofrece, y dice por qué", () => {
    const juego = (n: number) => recomendar(n).games.find((r) => r.game === "guajojo");
    expect(juego(64)).toMatchObject({ fits: true, note: "rec.guajojo.alto" });
    expect(juego(65)).toMatchObject({ fits: false, note: "rec.guajojo.largo", args: [65, 2, 64] });
    expect((T.es["rec.guajojo.largo"] as (...a: number[]) => string)(65, 2, 64)).toBe("Con 65, no se ofrece: llega a 64.");
  });

  it("Piñata solo tiene tope (200)", () => {
    const juego = (g: Game, n: number) => recomendar(n).games.find((r) => r.game === g);
    for (const n of [1, 2, 30, 200]) expect(juego("pinata", n), `pinata ${n}`).toMatchObject({ fits: null, note: null });
    expect(juego("pinata", 201)).toMatchObject({ fits: false, note: "rec.pinata.largo" });
  });

  it("el Guajojó, El Toborochi y Bolillas, sin puntaje, van al final de los recomendados cuando no están en su ideal", () => {
    const sinPuntaje = ["guajojo", "toborochi", "bolillas"];
    for (let n = 2; n <= 200; n++) {
      const rec = recomendar(n).games.filter((r) => r.fits === true);
      const encajan = rec.map((r) => r.game);
      const finales = rec.filter((r) => sinPuntaje.includes(r.game) && !r.ideal).map((r) => r.game);
      expect(encajan.slice(encajan.length - finales.length), `n=${n}`).toEqual(finales);
    }
  });

  it("nunca pierde ni repite un juego del selector", () => {
    for (const n of [1, 2, 8, 12, 16, 30, 50, 100, 200]) {
      const nombres = recomendar(n).games.map((r) => r.game);
      expect([...nombres].sort()).toEqual([...SELECTOR].sort());
    }
  });

  it("pone los que encajan primero, después los neutrales y al final los que no encajan", () => {
    for (const n of [1, 2, 8, 12, 16, 30, 50, 100, 200]) {
      const { encajan, neutral, no } = grupos(n);
      expect(recomendar(n).games.map((r) => r.game)).toEqual([...encajan, ...neutral, ...no]);
    }
  });

  it("entre los que encajan, los del ideal van antes que los que solo entran en el rango", () => {
    for (let n = 2; n <= 200; n++) {
      const encajan = recomendar(n).games.filter((r) => r.fits === true);
      const primeroNoIdeal = encajan.findIndex((r) => !r.ideal);
      if (primeroNoIdeal >= 0) expect(encajan.slice(primeroNoIdeal).some((r) => r.ideal), `n=${n}`).toBe(false);
    }
  });

  it("solo los que encajan y los que no encajan llevan nota; los neutrales no", () => {
    for (const n of [1, 2, 8, 12, 16, 30, 50, 100, 200]) {
      for (const r of recomendar(n).games) {
        if (r.fits === null) expect(r.note, `${r.game} n=${n}`).toBeNull();
        else expect(r.note, `${r.game} n=${n}`).toMatch(/^rec\.[a-z]+\.(ideal|bajo|alto|largo|corto)$/);
      }
    }
  });

  it("la ruleta solo se atenúa por encima de 200, y nunca se recomienda", () => {
    expect(recomendar(200).games.find((r) => r.game === "wheel")?.fits).toBeNull();
    expect(recomendar(201).games.find((r) => r.game === "wheel")?.fits).toBe(false);
    for (const n of [2, 24, 25, 100, 200, 201]) {
      expect(recomendar(n).games.some((r) => r.game === "wheel" && r.fits === true), `n=${n}`).toBe(false);
    }
  });

  it("el tope de la ruleta es el mismo WHEEL_MAX de state.ts", () => {
    const fuente = readFileSync(new URL("../state.ts", import.meta.url), "utf8");
    const tope = Number(/export const WHEEL_MAX = (\d+);/.exec(fuente)?.[1]);
    expect(tope).toBeGreaterThan(0);
    expect(recomendar(tope).games.find((r) => r.game === "wheel")?.fits).toBeNull();
    expect(recomendar(tope + 1).games.find((r) => r.game === "wheel")?.fits).toBe(false);
  });

  it("la nota dice bajo, alto, largo o corto según de qué lado cae la cantidad", () => {
    const nota = (g: Game, n: number) => recomendar(n).games.find((r) => r.game === g)?.note;
    expect(nota("race", 4)).toBe("rec.race.ideal");
    expect(nota("race", 2)).toBe("rec.race.bajo");
    expect(nota("race", 9)).toBe("rec.race.ideal");
    expect(nota("race", 31)).toBe("rec.race.alto");
    expect(nota("race", 200)).toBe("rec.race.alto");
    expect(nota("race", 201)).toBe("rec.race.largo");
    expect(nota("race", 1)).toBe("rec.race.corto");
    expect(nota("sapo", 20)).toBe("rec.sapo.alto");
    expect(nota("trompo", 10)).toBe("rec.trompo.ideal");
    expect(nota("trompo", 15)).toBe("rec.trompo.largo");
  });

  it("los que salieron del selector no se ofrecen nunca, para ninguna cantidad", () => {
    for (let n = 0; n <= 210; n++) {
      const nombres = recomendar(n).games.map((r) => r.game);
      for (const fuera of ["tombola", "pasanaku", "stellar", "luz", "ledger", "rockets", "totora", "quien", "trueque", "chovena", "teleferico", "oruro"]) {
        expect(nombres, `${fuera} con ${n}`).not.toContain(fuera);
      }
    }
  });

  it("los números de la nota son la cantidad, el mínimo y el máximo", () => {
    const r = recomendar(50).games.find((x) => x.game === "sapo");
    expect(r?.args).toEqual([50, 2, 40]);
  });
});

describe("rangoVisible: lo que dice la tarjeta del selector bajo el nombre", () => {
  it("va del mínimo (2 si el juego no tiene) al máximo", () => {
    expect(Object.fromEntries(SELECTOR.map((g) => [g, rangoVisible(g)]))).toEqual({
      race: "2–200", sapo: "2–40", trompo: "2–14", pinata: "2–200", wheel: "2–200", guajojo: "2–64", toborochi: "2–200", bolillas: "2–200",
    });
  });

  it("una tarjeta con estrella nunca muestra un rango que no incluye a la lista (de 2 a 200 personas)", () => {
    const rango = (g: Game): [number, number] => {
      const [a, b] = (rangoVisible(g) ?? "0–0").split("–").map(Number);
      return [a as number, b as number];
    };
    let estrellas = 0;
    for (let n = 2; n <= 200; n++) {
      for (const r of recomendar(n).games.filter((x) => x.fits === true)) {
        const [desde, hasta] = rango(r.game);
        expect(n >= desde && n <= hasta, `${r.game} con ${n}: «${rangoVisible(r.game)}»`).toBe(true);
        estrellas++;
      }
    }
    expect(estrellas).toBeGreaterThan(300);
  });

  it("y un juego atenuado (que no encaja) tampoco incluye a la lista en su rango", () => {
    for (let n = 2; n <= 200; n++) {
      for (const r of recomendar(n).games.filter((x) => x.fits === false)) {
        const [a, b] = (rangoVisible(r.game) ?? "0–0").split("–").map(Number);
        expect(n >= (a as number) && n <= (b as number), `${r.game} con ${n}`).toBe(false);
      }
    }
  });
});

describe("recomendar: la duración de la sección 8.2 (Normal)", () => {
  it("sigue la tabla de la auditoría, tramo por tramo", () => {
    const d = (n: number) => recomendar(n).duracionNormal;
    expect(d(2)).toEqual({ desde: 24, hasta: 24 });
    expect(d(8)).toEqual({ desde: 24, hasta: 24 });
    expect(d(9)).toEqual({ desde: 26, hasta: 28 });
    expect(d(20)).toEqual({ desde: 26, hasta: 28 });
    expect(d(21)).toEqual({ desde: 28, hasta: 30 });
    expect(d(50)).toEqual({ desde: 28, hasta: 30 });
    expect(d(51)).toEqual({ desde: 30, hasta: 32 });
    expect(d(100)).toEqual({ desde: 30, hasta: 32 });
    expect(d(101)).toEqual({ desde: 32, hasta: 34 });
    expect(d(200)).toEqual({ desde: 32, hasta: 34 });
  });

  it("fuera de 2 a 200 no hay tramo", () => {
    expect(recomendar(1).duracionNormal).toBeNull();
    expect(recomendar(201).duracionNormal).toBeNull();
  });
});

describe("recomendar: entradas raras", () => {
  it("un número negativo, NaN o con decimales se toma como un entero no negativo", () => {
    expect(recomendar(-5)).toEqual(recomendar(0));
    expect(recomendar(Number.NaN)).toEqual(recomendar(0));
    expect(recomendar(8.9)).toEqual(recomendar(8));
  });
});

describe("el juego que queda elegido si nadie eligió otro (D02)", () => {
  it("el de siempre es el de app.game en state.ts", () => {
    const state = readFileSync(new URL("../state.ts", import.meta.url), "utf8");
    expect(state).toMatch(new RegExp(`game: "${JUEGO_DE_SIEMPRE}"`));
  });

  it("con pocas personas, el de siempre, que encaja", () => {
    for (const n of [2, 4, 8]) expect(juegoPorDefecto(n), String(n)).toBe(JUEGO_DE_SIEMPRE);
  });

  it("con 20, la carrera (llega hasta 30 con el pelotón): el de siempre sigue elegido porque encaja", () => {
    expect(juegoPorDefecto(20)).toBe("race");
    expect(juegoPorDefecto(30)).toBe("race");
  });

  it("con más de 30, el primero de los recomendados, no la carrera (con más pasa por tandas: encaja, pero no es lo ideal)", () => {
    const primero = recomendar(31).games.find((r) => r.fits === true)?.game;
    expect(juegoPorDefecto(31)).toBe(primero);
    expect(juegoPorDefecto(31)).not.toBe("race");
    for (const n of [9, 12, 20, 31, 50, 120, 200]) expect(recomendar(n).games.find((r) => r.game === juegoPorDefecto(n))?.fits, String(n)).toBe(true);
  });

  it("si ninguno encaja (más de doscientos), el de siempre", () => {
    expect(juegoPorDefecto(500)).toBe(JUEGO_DE_SIEMPRE);
  });
});

describe("el rango de personas dicho en voz alta (el aria-label del selector)", () => {
  it("en español se une con \"a\" y en inglés con \"to\": nunca \"For 4 a 30 people\"", () => {
    expect(rangoParaLeer("4–30", T.es.recRangoAria as string, T.es.recRangoUnion as string)).toBe("Para 4 a 30 personas");
    expect(rangoParaLeer("4–30", T.en.recRangoAria as string, T.en.recRangoUnion as string)).toBe("For 4 to 30 people");
  });

  it("para todos los juegos del selector, en inglés no queda ninguna \"a\" entre los números", () => {
    for (const g of SELECTOR) {
      const rango = rangoVisible(g);
      if (!rango) continue;
      expect(rangoParaLeer(rango, T.en.recRangoAria as string, T.en.recRangoUnion as string), g).not.toMatch(/\d\s+a\s+\d/);
      expect(rangoParaLeer(rango, T.es.recRangoAria as string, T.es.recRangoUnion as string), g).toMatch(/^Para \d+ a \d+ personas$/);
    }
  });
});

describe("el juego que sigue después de un premio", () => {
  it("es otro de los que encajan, el siguiente en el orden, y vuelve al primero", () => {
    for (const n of [12, 20, 40]) {
      const buenos = recomendar(n).games.filter((x) => x.fits === true).map((x) => x.game);
      expect(buenos.length, String(n)).toBeGreaterThan(1);
      buenos.forEach((g, i) => expect(juegoSiguiente(n, g), `${n} ${g}`).toBe(buenos[(i + 1) % buenos.length]));
      expect(juegoSiguiente(n, "tombola")).toBe(buenos[0]);
    }
  });
  it("con un juego que no encaja o sin ninguno que encaje, deja el que estaba", () => {
    expect(juegoSiguiente(1, "pinata")).toBe("pinata");
  });
  it("siempre da lo mismo con la misma entrada", () => {
    expect(juegoSiguiente(20, "race")).toBe(juegoSiguiente(20, "race"));
  });
});

describe("en un orden de turnos, las notas de capacidad dicen turnos", () => {
  it("la carrera y el sapo no encajan igual, pero la nota no habla de premios", () => {
    const prohibidas = /premio|ganador|gana|prize|winner|wins/i;
    for (const l of ["es", "en"] as const) {
      for (const [game, tope] of [
        ["race", 8],
        ["sapo", 12],
      ] as const) {
        const r = recomendar(18, 18, true).games.find((x) => x.game === game) as Recomendacion;
        expect(r.fits, `${l} ${game}`).toBe(false);
        expect(r.note).toBe(`rec.${game}.turnos`);
        const texto = (T[l][r.note as string] as (...a: number[]) => string)(...r.args);
        expect(texto, `${l} ${game}`).not.toMatch(prohibidas);
        expect(texto, `${l} ${game}`).toContain("18");
        expect(texto, `${l} ${game}`).toContain(String(tope));
      }
    }
    expect((T.es["rec.race.turnos"] as (...a: number[]) => string)(18, 18, 8)).toBe("Con 18 turnos no entra: la carrera tiene 8 carriles.");
    expect((T.en["rec.sapo.turnos"] as (...a: number[]) => string)(18, 18, 12)).toBe("With 18 turns it doesn't fit: the frog's table has 12 holes.");
  });

  it("sin turnos, las notas de siempre quedan como estaban", () => {
    expect(recomendar(18, 18).games.find((r) => r.game === "race")?.note).toBe("rec.race.premios");
    expect(recomendar(18, 18).games.find((r) => r.game === "sapo")?.note).toBe("rec.sapo.premios");
    // Con una lista que ninguno de los juegos de turnos puede contar (más de 200), el modo no cambia lo que encaja.
    const fits = (turnos: boolean): Array<[string, boolean | null]> => recomendar(250, 250, turnos).games.map((r): [string, boolean | null] => [r.game, r.fits]).sort();
    expect(fits(true)).toEqual(fits(false));
  });
});

describe("la carrera y los premios: cada premio es un carril de la recta", () => {
  const carrera = (n: number, premios?: number): Recomendacion => recomendar(n, premios).games.find((r) => r.game === "race") as Recomendacion;

  it("los carriles de acá son los de la carrera (este módulo no puede importar su medida: viaja con la portada)", () => {
    expect(CARRILES_CARRERA).toBe(FINALISTAS);
  });

  it("con ocho premios o menos la carrera encaja como siempre; con nueve o más, no, y dice por qué", () => {
    for (const n of [12, 20, 60, 200]) {
      for (const premios of [undefined, 1, 4, 8]) expect(carrera(n, premios).fits, `${n} personas, ${premios} premios`).toBe(true);
      for (const premios of [9, 12, 32, 50, MAX_WINNERS]) {
        const r = carrera(n, premios);
        expect(r.fits, `${n} personas, ${premios} premios`).toBe(false);
        expect(r.note).toBe("rec.race.premios");
        expect(r.args).toEqual([n, premios, 8]);
      }
    }
    // Y la nota dice los números, en español y en inglés.
    expect((T.es["rec.race.premios"] as (...a: number[]) => string)(20, 9, 8)).toContain("9 premios");
    expect((T.en["rec.race.premios"] as (...a: number[]) => string)(20, 9, 8)).toContain("9 prizes");
  });

  it("los premios no cambian a ningún otro juego, y la carrera queda entre los que no encajan", () => {
    for (const g of SELECTOR) {
      if (g === "race") continue;
      expect(recomendar(20, 9).games.find((r) => r.game === g)?.fits, g).toBe(recomendar(20).games.find((r) => r.game === g)?.fits);
    }
    const orden = recomendar(20, 9).games;
    expect(orden.indexOf(orden.find((r) => r.game === "race") as Recomendacion)).toBeGreaterThanOrEqual(orden.filter((r) => r.fits !== false).length);
  });

  it("con nueve premios o más no queda elegida la carrera, ni de siempre ni de siguiente", () => {
    for (const n of [8, 9, 12, 20, 30]) {
      expect(juegoPorDefecto(n, 9), `${n} personas`).not.toBe("race");
      for (const actual of SELECTOR) expect(juegoSiguiente(n, actual, 9), `${n} personas, después de ${actual}`).not.toBe("race");
    }
    // Con uno, como siempre.
    expect(juegoPorDefecto(20)).toBe("race");
    expect(juegoPorDefecto(20, 8)).toBe("race");
  });
});

describe("el sapo y los premios: cada premio es un agujero de la final", () => {
  const sapo = (n: number, premios?: number): Recomendacion => recomendar(n, premios).games.find((r) => r.game === "sapo") as Recomendacion;

  it("los agujeros de acá son los del sapo (este módulo no puede importar su medida: viaja con la portada)", () => {
    expect(AGUJEROS_SAPO).toBe(SAPO_MAX);
  });

  it("hasta doce premios el sapo encaja como siempre; con trece o más, no, y dice por qué", () => {
    for (const n of [12, 20, 40]) {
      for (const premios of [undefined, 1, 3, 12]) expect(sapo(n, premios).fits, `${n} personas, ${premios} premios`).toBe(true);
      for (const premios of [13, 20, 32, 40]) {
        if (premios > n) continue;
        const r = sapo(n, premios);
        expect(r.fits, `${n} personas, ${premios} premios`).toBe(false);
        expect(r.note).toBe("rec.sapo.premios");
        expect(r.args).toEqual([n, premios, 12]);
      }
    }
    expect((T.es["rec.sapo.premios"] as (...a: number[]) => string)(20, 13, 12)).toBe("Con 13 premios no entra: la mesa del sapo tiene 12 agujeros.");
    expect((T.en["rec.sapo.premios"] as (...a: number[]) => string)(20, 13, 12)).toContain("13 prizes");
  });

  it("con trece premios o más no queda elegido el sapo, ni de siempre ni de siguiente", () => {
    for (const n of [13, 20, 30, 40]) {
      expect(juegoPorDefecto(n, 13), `${n} personas`).not.toBe("sapo");
      for (const actual of SELECTOR) expect(juegoSiguiente(n, actual, 13), `${n} personas, después de ${actual}`).not.toBe("sapo");
    }
  });
});

describe("muchos ganadores: hasta cien, con los juegos que los cuentan", () => {
  it("cabenLosPremios: la carrera hasta ocho, el sapo hasta doce, Bolillas hasta once, el resto cualquier cantidad", () => {
    expect(cabenLosPremios("race", 8)).toBe(true);
    expect(cabenLosPremios("race", 9)).toBe(false);
    expect(cabenLosPremios("sapo", 12)).toBe(true);
    expect(cabenLosPremios("sapo", 13)).toBe(false);
    expect(cabenLosPremios("bolillas", 11)).toBe(true);
    expect(cabenLosPremios("bolillas", 12)).toBe(false);
    for (const g of SELECTOR) {
      if (g === "race" || g === "sapo" || g === "bolillas") continue;
      expect(cabenLosPremios(g, MAX_WINNERS), g).toBe(true);
    }
  });

  it("Bolillas con doce premios o más no encaja y dice por qué: en el círculo caben once premios y una canica más", () => {
    const bolillas = recomendar(20, 12).games.find((r) => r.game === "bolillas") as Recomendacion;
    expect(bolillas).toMatchObject({ fits: false, note: "rec.bolillas.premios", args: [20, 12, 11] });
    expect((T.es["rec.bolillas.premios"] as (...a: number[]) => string)(20, 12, 11)).toBe("Con 12 premios no entra: en el círculo caben 11 premios y una canica más.");
    expect((T.en["rec.bolillas.premios"] as (...a: number[]) => string)(20, 12, 11)).toContain("12 prizes");
    expect(recomendar(20, 11).games.find((r) => r.game === "bolillas")?.fits).toBe(true);
  });

  it("con 33, 50 y 100 ganadores: la carrera y el sapo salen, y siempre queda algo que encaja", () => {
    for (const [n, premios] of [[33, 33], [50, 33], [60, 50], [100, 50], [100, 100], [150, 100], [200, 100]] as const) {
      const r = recomendar(n, premios).games;
      for (const g of ["race", "sapo", "bolillas"] as const) {
        const x = r.find((y) => y.game === g) as Recomendacion;
        expect(x.fits, `${g}: ${n} personas, ${premios} ganadores`).toBe(false);
      }
      const buenos = r.filter((x) => x.fits === true);
      expect(buenos.length, `${n} personas, ${premios} ganadores`).toBeGreaterThan(0);
      for (const x of buenos) expect(cabenLosPremios(x.game, premios), `${x.game} con ${premios}`).toBe(true);
      // Lo que queda elegido y lo que sigue cuentan todos los premios.
      expect(cabenLosPremios(juegoPorDefecto(n, premios), premios), `por defecto con ${n}/${premios}`).toBe(true);
      for (const actual of SELECTOR) expect(cabenLosPremios(juegoSiguiente(n, actual, premios), premios), `después de ${actual}, ${n}/${premios}`).toBe(true);
    }
  });

  it("si ningún juego encaja con la cantidad de personas, igual no queda uno que no cuente los premios", () => {
    for (const premios of [9, 13, MAX_WINNERS]) expect(cabenLosPremios(juegoPorDefecto(500, premios), premios), `${premios} premios`).toBe(true);
    expect(juegoPorDefecto(500, 1)).toBe(JUEGO_DE_SIEMPRE);
  });

  it("con el máximo de ganadores y todos en la lista (el modo orden), la ruleta sigue siendo una opción", () => {
    const ruleta = recomendar(200, MAX_WINNERS).games.find((r) => r.game === "wheel") as Recomendacion;
    expect(ruleta.fits).not.toBe(false);
  });
});
