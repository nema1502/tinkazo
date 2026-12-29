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

  it("el orden es por los bytes del nombre, también con un emoji, y las chances van por número", () => {
    const { lines } = preparePeople(["🎈 Fiesta", "Ａna Paz", "Zoe Ríos", { name: "Beto Rojas", entries: 10 }]);
    expect(lines).toEqual([...Array.from({ length: 10 }, (_, k) => `Beto Rojas (${k + 1}/10)`), "Zoe Ríos", "Ａna Paz", "🎈 Fiesta"]);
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
      [["Ana Quispe", null, "7"], "name-too-short", [2, 3]],
      // Un número no es un nombre corto: hay que pasarlo como texto.
      [["Ana Quispe", null, 7], "option-invalid", [3]],
      [["Ana Quispe", "x".repeat(121)], "name-too-long", [2]],
      [["Ana Quispe", "Beto (1/2)"], "name-reserved", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: 11 }], "entries-invalid", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: 0 }], "entries-invalid", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: 1.5 }], "entries-invalid", [2]],
      [["Beto Rojas", { name: "Ana Quispe", entries: "3" }], "entries-invalid", [2]],
      [["María Paz", "Beto Rojas", "maria  paz"], "name-repeated", [3]],
      // Casi siempre es otra forma de decir entries, y se sellaba con una sola participación.
      [["Beto Rojas", { name: "Ana Quispe", chances: 3 }], "option-unknown", [2]],
      [[{ name: "Ana Quispe", entries: 2, entrys: 3 }, "Beto Rojas"], "option-unknown", [1]],
      [["Beto Rojas", { "Ana Quispe": 3 }, ["Nora Paz", 2]], "option-unknown", [2, 3]],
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

  it("un signo de más no mete dos veces a la misma persona, y si no está claro se dice", () => {
    for (const otra of ["Ana  Quispe.", "ana-quispe", "\u{1F389} Ana Quispe", "Ana Quispe\u02bc"]) {
      expect(error(["Ana Quispe", "Beto Rojas", otra]), otra).toMatchObject({ code: "name-repeated", details: { positions: [3] } });
      expect(preparePeople(["Ana Quispe", "Beto Rojas", otra], "once").people, otra).toHaveLength(2);
    }
    for (const otra of ["Ana Quispe\u2122", "An\u1d43 Quispe\u00b9", "Ana Quispe \u30c4"]) {
      for (const como of ["error", "once", "add"] as const) expect(error(["Beto Rojas", otra, "Ana Quispe"], como), otra).toMatchObject({ code: "name-repeated", details: { positions: [3] } });
    }
    // Quienes de verdad son otras personas entran todas.
    const todas = ["Ana \u674e", "Ana \u738b", "Beto\u00b9", "Beto\u00b2", "1-12", "11-2", "a.b@example.org", "ab@example.org"];
    expect(preparePeople(todas).people).toHaveLength(todas.length);
  });

  it("un valor mal escrito en repeated se dice: antes valía como once y se sellaba con otras chances", () => {
    const people = [{ name: "Ana Quispe", entries: 2 }, "Beto Rojas", { name: "ana quispe", entries: 3 }];
    for (const mal of ["sum", "Add", "onse", "", null, true]) {
      expect(error(people, mal as never), String(mal)).toMatchObject({ code: "option-invalid", message: expect.stringContaining("repeated") });
      // También si no hay nadie repetido: es el mismo programa, y mañana la lista trae uno.
      expect(error(["Ana Quispe", "Beto Rojas"], mal as never).code, String(mal)).toBe("option-invalid");
    }
  });
});
