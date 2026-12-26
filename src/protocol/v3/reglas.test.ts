import { sha256 } from "@noble/hashes/sha2.js";
import { describe, expect, it } from "vitest";
import { applyRule, peopleByLine, ruleProblem, ruleWords, splitGroup, unreservedGroups, wholeOrderWords, type Outcome, type Rule } from "./reglas";
import { fullOrder } from "./seleccion";

const names = (o: Outcome): string[] => o.assigned.map((a) => a.person);
const pick = (places: number): Rule => ({ name: "pick", places });

describe("el grupo de una persona y sus participaciones", () => {
  it("el grupo va antes de «(k/m)», que es lo último del renglón", () => {
    expect(peopleByLine(["0417 [hermanos] (2/3)"])).toEqual(["0417 [hermanos]"]);
    expect(splitGroup("0417 [hermanos]")).toEqual({ base: "0417", group: "hermanos" });
    // Al revés no es una participación: serían tres personas distintas.
    expect(peopleByLine(["0417 (2/3) [hermanos]"])).toEqual(["0417 (2/3) [hermanos]"]);
  });
  it.each(["0417", "0417[a]", "[a]", " [a]", "0417 []", "0417 [ a]", "0417 [a]]", "0417 [a] x"])("«%s» no lleva grupo", (p) => {
    expect(splitGroup(p)).toBeNull();
  });
  it("con dos, cuenta el último", () => {
    expect(splitGroup("0417 [a] [b]")).toEqual({ base: "0417 [a]", group: "b" });
  });
});

describe("pick: los primeros", () => {
  const lines = ["A (1/3)", "A (2/3)", "A (3/3)", "B", "C", "D"];
  it("quien sale dos veces se saltea y se sigue", () => {
    const o = applyRule(pick(2), lines, [1, 0, 4, 2, 3, 5]);
    expect(names(o)).toEqual(["A", "C"]);
    expect(o).toMatchObject({ waiting: [3, 5], repeated: [0, 2], vacant: 0 });
    expect(o.assigned[0]).toEqual({ line: 1, person: "A", to: null });
  });
  it("a quien no puede lo reemplaza el que sigue, y da igual en qué orden avisaron", () => {
    const order = [1, 0, 4, 2, 3, 5];
    expect(names(applyRule(pick(2), lines, order, ["A"]))).toEqual(["C", "B"]);
    expect(applyRule(pick(2), lines, order, ["A", "C"])).toEqual(applyRule(pick(2), lines, order, ["C", "A"]));
  });
  it("si no alcanza la gente, dice cuántos lugares quedaron vacíos", () => {
    expect(applyRule(pick(3), lines, [1, 0, 4, 2, 3, 5], ["A", "B"])).toMatchObject({ vacant: 1, waiting: [] });
  });
  it("no lee un orden a medias, repetido o de otra lista, ni a alguien que no está", () => {
    for (const order of [[0, 1, 2], [0, 0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 0.5]]) expect(() => applyRule(pick(1), lines, order)).toThrow(RangeError);
    expect(() => applyRule(pick(1), lines, [0, 1, 2, 3, 4, 5], ["Z"])).toThrow(/no está/);
  });
});

describe("split: todos, por turno", () => {
  const rooms: Rule = { name: "split", into: ["Sala 1", "Sala 2", "Sala 3"] };
  it("cada persona va a una sola sala y ninguna tiene más de una de diferencia", () => {
    const lines = [...Array.from({ length: 10 }, (_, i) => `A (${i + 1}/10)`), ..."BCDEFGH"];
    const o = applyRule(rooms, lines, fullOrder(new Uint8Array(32).fill(1), new Uint8Array(32).fill(2), lines.length));
    expect(new Set(names(o)).size).toBe(8);
    const sizes = ["Sala 1", "Sala 2", "Sala 3"].map((r) => o.assigned.filter((a) => a.to === r).length);
    expect(sizes).toEqual([3, 3, 2]);
    expect(o.repeated).toHaveLength(9);
  });
  it("si alguien no puede, nadie cambia de sala", () => {
    const lines = ["A", "B", "C", "D"];
    const all = applyRule(rooms, lines, [3, 1, 0, 2]);
    expect(applyRule(rooms, lines, [3, 1, 0, 2], ["B"]).assigned).toEqual(all.assigned.filter((a) => a.person !== "B"));
  });
});

describe("seats: lugares con prioridad por grupo", () => {
  const lines = ["1 [h] (1/2)", "1 [h] (2/2)", "2 [h]", "3 [h]", "4", "5", "6 [z]"];
  const rule: Rule = { name: "seats", places: 4, reserved: [{ group: "h", places: 2 }, { group: "z", places: 1 }] };
  it("primero las reservas y después el resto, en el orden en que salieron", () => {
    const o = applyRule(rule, lines, [4, 5, 1, 0, 3, 2, 6]);
    expect(o.assigned.map((a) => [a.person, a.to])).toEqual([["4", null], ["1 [h]", "h"], ["3 [h]", "h"], ["6 [z]", "z"]]);
    expect(o).toMatchObject({ waiting: [5, 2], repeated: [0], vacant: 0 });
  });
  it("quien no entra por su reserva compite por el resto", () => {
    const o = applyRule({ ...rule, places: 5 }, lines, [1, 3, 2, 4, 5, 6, 0]);
    expect(o.assigned.map((a) => [a.person, a.to])).toEqual([["1 [h]", "h"], ["3 [h]", "h"], ["2 [h]", null], ["4", null], ["6 [z]", "z"]]);
  });
  it("una reserva que sobra pasa al resto, y al que no puede lo reemplaza el que sigue de su grupo", () => {
    expect(applyRule(rule, lines, [4, 5, 1, 0, 3, 2, 6], ["6 [z]"]).assigned.map((a) => a.person)).toEqual(["4", "5", "1 [h]", "3 [h]"]);
    expect(applyRule(rule, lines, [4, 5, 1, 0, 3, 2, 6], ["1 [h]"]).assigned.map((a) => [a.person, a.to])).toEqual([["4", null], ["3 [h]", "h"], ["2 [h]", "h"], ["6 [z]", "z"]]);
  });
  it("las palabras dicen lo que pasa: el reservado pasa al del grupo que ya tenía lugar, y el suyo, al que sigue del orden", () => {
    const rule: Rule = { name: "seats", places: 2, reserved: [{ group: "h", places: 1 }] };
    const lines = ["1 [h]", "2 [h]", "3", "4 [h]"];
    expect(applyRule(rule, lines, [0, 1, 2, 3]).assigned.map((a) => [a.person, a.to])).toEqual([["1 [h]", "h"], ["2 [h]", null]]);
    // Entra el 3, que no tiene grupo, con el 4 del grupo todavía en espera.
    expect(applyRule(rule, lines, [0, 1, 2, 3], ["1 [h]"])).toMatchObject({ assigned: [{ person: "2 [h]", to: "h" }, { person: "3", to: null }], waiting: [3] });
    expect(ruleWords(rule, "es")).toContain("Un lugar reservado pasa al que sigue de su grupo, aunque ya tenga uno del resto. Un lugar del resto que queda libre pasa al que sigue del orden, tenga grupo o no.");
    expect(ruleWords(rule, "en")).toContain("A reserved place passes to the next one of that group, even if they already have one of the rest.");
  });
  it("nadie pierde su lugar porque otro no pueda", () => {
    for (let i = 0; i < 300; i++) {
      const order = fullOrder(sha256(Uint8Array.of(i & 255, i >> 8)), new Uint8Array(32), lines.length);
      const before = names(applyRule(rule, lines, order));
      for (const out of before) {
        const after = names(applyRule(rule, lines, order, [out]));
        expect(before.filter((p) => p !== out && !after.includes(p))).toEqual([]);
      }
    }
  });
});

describe("una regla que no vale para esa lista", () => {
  const lines = ["1 [h] (1/2)", "1 [h] (2/2)", "2", "3"];
  const seats = (places: number, ...reserved: [string, number][]): Rule => ({ name: "seats", places, reserved: reserved.map(([group, n]) => ({ group, places: n })) });
  it.each<[string, Rule, string]>([
    ["cero lugares", pick(0), "bad-places"],
    ["medio lugar", pick(1.5), "bad-places"],
    ["cuatro lugares para tres personas con cuatro renglones", pick(4), "more-places-than-people"],
    ["una sola sala", { name: "split", into: ["Sala 1"] }, "bad-rooms"],
    ["dos salas con el mismo nombre", { name: "split", into: ["Sala 1", "Sala 1"] }, "bad-rooms"],
    ["una sala con una coma, que en las palabras se leería como dos", { name: "split", into: ["Sala 1, Sala 2", "Sala 3"] }, "bad-rooms"],
    ["más salas que personas", { name: "split", into: ["1", "2", "3", "4"] }, "more-places-than-people"],
    ["sin ninguna reserva", seats(2), "bad-reserves"],
    ["el mismo grupo dos veces", seats(2, ["h", 1], ["h", 1]), "bad-reserves"],
    ["más reservas que lugares", seats(2, ["h", 3]), "bad-reserves"],
    ["un grupo que ningún renglón podría tener", seats(2, ["h]", 1]), "bad-reserves"],
    ["un grupo mal escrito, que nadie tiene", seats(2, ["H", 1]), "group-not-on-the-list"],
  ])("%s", (_, rule, problem) => {
    expect(ruleProblem(rule, lines)).toBe(problem);
  });
  it("nadie está en dos grupos cuando el grupo decide. En las otras reglas los corchetes son parte del nombre", () => {
    const twice = ["1 [a]", "1 [b]", "2"];
    expect(ruleProblem(seats(1, ["a", 1]), twice)).toBe("person-in-two-groups");
    expect(ruleProblem(seats(1, ["a", 1]), ["1", "1 [a]", "2"])).toBe("person-in-two-groups");
    expect(ruleProblem(pick(1), twice)).toBeNull();
  });
});

/** Lo que se ve igual es lo mismo para quien lo lee, también si los bytes son otros: `❤` y `❤` con su forma de emoji. */
describe("dos nombres que se ven iguales no valen como distintos", () => {
  const [heart, emoji] = ["❤", "❤\ufe0f"];
  const seats = (...reserved: string[]): Rule => ({ name: "seats", places: 2, reserved: reserved.map((group) => ({ group, places: 1 })) });
  it("dos salas", () => {
    expect(ruleProblem({ name: "split", into: [`Sala ${heart}`, `Sala ${emoji}`] }, ["1", "2", "3"])).toBe("bad-rooms");
    expect(ruleProblem({ name: "split", into: [`Sala ${emoji}`, "Sala 2"] }, ["1", "2", "3"])).toBeNull();
  });
  it("dos reservas, dos grupos de la lista, o una reserva y un grupo", () => {
    expect(ruleProblem(seats(heart, emoji), [`1 [${heart}]`, `2 [${emoji}]`, "3"])).toBe("bad-reserves");
    expect(ruleProblem(seats("h"), ["1 [h]", `2 [${heart}]`, `3 [${emoji}]`])).toBe("bad-group-on-the-list");
    expect(ruleProblem(seats(heart), [`1 [${heart}]`, `2 [${emoji}]`, "3"])).toBe("bad-group-on-the-list");
    expect(ruleProblem(seats(heart), [`1 [${emoji}]`, "2", "3"])).toBe("bad-group-on-the-list");
    expect(ruleProblem(seats(emoji), [`1 [${emoji}]`, `2 [${emoji}]`, "3"])).toBeNull();
  });
  it("una persona en dos grupos, o con grupo y sin grupo", () => {
    expect(ruleProblem(seats("h"), ["José [h]", "José\u200d [z]", "3"])).toBe("person-in-two-groups");
    expect(ruleProblem(seats("h"), ["José [h]", "José\u200d", "3"])).toBe("person-in-two-groups");
  });
});

describe("en seats los corchetes deciden, y uno mal escrito no pasa", () => {
  const rule: Rule = { name: "seats", places: 1, reserved: [{ group: "h", places: 1 }] };
  it.each(["2[h]", "2 [h ]", "2 [ h]", "2  [h]", "2 [h", "2 h]", "2 [a] [h]", "2 [[h]]", "2 []", "2 [h] x"])("«%s»", (bad) => {
    expect(ruleProblem(rule, ["1 [h]", bad, "3"])).toBe("bad-group-on-the-list");
    expect(ruleProblem(pick(1), ["1 [h]", bad, "3"])).toBeNull();
  });
  it("la misma persona no entra dos veces por escribirla distinto", () => {
    for (const other of ["1[h]", "1  [h]", "1 [z] [h]"]) expect(ruleProblem(rule, ["1 [h]", other, "3"]), other).toBe("bad-group-on-the-list");
    expect(ruleProblem(rule, ["1 [h]", "1 [z]", "3"])).toBe("person-in-two-groups");
  });
  it("dice qué grupos de la lista no tienen reserva", () => {
    const lines = ["1 [h]", "2 [H] (1/2)", "2 [H] (2/2)", "3 [z]", "4"];
    expect(unreservedGroups(rule, lines)).toEqual(["H", "z"]);
    expect(unreservedGroups(pick(1), lines)).toEqual([]);
  });
});

describe("la regla con palabras", () => {
  it("en los dos idiomas, sin punto y coma, y el inglés en ASCII", () => {
    const rules: Rule[] = [pick(1), pick(3), { name: "split", into: ["1", "2"] }, { name: "seats", places: 4, reserved: [{ group: "h", places: 2 }] }];
    for (const r of rules) {
      expect(ruleWords(r, "es")).not.toMatch(/[;«»·—→]/);
      expect(ruleWords(r, "en")).toMatch(/^[\x20-\x3a\x3c-\x7e]+$/);
    }
    expect(wholeOrderWords("es")).not.toMatch(/[;«»·—→]/);
    expect(wholeOrderWords("en")).toMatch(/^[\x20-\x3a\x3c-\x7e]+$/);
    expect(ruleWords(pick(3), "es")).toBe("Salen los primeros 3 del orden. Si alguien no puede, entra el que sigue.");
  });
});

/**
 * Veinte mil sorteos simulados de cada regla, con semillas fijas: la prueba da siempre lo mismo. Lo que le toca a cada persona sale
 * de otra cuenta, hecha aparte, y el margen es de 4,5 desvíos.
 */
describe("a cada persona le toca lo que le toca", () => {
  const DRAWS = 20_000;
  const text = new TextEncoder();
  const orders = (lines: number, tag: string): number[][] =>
    Array.from({ length: DRAWS }, (_, i) => fullOrder(sha256(text.encode(`semilla ${i}`)), sha256(text.encode(tag)), lines));
  const near = (times: number, chance: number): void => {
    const margin = 4.5 * Math.sqrt(DRAWS * chance * (1 - chance));
    expect(Math.abs(times - DRAWS * chance), `${times} de ${DRAWS}, y le tocaba ${chance}`).toBeLessThanOrEqual(margin);
  };

  it("pick: con más participaciones sale más, en la medida justa", () => {
    const chances: { readonly [p: string]: number } = { A: 3, B: 2, C: 1, D: 1, E: 1 };
    const lines = Object.entries(chances).flatMap(([p, n]) => (n === 1 ? [p] : Array.from({ length: n }, (_, k) => `${p} (${k + 1}/${n})`)));
    // Se saca de a una persona, con peso según lo que tiene, y no vuelve.
    const inOf = (who: string, left: readonly string[], places: number): number => {
      if (places === 0) return 0;
      const all = left.reduce((n, p) => n + (chances[p] as number), 0);
      return left.reduce((sum, p) => sum + ((chances[p] as number) / all) * (p === who ? 1 : inOf(who, left.filter((x) => x !== p), places - 1)), 0);
    };
    const times = new Map<string, number>();
    for (const order of orders(lines.length, "pick")) for (const p of names(applyRule(pick(2), lines, order))) times.set(p, (times.get(p) ?? 0) + 1);
    for (const p of Object.keys(chances)) near(times.get(p) ?? 0, inOf(p, Object.keys(chances), 2));
  });

  it("split: cada persona cae en cada sala según cuántos entran", () => {
    const lines = [..."ABCDEFG"];
    const into = ["x", "y", "z"];
    const times = new Map<string, number>();
    for (const order of orders(lines.length, "split")) for (const a of applyRule({ name: "split", into }, lines, order).assigned) times.set(a.person + a.to, (times.get(a.person + a.to) ?? 0) + 1);
    for (const p of lines) for (const [r, size] of [["x", 3], ["y", 2], ["z", 2]] as const) near(times.get(p + r) ?? 0, size / 7);
  });

  /** Con participaciones distintas las salas no son parejas, y a cuál se cae más depende de todos: las palabras no nombran ninguna. */
  it.each([
    { A: 3, B: 1, C: 1, D: 1 },
    { A: 3, B: 3, C: 1 },
  ])("split: con participaciones distintas la chance de cada sala es la justa, y las palabras no dicen de más (%j)", (chances) => {
    const has = new Map(Object.entries(chances));
    const lines = [...has].flatMap(([p, n]) => (n === 1 ? [p] : Array.from({ length: n }, (_, k) => `${p} (${k + 1}/${n})`)));
    // Se saca de a una persona, con peso según lo que tiene. A la primera sala van la primera, la tercera y así.
    const inFirst = (who: string, left: readonly string[], turn = 0): number => {
      const all = left.reduce((n, p) => n + (has.get(p) ?? 0), 0);
      return left.reduce((sum, p) => sum + ((has.get(p) ?? 0) / all) * (p === who ? Number(turn % 2 === 0) : inFirst(who, left.filter((x) => x !== p), turn + 1)), 0);
    };
    const rule: Rule = { name: "split", into: ["x", "y"] };
    const times = new Map<string, number>();
    let before = 0;
    for (const order of orders(lines.length, "split con participaciones")) {
      const { assigned } = applyRule(rule, lines, order);
      for (const a of assigned) if (a.to === "x") times.set(a.person, (times.get(a.person) ?? 0) + 1);
      if (assigned.findIndex((a) => a.person === "A") < assigned.findIndex((a) => a.person === "C")) before++;
    }
    for (const p of has.keys()) near(times.get(p) ?? 0, inFirst(p, [...has.keys()]));
    // Lo que las palabras afirman siempre: quien tiene más suele salir antes.
    near(before, 3 / 4);
    // Y lo que no pueden afirmar: en la segunda lista, quien tiene una sola cae en la primera sala más que quien tiene tres.
    expect(inFirst("C", [...has.keys()]) > inFirst("A", [...has.keys()])).toBe(chances.B === 3);
    expect(ruleWords(rule, "es")).toBe("Todos se reparten por turno, siguiendo el orden, entre: x, y. Quien tiene más participaciones suele salir antes en el orden, y por eso la chance de cada lugar puede no ser igual para todos. Si alguien no puede, nadie cambia de lugar.");
    expect(ruleWords(rule, "en")).toBe("Everyone is shared out in turn, following the order, among: x, y. Someone with more entries usually comes up earlier in the order, so the chance of each place may not be the same for everyone. If someone cannot, nobody changes place.");
  });

  it("seats: el grupo con reserva tiene la ventaja que dicen las bases y ninguna más", () => {
    const lines = ["1 [h]", "2 [h]", "3 [h]", "4", "5", "6", "7"];
    const rule: Rule = { name: "seats", places: 3, reserved: [{ group: "h", places: 1 }] };
    // Los 5.040 órdenes posibles, uno por uno: entra el primero del grupo, y después los dos que salieron antes entre los demás.
    const all = (left: readonly string[]): string[][] => (left.length === 0 ? [[]] : left.flatMap((p) => all(left.filter((x) => x !== p)).map((rest) => [p, ...rest])));
    const every = all(lines);
    const inOf = (who: string): number => {
      const times = every.filter((order) => {
        const kept = order.find((p) => p.endsWith("[h]")) as string;
        return who === kept || order.filter((p) => p !== kept).slice(0, 2).includes(who);
      }).length;
      return times / every.length;
    };
    const times = new Map<string, number>();
    for (const order of orders(lines.length, "seats")) for (const p of names(applyRule(rule, lines, order))) times.set(p, (times.get(p) ?? 0) + 1);
    for (const p of lines) near(times.get(p) ?? 0, inOf(p));
    expect(inOf("1 [h]")).toBeGreaterThan(3 / 7);
  });
});
