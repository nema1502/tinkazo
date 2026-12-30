import { expect, it } from "vitest";
import { SELECTOR, recomendar } from "../../../src/ui/recomendar";
import type { TinkazoError } from "./errors";
import { preparePeople } from "./people";
import { listGames, recommendGames, reviewDraw } from "./offline";

const what = "Taller";
const people = ["Lía", "東京", "LÍA"];

it("usa las filas originales sin devolver datos personales", () => {
  const result = reviewDraw({ what, people, winners: 1 });
  expect(result).toMatchObject({ ok: false, people: null, entries: null, errors: [{ code: "name-repeated", positions: [3] }] });
  expect(JSON.stringify(result)).not.toContain("LÍA");
  for (const repeated of ["once", "add"] as const) {
    const list = preparePeople(people, repeated);
    expect(reviewDraw({ what, people, winners: 1, repeated })).toMatchObject({
      ok: true, people: list.people.length, entries: list.lines.length, places: 1,
      warnings: [{ code: "name-repeated", positions: [3] }], errors: [],
    });
  }
});

it("informa distintos errores juntos y no repite claves desconocidas", () => {
  const input = { what, winners: 1, people: ["A", "B", { name: "Tina", entries: 11 }] };
  expect(reviewDraw(input).errors).toEqual([
    { code: "name-too-short", positions: [1, 2] },
    { code: "entries-invalid", positions: [3] },
  ]);
  const unknown = { ...input, Tina: 1 };
  expect(reviewDraw(unknown).errors).toEqual([{ code: "option-unknown", positions: [] }]);
});

it("con ids y con códigos junta también lo que revisa seal, y el primero es el que daría seal", () => {
  const ids = [{ id: "u1" }, { id: null }, { id: 5 }, { id: "a,b" }, { id: "u1" }, { id: "x".repeat(121) }, { id: "u7", entries: 11 }];
  expect(reviewDraw({ what, people: ids as never, winners: 1 }).errors).toEqual([
    { code: "option-invalid", positions: [2] },
    { code: "option-invalid", positions: [3] },
    { code: "name-too-long", positions: [6] },
    { code: "name-reserved", positions: [4] },
    { code: "entries-invalid", positions: [7] },
    { code: "name-repeated", positions: [5] },
  ]);
  const casos = [
    [{ id: null }, { id: null }], ["Ana", 5], [{ name: "Ana", chances: 2 }, 5], ["Ana (1/3)", "Ana (2/3)"], ["Ana", "Ana"], ["Ana"], [],
    [{ id: "u1" }, { id: "u2 " }], ["Ana", "Ana \ud83c"], ["ana@example.org", "a.na@example.org"],
  ];
  for (const codes of [false, true]) {
    for (const people of casos) {
      let first: unknown;
      try {
        preparePeople(people as never, "error", codes);
      } catch (e) {
        first = e;
      }
      expect(reviewDraw({ what, people: people as never, winners: 1, codes }).errors[0]?.code, JSON.stringify([people, codes])).toBe((first as TinkazoError | undefined)?.code);
    }
  }
  expect(reviewDraw({ what, people: [{ id: "u,1", entries: 3 }, { id: "u2" }], winners: 1, codes: true })).toEqual({ ok: true, people: 2, entries: 4, places: 1, order: false, warnings: [], errors: [] });
  expect(reviewDraw({ what, people: ["Ana", "Beto"], winners: 1, onTickets: () => undefined }).errors).toEqual([{ code: "option-invalid", positions: [] }]);
});

it("reconoce turnos y suma suplentes igual que el sello", () => {
  const input = { what, people: ["Lía", "東京", "Sol"] };
  expect(reviewDraw({ ...input, order: true })).toMatchObject({ places: 3, order: true });
  expect(reviewDraw({ ...input, winners: 1, alternates: 2 })).toMatchObject({ places: 3, order: false });
  expect(reviewDraw({ ...input, order: true, alternates: 1 }).errors[0]?.code).toBe("option-invalid");
});

it("cuenta todas las participaciones y todos los puestos", () => {
  const rows = Array.from({ length: 500 }, (_, i) => ({ name: `Mesa ${i}`, entries: 10 }));
  const draw = { what, people: rows, winners: 32, sameCanWinTwice: true };
  expect(reviewDraw(draw)).toMatchObject({ people: 500, entries: 5000, places: 32 });
  expect(reviewDraw({ ...draw, winners: 33 }).errors[0]?.code).toBe("too-many-places");
  expect(reviewDraw({ ...draw, people: [...rows, "Otra"] }).errors[0]?.code).toBe("list-too-big");
  expect(reviewDraw({ ...draw, alternates: 1 }).errors[0]?.code).toBe("option-invalid");
  expect(reviewDraw({ what, people: rows, order: true }).errors[0]?.code).toBe("option-invalid");
  expect(reviewDraw({ what, people: rows, winners: 1, alternates: 1 }).errors[0]?.code).toBe("option-invalid");
});

it("distingue juegos ocultos, incompatibles y atenuados sin alterar el orden del selector", () => {
  expect(listGames().filter(g => !g.hidden).map(g => g.id)).toEqual(SELECTOR);
  expect(listGames()).toContainEqual({ id: "quien", hidden: true });
  for (const entries of [200, 201, 500]) {
    const wheel = recommendGames({ entries, winners: 1 }).find(game => game.id === "wheel");
    expect(wheel?.status === "incompatible").toBe(entries > 200);
  }
  const games = recommendGames({ entries: 20, winners: 8, alternates: 1 });
  expect(games.map(g => g.id)).toEqual(recomendar(20, 9).games.map(g => g.game));
  expect(games).toContainEqual(expect.objectContaining({ id: "race", status: "incompatible" }));
  expect(games).toContainEqual(expect.objectContaining({ id: "trompo", status: "discouraged" }));
  expect(recommendGames({ entries: 8, order: true })).toContainEqual({ id: "sapo", status: "incompatible", ideal: false, reason: "not-for-turns", limit: null });
  expect(games).toContainEqual({ id: "race", status: "incompatible", ideal: false, reason: "too-many-winners", limit: 8 });
  expect(games).toContainEqual({ id: "trompo", status: "discouraged", ideal: false, reason: "too-many-entries", limit: 14 });
});

it("el motivo de cada juego es el que muestra el selector, y solo lo hay si no va", () => {
  const same: Record<string, string> = { premios: "too-many-winners", turnos: "too-many-turns", largo: "too-many-entries", corto: "too-few-entries", sinTurnos: "not-for-turns" };
  const seen = new Set<string>();
  for (const order of [false, true]) {
    for (const entries of [2, 3, 5, 8, 9, 13, 14, 15, 32, 41, 100, 200, 201, 5000]) {
      for (const places of order ? [entries] : [1, 2, 8, 9, 13, 32]) {
        if (places > Math.min(entries, 32)) continue;
        const games = recommendGames(order ? { entries, order } : { entries, winners: 1, alternates: places - 1 });
        for (const [i, { game, note }] of recomendar(entries, places, order).games.entries()) {
          const { id, status, reason, limit } = games[i]!;
          const where = `${id} ${entries} ${places} ${order}`;
          const bad = status === "incompatible" || status === "discouraged";
          expect(id).toBe(game);
          expect(reason, where).toBe(bad ? same[note!.split(".").at(-1)!] : null);
          if (reason === "too-many-entries") expect(entries, where).toBeGreaterThan(limit!);
          else if (reason === "too-few-entries") expect(entries, where).toBeLessThan(limit!);
          else if (reason === "too-many-winners" || reason === "too-many-turns") expect(places, where).toBeGreaterThan(limit!);
          else expect(limit, where).toBeNull();
          if (reason) seen.add(reason);
        }
      }
    }
  }
  // Hoy ningún juego del selector pide más de dos participaciones, así que "too-few-entries" todavía no sale.
  expect([...seen, "too-few-entries"].sort()).toEqual(Object.values(same).sort());
});
