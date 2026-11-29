import { describe, expect, it } from "vitest";
import { noEntroNiVaAEntrar } from "./vencimiento";

const VENCE = 1_800_000_030;
/** Un RPC que guarda una semana de ledgers. */
const SEMANA = VENCE - 7 * 86_400;

describe("si una transacción que la red no encuentra ya no entró ni va a entrar", () => {
  it("pasado su vencimiento y con el RPC guardando los ledgers en que pudo entrar, no entró", () => {
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: VENCE + 10, oldestLedgerCloseTime: SEMANA }, VENCE)).toBe(true);
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: String(VENCE + 10), oldestLedgerCloseTime: String(SEMANA) }, VENCE)).toBe(true);
  });

  it("antes de su vencimiento todavía puede entrar", () => {
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: VENCE - 10, oldestLedgerCloseTime: SEMANA }, VENCE)).toBe(false);
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: VENCE, oldestLedgerCloseTime: SEMANA }, VENCE)).toBe(false);
  });

  it("si el RPC ya olvidó los ledgers en que pudo entrar, no se sabe", () => {
    // Se vuelve meses después: el ledger más viejo que guarda es posterior al vencimiento.
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: VENCE + 9_000_000, oldestLedgerCloseTime: VENCE + 8_000_000 }, VENCE)).toBe(false);
    // El más viejo cae dentro de la vida del sobre: pudo entrar antes de esa hora.
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: VENCE + 100, oldestLedgerCloseTime: VENCE - 20 }, VENCE)).toBe(false);
  });

  it("sin la hora del ledger más viejo, o con una hora ilegible, no se sabe", () => {
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: VENCE + 10 }, VENCE)).toBe(false);
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", latestLedgerCloseTime: VENCE + 10, oldestLedgerCloseTime: "" }, VENCE)).toBe(false);
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", oldestLedgerCloseTime: SEMANA }, VENCE)).toBe(false);
  });

  it("una que entró o falló no es de esta regla, y un vencimiento sin dato tampoco", () => {
    const red = { latestLedgerCloseTime: VENCE + 10, oldestLedgerCloseTime: SEMANA };
    expect(noEntroNiVaAEntrar({ status: "SUCCESS", ...red }, VENCE)).toBe(false);
    expect(noEntroNiVaAEntrar({ status: "FAILED", ...red }, VENCE)).toBe(false);
    expect(noEntroNiVaAEntrar({ ...red }, VENCE)).toBe(false);
    expect(noEntroNiVaAEntrar({ status: "NOT_FOUND", ...red }, 0)).toBe(false);
  });
});
