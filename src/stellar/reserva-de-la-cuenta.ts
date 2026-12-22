import { type FondosDeLaCuenta, RESERVA_BASE_XLM } from "./chequeo-red";
import type { CuentaEnHorizon } from "./wallet-lite";

/**
 * Los XLM que una cuenta tiene y no puede gastar: su reserva y lo que ofreció en venta. La red rechaza una comisión que deje a
 * la cuenta por debajo de eso, aunque el saldo que se ve alcance. `-1` si la respuesta no se entiende.
 *
 * La reserva son dos reservas base, más una por cada cosa anotada en la cuenta (un activo, una oferta, otra firma), menos lo que
 * paga otra cuenta por ella: https://developers.stellar.org/docs/learn/fundamentals/lumens#minimum-balance
 */
export function reservaDe(c: CuentaEnHorizon): number {
  const enVenta = Number(c.balances?.find((b) => b.asset_type === "native")?.selling_liabilities ?? 0);
  const reservas = 2 + Number(c.subentry_count) + Number(c.num_sponsoring ?? 0) - Number(c.num_sponsored ?? 0);
  const total = (reservas * RESERVA_BASE_XLM) / 2 + enVenta;
  return Number.isFinite(total) && total >= 0 ? total : -1;
}

/**
 * El saldo y la reserva de una cuenta, de una sola lectura (`leer`, `xlmBalance` de `wallet-lite.ts`): con dos, una operación en el
 * medio mezclaba el saldo de antes con la reserva de después. Una cuenta que todavía no existe no trae reserva: queda en `-1`.
 */
export async function fondosDeLaCuenta(direccion: string, leer: (g: string, alLeer: (c: CuentaEnHorizon) => void) => Promise<number>): Promise<FondosDeLaCuenta> {
  let reserva = -1;
  const saldo = await leer(direccion, (c) => {
    reserva = reservaDe(c);
  });
  return { saldo, reserva };
}
