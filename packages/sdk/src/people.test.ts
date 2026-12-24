import { describe, expect, it } from "vitest";
import { canonicalList } from "../../../src/protocol/canonical";
import { TinkazoError } from "./errors";
import { MAX_LIST, preparePeople } from "./people";
import type { People } from "./types";

const error = (people: unknown, repeated?: "error" | "once" | "add"): TinkazoError => {
  try {
    preparePeople(people as People, repeated);
  } catch (e) {
    return e as TinkazoError;
  }
  throw new Error("tenía que fallar");
};

describe("la lista que se sella", () => {
  it("da siempre la misma huella con la misma gente, llegue en el orden que llegue", () => {
    const a = preparePeople(["Beto Rojas", { name: "Ana Quispe", entries: 2 }, "Nora Paz"]);
    const b = preparePeople(["Nora Paz", "Beto Rojas", { name: "Ana Quispe", entries: 2 }]);
    expect(a.hashHex).toBe(b.hashHex);
    expect(a.lines).toEqual(["Ana Quispe (1/2)", "Ana Quispe (2/2)", "Beto Rojas", "Nora Paz"]);
  });

  it("la misma gente con las tildes escritas de otra forma da la misma huella", () => {
    const gente = ["María Peña", "Sebastián Núñez", "Ana Quispe"];
    const partida = gente.map((n) => n.normalize("NFD"));
    expect(partida).not.toEqual(gente);
    expect(preparePeople(partida).hashHex).toBe(preparePeople(gente).hashHex);
    expect(preparePeople(partida).lines).toContain("María Peña");
    // Un carácter que no se ve entre la letra y su tilde tampoco la vuelve otra.
    expect(preparePeople(["Mari\u200b\u0301a Peña", ...gente.slice(1)]).hashHex).toBe(preparePeople(gente).hashHex);
  });

  it("lo que se sella ya es canónico: una coma o un salto de línea no parten un nombre", () => {
    const { lines } = preparePeople(["Quispe, Ana", "  Beto\n Rojas ", "Nora\u200bPaz"]);
    expect(lines).toEqual(["Beto Rojas", "NoraPaz", "Quispe Ana"]);
    expect(canonicalList(lines.join("\n"))).toEqual(lines);
  });

  it("dice qué está mal, dónde y qué hacer, y nunca nombra a nadie", () => {
    const casos: [unknown, string, unknown][] = [
      [[], "list-empty", undefined],
      [["Ana Quispe"], "list-too-small", undefined],
      ["Ana, Beto", "option-invalid", undefined],
      [["Ana Quispe", "B"], "name-too-short", [2]],
      [["Ana Quispe", null, 7], "name-too-short", [2, 3]],
      [["Ana Quispe", "x".repeat(121)], "name-too-long", [2]],
      [["Ana Quispe", "Beto (1/2)"], "name-reserved", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: 11 }], "entries-invalid", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: 0 }], "entries-invalid", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: 1.5 }], "entries-invalid", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: "3" }], "entries-invalid", [2]],
      [["María Paz", "Beto Rojas", "maria  paz"], "name-repeated", [3]],
    ];
    for (const [people, code, positions] of casos) {
      const e = error(people);
      expect(e.code).toBe(code);
      expect(e.fix.length).toBeGreaterThan(10);
      if (positions) expect(e.details.positions).toEqual(positions);
      expect(`${e.message} ${e.fix} ${JSON.stringify(e.details)}`).not.toMatch(/quispe|rojas|paz/i);
    }
    expect(error(Array.from({ length: MAX_LIST + 1 }, (_, i) => `Persona ${i}`)).code).toBe("list-too-big");
  });

  it("con un nombre escrito de dos formas la huella no depende de cuál llegó primero", () => {
    const people = [{ name: "José Paz", entries: 2 }, "Ana Quispe", { name: "jose paz", entries: 3 }, { name: "JOSÉ PAZ", entries: 1 }];
    const vueltas = [people, [...people].reverse(), [people[2]!, people[0]!, people[3]!, people[1]!]];
    for (const como of ["once", "add"] as const) expect(new Set(vueltas.map((v) => preparePeople(v, como).hashHex)).size, como).toBe(1);
  });

  it("un repetido entra una vez, o suma sus participaciones, según se pida", () => {
    const people = [{ name: "Ana Quispe", entries: 2 }, "Beto Rojas", { name: "ana quispe", entries: 3 }];
    expect(preparePeople(people, "once").people).toEqual([{ name: "Ana Quispe", entries: 2 }, { name: "Beto Rojas", entries: 1 }]);
    expect(preparePeople(people, "add").people).toEqual([{ name: "Ana Quispe", entries: 5 }, { name: "Beto Rojas", entries: 1 }]);
    expect(error([{ name: "Ana Quispe", entries: 8 }, "Beto Rojas", { name: "Ana Quispe", entries: 8 }], "add").code).toBe("entries-invalid");
  });
});
