import { expect, it } from "vitest";
import { SELECTOR, recomendar } from "../../../src/ui/recomendar";
import { preparePeople } from "./people";
import { listGames, recommendGames, reviewDraw } from "./offline";

const what = "Taller";
const people = ["Lía", "東京", "LÍA"];

it("usa las filas originales sin devolver datos personales", () => {
  const result = reviewDraw({ what, people, winners: 1 });
  expect(result.errors).toEqual([{ code: "name-repeated", positions: [3] }]);
  expect(JSON.stringify(result)).not.toContain("LÍA");
  for (const repeated of ["once", "add"] as const) {
    const list = preparePeople(people, repeated);
    expect(reviewDraw({ what, people, winners: 1, repeated })).toMatchObject({
      people: list.people.length, entries: list.lines.length, places: 1,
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
  expect(recommendGames({ entries: 8, order: true })).toContainEqual(expect.objectContaining({ id: "sapo", status: "incompatible" }));
});
