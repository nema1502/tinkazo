import { describe, expect, it } from "vitest";
import { utcDays, monthlySealers, roomMetrics, sponsorMetrics, type Usage } from "./metricas-diarias";

const date = "2025-01-01";
const zero = { complete: true, count: 0 };
const missing = "sin dato";
const seal: Usage = { method: "seal", state: "ok", refunded: false, internal: false, key: false };

describe("Días UTC, incluidos los dos extremos", () => {
  it("pasa por el día bisiesto aunque falten cifras", () => {
    const rows = [...utcDays("2024-02-28", "2024-03-01")].map(day =>
      roomMetrics(day, day === "2024-02-29" ? { registered: zero } : {}));
    expect(rows.map(row => [row.day, row.registered])).toEqual([
      ["2024-02-28", missing], ["2024-02-29", 0], ["2024-03-01", missing],
    ]);
  });

  it.each([
    ["2025-02-29", "2025-03-01"], ["2024-02-29", "2024-04-31"],
    ["2024-01-02", "2024-01-01"], ["2024-1-01", "2024-01-01"],
    ["0000-01-01", "2024-01-01"], ["2024-01-01", "2024-01-01T00:00Z"],
  ])("rechaza %s a %s sin producir días", (from, to) => {
    expect(() => [...utcDays(from, to)]).toThrow(RangeError);
  });
});

describe("Cifras de la sala y el portero", () => {
  it("no confunde lo parcial o perdido con un cero medido", () => {
    expect(roomMetrics(date, { created: zero, drawn: { complete: false, count: 2 } })).toEqual({
      day: date, created: 0, drawn: missing, registered: missing,
    });
    expect(sponsorMetrics(date, { official: zero, redeemed: { ...zero, count: 3 } })).toMatchObject({
      newAccounts: missing, official: 0, redeemed: 3, seals: missing, draws: missing,
    });
    expect(sponsorMetrics(date, { newAccounts: zero, usage: { complete: true, rows: [] } })).toMatchObject({
      newAccounts: 0, seals: 0, draws: 0,
    });
    expect(sponsorMetrics(date, { usage: { complete: false, rows: [seal] } })).toMatchObject({
      seals: missing, internalSeals: missing, keyDraws: missing,
    });
  });

  it("solo cuenta confirmaciones sin devolución y no duplica el cruce", () => {
    const rows: Usage[] = [
      seal, { ...seal, internal: true }, { ...seal, internal: true, key: true },
      { ...seal, method: "draw", key: true }, { ...seal, method: "draw", internal: true },
      { ...seal, state: "fallo" }, { ...seal, state: "devuelto" }, { ...seal, refunded: true },
      { ...seal, state: "enviado" }, { ...seal, method: "draw", state: "reservado" },
    ];
    expect(sponsorMetrics(date, { usage: { complete: true, rows } })).toMatchObject({
      seals: 3, internalSeals: 2, keySeals: 1, internalKeySeals: 1,
      draws: 2, internalDraws: 1, keyDraws: 1, internalKeyDraws: 0,
    });
  });

  it("lee el agregado del mes por separado, nunca suma las distintas de cada día", () => {
    const one = { ...zero, count: 1 };
    const days = [...utcDays("2025-12-30", "2025-12-31")].map(day => sponsorMetrics(day, { distinctSealers: one }));
    expect(days.map(row => row.distinctSealers)).toEqual([1, 1]);
    expect(monthlySealers("2025-12-01", one)).toEqual({ monthStart: "2025-12-01", distinctSealers: 1 });
    expect(monthlySealers("2025-12-01").distinctSealers).toBe(missing);
    expect(() => monthlySealers("2025-12-02", one)).toThrow(RangeError);
  });

  it("no propaga campos ajenos ni valores que no sean fechas, cantidades o sin dato", () => {
    const extra = { ...zero, extra: "descartar" };
    const input = { registered: extra, official: extra, extra: "descartar" };
    for (const row of [roomMetrics(date, input), sponsorMetrics(date, input)]) {
      expect(Object.values(row)).toContain(date);
      expect(Object.values(row).every(value => value === date || value === 0 || value === missing)).toBe(true);
      expect(row).not.toHaveProperty("extra");
    }
    for (const count of [-1, 1.1, NaN, Infinity, 2 ** 53, "3" as unknown as number]) {
      expect(roomMetrics(date, { created: { ...zero, count } }).created).toBe(missing);
    }
  });
});
