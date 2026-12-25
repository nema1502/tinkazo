import { describe, expect, it } from "vitest";
import { otherSealsAmong } from "./otros-sellos";
import type { ChainRaffle } from "./seals";

const DAY = 86_400;
const T = 1_798_000_000;
const seal = (id: number, sealedAt: number, over: Partial<ChainRaffle> = {}): ChainRaffle => ({
  id: String(id),
  organizer: "GANA",
  listHash: String(id).padStart(64, "0"),
  count: 40,
  numWinners: 1,
  round: 1000 + id,
  sealedAt,
  prize: "",
  drawn: true,
  ...over,
});
const mine = seal(5, T);
const ids = (todos: ChainRaffle[], around: object = { now: T + 3 * DAY }): string[] => otherSealsAmong(mine, { todos, truncated: false }, "mainnet", around).seals.map((s) => s.id);

describe("los otros sellos de la misma cuenta en esos días", () => {
  it("son los de esa cuenta, del más viejo al más nuevo, sin el del comprobante", () => {
    expect(ids([seal(8, T + 60), mine, seal(7, T + 30, { organizer: "GBETO" }), seal(3, T - 3 * DAY), seal(2, T - 3 * DAY - 1), seal(9, T + 3 * DAY), seal(10, T + 3 * DAY + 1)])).toEqual(["3", "8", "9"]);
    expect(ids([seal(2, T - 5 * DAY), mine], { now: T + 9 * DAY, days: 5 })).toEqual(["2"]);
  });

  it("un sello con la misma lista y otra ronda es otro sello", () => {
    expect(ids([mine, { ...mine, id: "6", round: 9 }])).toEqual(["6"]);
  });

  it("dice lo que no pudo mirar", () => {
    const missing = (red: "testnet" | "mainnet", now: number, todos: ChainRaffle[] = [mine], truncated = false): unknown => otherSealsAmong(mine, { todos, truncated }, red, { now }).missing;
    expect(missing("mainnet", T + 3 * DAY)).toEqual([]);
    expect(missing("testnet", T + 3 * DAY)).toEqual([]);
    expect(missing("testnet", T + 3 * DAY + 60)).toEqual(["expired"]);
    expect(missing("mainnet", T + 60)).toEqual(["not-over"]);
    expect(missing("mainnet", T + 3 * DAY, [mine], true)).toEqual(["cut"]);
    // Se cortó, pero ya había pasado esos días.
    expect(missing("mainnet", T + 3 * DAY, [mine, seal(1, T - 4 * DAY)], true)).toEqual([]);
  });
});
