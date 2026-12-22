import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareEvents, compareLists, compareVectors } from "./comparar-vectores-v3.mjs";

const vectors = JSON.parse(readFileSync("docs/vectors-v3.json", "utf8"));
const copy = (x) => JSON.parse(JSON.stringify(x));
const event = vectors.events.find((e) => e.name === "two-batches-absent-in-tap-order");
/** El evento con un cambio, y lo que dice la comparación. */
const after = (change, options) => {
  const e = copy(event);
  change(e);
  return compareEvents(event, e, options).problems;
};
const drawn = (e) => e.steps.find((s) => s.expect.selected);

describe("el freno de los casos del protocolo v3", () => {
  it("los mismos casos no mueven nada", () => {
    const r = compareVectors(vectors, copy(vectors));
    expect(r.problems).toEqual([]);
    expect(r.passed).toBeGreaterThan(200);
  });

  it("nota un elegido, una ronda, una huella, una cantidad o una semilla que se movió", () => {
    const moves = [
      (e) => drawn(e).expect.selected.reverse(),
      (e) => drawn(e).expect.round++,
      (e) => (drawn(e).expect.commitment = "00".repeat(32)),
      (e) => drawn(e).expect.count++,
      (e) => (drawn(e).randomness = "00".repeat(32)),
    ];
    for (const move of moves) expect(after(move).length, String(move)).toBeGreaterThan(0);
  });

  it("nota un paso que pasaba y ya no, y un evento que falta", () => {
    expect(after((e) => (drawn(e).expect = { error: "BadArguments", code: 21 }))).toHaveLength(1);
    expect(compareLists([event], []).problems).toEqual([`falta ${event.name}`]);
  });

  it("no mira la forma de los argumentos, ni los pasos que ya fallaban", () => {
    expect(
      after((e) => {
        for (const s of e.steps) if (s.close) s.close.opened_at = 7;
        for (const s of e.steps) if (s.seal) s.seal.program = "11".repeat(32);
        e.steps.push({ close: { by: "x", time: 1, batches: 0, absent: [] }, expect: { error: "NotFound", code: 1 } });
      }),
    ).toEqual([]);
  });

  it("con otra cuenta, los elegidos se mueven y lo demás no", () => {
    const options = { chosenMoves: true };
    expect(after((e) => drawn(e).expect.selected.reverse(), options)).toEqual([]);
    expect(after((e) => drawn(e).expect.selected.pop(), options)).toHaveLength(1);
    expect(after((e) => drawn(e).expect.round++, options)).toHaveLength(1);
  });
});
