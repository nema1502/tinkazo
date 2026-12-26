// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
// @ts-expect-error es un guion de node, sin tipos
import { ataqueMs, colaDeBordonasMs, cuerpoDelGolpe, loQueDistingue } from "../../scripts/lib/ritmos-medidas.mjs";
import type { TimbreDePercusion } from "../sonidos/carrera";
import { RITMOS } from "./elegidos";
import { partituraDe } from "./partitura";
import { TABLAS } from "./tablas";
import { onda, queSuena, respira, salaDeTambores, TIMBRES } from "./tambores";

/** Cómo suena cada tambor, medido sin parlante: el peso del bombo, las bordonas de la caja y que ningún golpe sea igual al anterior. */
const TODOS = Object.keys(TIMBRES) as TimbreDePercusion[];
const cuatro = [0, 1, 2, 3];

describe("el bombo", () => {
  it.each(cuatro)("variante %d: tiene peso, se siente en un parlante chico y pega enseguida", (v) => {
    const { sr, muestras } = onda("bombo", 48000, 0, v), { grave, cuerpo } = cuerpoDelGolpe(muestras, sr);
    expect(grave).toBeGreaterThan(0.45);
    expect(cuerpo).toBeGreaterThan(0.22);
    expect(ataqueMs(muestras, sr)).toBeLessThan(8);
  });
  it("suena igual a 44.100 que a 48.000: se calcula una sola vez para todos los aparatos", () => {
    expect(onda("bombo", 44100, 0, 1)).toEqual(onda("bombo", 48000, 0, 1));
  });
});

describe("la caja", () => {
  it("las bordonas quedan sonando entre 120 y 160 ms, y en el golpe fantasma la mitad", () => {
    for (const v of cuatro) {
      for (const capa of [1, 2]) {
        const { sr, muestras } = onda("redoble", 48000, capa, v), cola = colaDeBordonasMs(muestras, sr);
        expect(cola, `capa ${capa}, variante ${v}`).toBeGreaterThanOrEqual(120);
        expect(cola, `capa ${capa}, variante ${v}`).toBeLessThanOrEqual(160);
      }
      const { sr, muestras } = onda("redoble", 48000, 0, v);
      expect(colaDeBordonasMs(muestras, sr)).toBeLessThan(90);
    }
  });
  it("un redoble son rebotes, y no el mismo golpe otra vez", () => {
    const { sr, muestras } = onda("redoble", 48000, 3, 0), nivel = (desde: number): number => Math.sqrt(muestras.slice(Math.round(desde * sr), Math.round((desde + 0.012) * sr)).reduce((s, v) => s + v * v, 0));
    // Después de cada rebote suena más que justo antes.
    for (const t of [0.043, 0.08]) expect(nivel(t + 0.002)).toBeGreaterThan(1.25 * nivel(t - 0.016));
  });
});

describe("ningún golpe es igual al anterior", () => {
  it.each(TODOS)("%s: sus variantes se distinguen", (de) => {
    const { variantes, capas = 1 } = TIMBRES[de];
    expect(variantes).toBeGreaterThanOrEqual(3);
    for (let c = 0; c < capas; c++) for (let v = 0; v < variantes; v++) expect(loQueDistingue(onda(de, 48000, c, v).muestras, onda(de, 48000, c, (v + 1) % variantes).muestras), `capa ${c}, variante ${v}`).toBeGreaterThan(-30);
  });

  it.each(RITMOS)("%s: dos golpes seguidos de una misma fila nunca son la misma variante", (r) => {
    const antes = new Map<string, { lugar: number; variante: number }>();
    let mirados = 0;
    for (const { golpe: g } of partituraDe(TABLAS[r], 5, 40, () => 0.9)) {
      if (g.k !== "percusion" || TABLAS[r].filas.filter((f) => f.voz === g.de).length !== 1 || g.de === "cascabel") continue;
      const { variante } = queSuena(g.de, g.v, g.lugar, g.rebota), a = antes.get(g.de);
      if (a) {
        expect(g.lugar, g.de).toBe(a.lugar + 1);
        expect(variante, `${g.de} ${g.lugar}`).not.toBe(a.variante);
        mirados++;
      }
      antes.set(g.de, { lugar: g.lugar!, variante });
    }
    expect(mirados).toBeGreaterThan(30);
  });

  it("la fuerza abre el sonido además de subirlo, y en la caja cambia de golpe", () => {
    for (const de of TODOS) {
      const flojo = queSuena(de, 0.3, 4), fuerte = queSuena(de, 1, 4);
      expect(fuerte.brillo).toBeGreaterThan(1.9 * flojo.brillo);
      expect(fuerte.vol).toBeGreaterThan(2 * flojo.vol);
    }
    expect([0.3, 0.7, 1].map((v) => queSuena("redoble", v).capa)).toEqual([0, 1, 2]);
    expect(queSuena("redoble", 0.7, 0, true).capa).toBe(3);
  });

  it("cada instrumento cae unos milisegundos corrido, siempre los mismos, y nadie se va del pulso", () => {
    for (const voz of ["bombo", "bajo", "redoble", "palmas", "guira", "cama"]) for (let l = 0; l < 200; l++) {
      expect(respira(voz, l)).toBe(respira(voz, l));
      expect(respira(voz, l)).toBeGreaterThan(0);
      expect(respira(voz, l)).toBeLessThan(0.015);
    }
    expect(new Set(cuatro.map((l) => respira("bombo", l))).size).toBe(4);
  });
});

describe("cuánto cuesta", () => {
  it("calcular la percusión entera es poco, y ocupa poca memoria", () => {
    const antes = performance.now();
    let bytes = 0;
    for (const de of TODOS) for (let c = 0; c < (TIMBRES[de].capas ?? 1); c++) for (let v = 0; v < TIMBRES[de].variantes; v++) {
      const { muestras } = onda(de, 48000, c, v);
      bytes += muestras.byteLength;
      expect(muestras.every(Number.isFinite), de).toBe(true);
      expect(Math.max(...muestras.map(Math.abs))).toBeCloseTo(1, 5);
      // Termina en cero: no hace clic.
      expect(Math.abs(muestras.at(-1)!)).toBeLessThan(1e-3);
    }
    expect(performance.now() - antes).toBeLessThan(6000);
    expect(bytes).toBeLessThan(3_000_000);
  });
  it("la sala es corta, tiene energía uno y es distinta de cada lado", () => {
    const [a, b] = [salaDeTambores(48000, 0), salaDeTambores(48000, 1)];
    expect(a.length / 48000).toBeLessThan(0.3);
    expect(a.reduce((s, v) => s + v * v, 0)).toBeCloseTo(1, 4);
    expect(loQueDistingue(a, b)).toBeGreaterThan(-6);
  });
});
