import type { RespuestaCruda } from "./cobro";
import { VIDA_DEL_SOBRE_S } from "./transacciones";

/** Lo que la hora de cierre de un ledger puede ir adelantada, en segundos. */
export const MARGEN_DE_HORA_S = 60;

/** Una hora en segundos, como la da el RPC (número o texto de dígitos), o `NaN` si no hay una legible. */
function hora(x: unknown): number {
  if (typeof x === "number") return Number.isFinite(x) ? x : Number.NaN;
  if (typeof x === "string" && /^\d+$/.test(x)) return Number(x);
  return Number.NaN;
}

/**
 * Si una transacción que la red no encuentra ya no entró ni puede entrar. Hacen falta dos cosas: que la red ya haya pasado
 * su vencimiento, y que el RPC todavía guarde todos los ledgers en que pudo entrar. El RPC también contesta que no la
 * encuentra cuando ya olvidó el ledger en que entró: si el más viejo que guarda no es anterior a la vida entera del sobre,
 * o si no dice cuál es, no se sabe y no se da por vencida.
 */
export function noEntroNiVaAEntrar(c: RespuestaCruda, vence: number): boolean {
  if (c.status !== "NOT_FOUND" || !Number.isFinite(vence) || vence <= 0) return false;
  const cierre = hora(c.latestLedgerCloseTime);
  const masViejo = hora(c.oldestLedgerCloseTime);
  if (!Number.isFinite(cierre) || !Number.isFinite(masViejo)) return false;
  return cierre > vence && masViejo < vence - VIDA_DEL_SOBRE_S - MARGEN_DE_HORA_S;
}

/** La red ya pasó el vencimiento sin ver la transacción, pero no se puede saber si entró: el RPC ya no guarda esos ledgers. */
export function vencidaSinSaber(c: RespuestaCruda, vence: number): boolean {
  return c.status === "NOT_FOUND" && hora(c.latestLedgerCloseTime) > vence && !noEntroNiVaAEntrar(c, vence);
}
