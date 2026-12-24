import { sha256 } from "@noble/hashes/sha2.js";
import { describe, expect, it } from "vitest";
import vectors from "../../../docs/vectors.json";
import { hexToBytes } from "../../../src/protocol/quicknet";
import { select } from "../../../src/protocol/select";
import { TinkazoError } from "./errors";
import { preparePeople } from "./people";
import { applyRule, endsLikeRule, makeRule, placesFor, readRule } from "./rule";

const base = { alternates: 0, order: false, sameCanWinTwice: false, maxPlaces: 32, language: "en" as const };

describe("cuántos lugares se piden", () => {
  it("una participación por persona: los de siempre, sin escribir ninguna regla", () => {
    expect(makeRule({ ...base, entries: [1, 1, 1, 1], winners: 3 })).toEqual({ winners: 3, alternates: 0, places: 3, note: "" });
  });

  it("con varias participaciones, uno solo o con repetición: nunca más lugares que personas anunciadas", () => {
    expect(placesFor([3, 1, 1, 5], 3)).toBe(9);
    expect(makeRule({ ...base, entries: [3, 1, 1, 5], winners: 1 })).toEqual({ winners: 1, alternates: 0, places: 1, note: "" });
    expect(makeRule({ ...base, entries: [3, 1, 1, 5], winners: 3, sameCanWinTwice: true })).toEqual({ winners: 3, alternates: 0, places: 3, note: "" });
    // La página que abre el comprobante nombra una persona por lugar: con lugares de más, mostraría ganar a quien no ganó.
    for (const op of [{ winners: 3 }, { winners: 1, alternates: 1 }, { winners: 4, order: true }]) {
      expect(() => makeRule({ ...base, entries: [3, 1, 1, 5], ...op }), JSON.stringify(op)).toThrow(TinkazoError);
    }
    expect(makeRule({ ...base, entries: [1, 1, 1], winners: 3, order: true }).places).toBe(3);
  });

  it("la regla se lee del texto sellado, en los dos idiomas y con uno o con varios", () => {
    for (const language of ["es", "en"] as const) {
      for (const [winners, alternates] of [[1, 1], [1, 3], [3, 1], [3, 2]] as const) {
        const rule = makeRule({ ...base, entries: [1, 1, 1, 1, 1, 1], winners, alternates, language });
        const meta = `Dos poleras${rule.note}`;
        expect(readRule(meta, rule.places), meta).toEqual({ what: "Dos poleras", winners, alternates, distinct: true });
        // Sin comillas, sin punto y coma y, en inglés, solo con letras de siempre.
        expect(rule.note).not.toMatch(/[;«»·—→]/);
        if (language === "en") expect(rule.note).toMatch(/^[\x20-\x7e]*$/);
      }
    }
    expect(readRule("Tres entradas (para dos)", 3)).toEqual({ what: "Tres entradas (para dos)", winners: 3, alternates: 0, distinct: false });
    // Una regla que no reparte justo lo que se sorteó no es una regla: ese texto lo escribió una persona.
    for (const [meta, places] of [["X (the first 9 different people win)", 3], ["X (the first 2 different people win)", 5], ["Dos vales (gana la primera persona)", 2], ["X (gana la primera persona, la siguiente es suplente)", 5]] as const) {
      expect(readRule(meta, places), meta).toEqual({ what: meta, winners: places, alternates: 0, distinct: false });
    }
    expect(["X (gana la primera persona)", "X (the first 7 different people win, the next 2 are alternates)", "X (para dos)"].map(endsLikeRule)).toEqual([true, true, false]);
  });

  it("un nombre que termina en (1/2) se dice entero si la lista no es un reparto", () => {
    const gana = (lines: string[]): string[] => applyRule(lines, [0, 1], readRule("X", 2)).winners;
    expect(gana(["Mesa 4 (1/2)", "Mesa 4 (1/3)", "Nora"])).toEqual(["Mesa 4 (1/2)", "Mesa 4 (1/3)"]);
    expect(gana(["Ana (1/2)", "Ana (2/2)", "Nora"])).toEqual(["Ana", "Ana"]);
  });

  it("avisa cuando no entra, y cuando se piden más personas de las que hay", () => {
    const code = (op: Partial<Parameters<typeof makeRule>[0]>): string => {
      try {
        makeRule({ ...base, entries: [1, 1, 1], winners: 1, ...op });
        return "bien";
      } catch (e) {
        return (e as TinkazoError).code;
      }
    };
    expect(code({ winners: 4 })).toBe("winners-invalid");
    expect(code({ winners: 2, alternates: 2 })).toBe("winners-invalid");
    expect(code({ entries: Array(20).fill(10), winners: 5 })).toBe("option-invalid");
    expect(code({ entries: Array(20).fill(10), winners: 33, sameCanWinTwice: true })).toBe("too-many-places");
    expect(code({ entries: Array(40).fill(1), winners: 33 })).toBe("too-many-places");
    expect(code({ entries: [2, 1], winners: 3, sameCanWinTwice: true })).toBe("bien");
    expect(code({ winners: 2, alternates: 1, sameCanWinTwice: true })).toBe("option-invalid");
  });
});

describe("más participaciones, más chances, y nadie gana dos veces", () => {
  it("elige lo mismo que los vectores del protocolo", () => {
    const randomness = hexToBytes(vectors.quicknet.randomness);
    for (const c of vectors.cases) {
      const selected = select(randomness, hexToBytes(vectors.list_hash), vectors.count, c.k);
      expect(applyRule(vectors.list, selected, readRule("X", c.k)).winners).toEqual(c.winners.map((i) => vectors.list[i]));
    }
  });

  /** La chance exacta de estar entre los primeros `k`, sacando de a una persona según sus participaciones. */
  function chances(entries: readonly number[], k: number): number[] {
    const out = entries.map(() => 0);
    const seguir = (afuera: ReadonlySet<number>, p: number, faltan: number): void => {
      if (!faltan) return;
      const total = entries.reduce((s, n, i) => (afuera.has(i) ? s : s + n), 0);
      entries.forEach((n, i) => {
        if (afuera.has(i)) return;
        const q = (p * n) / total;
        out[i]! += q;
        seguir(new Set([...afuera, i]), q, faltan - 1);
      });
    };
    seguir(new Set(), 1, k);
    return out;
  }

  it("en 20.000 sorteos cada quien sale lo que le toca, con su margen", () => {
    const entries = [1, 1, 2, 3, 5, 10];
    const people = entries.map((n, i) => ({ name: `Persona ${i + 1}`, entries: n }));
    const { lines, hash } = preparePeople(people);
    const total = entries.reduce((a, b) => a + b, 0);
    const N = 20_000;
    for (const winners of [1, 3]) {
      const places = placesFor(entries, winners);
      const read = { winners, alternates: 0, distinct: true };
      const primero = new Map<string, number>();
      const gano = new Map<string, number>();
      for (let i = 0; i < N; i++) {
        const semilla = sha256(new TextEncoder().encode(`sorteo ${winners} ${i}`));
        const { winners: quienes } = applyRule(lines, select(semilla, hash, lines.length, places), read);
        expect(quienes.length === winners && new Set(quienes).size === winners).toBe(true);
        primero.set(quienes[0]!, (primero.get(quienes[0]!) ?? 0) + 1);
        for (const q of quienes) gano.set(q, (gano.get(q) ?? 0) + 1);
      }
      const exactas = chances(entries, winners);
      entries.forEach((n, i) => {
        for (const [visto, p] of [[primero.get(`Persona ${i + 1}`) ?? 0, n / total], [gano.get(`Persona ${i + 1}`) ?? 0, exactas[i]!]] as const) {
          // Cuatro desvíos y medio: con sorteos justos, pasarse es una en cien mil.
          const margen = 4.5 * Math.sqrt((p * (1 - p)) / N) + 1e-9;
          expect(Math.abs(visto / N - p), `Persona ${i + 1}, ${winners} ganan`).toBeLessThan(margen);
        }
      });
    }
  });
});
