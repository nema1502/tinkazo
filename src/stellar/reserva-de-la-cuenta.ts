import { senalConPlazo } from "../senal-con-plazo";
import { RESERVA_BASE_XLM } from "./chequeo-red";
import { HORIZON_URLS, network } from "./config";

/**
 * Los XLM que una cuenta tiene y no puede gastar: su reserva y lo que ofreció en venta. La red rechaza una comisión que deje a
 * la cuenta por debajo de eso, aunque el saldo que se ve alcance. `-1` si no se sabe.
 *
 * La reserva son dos reservas base, más una por cada cosa anotada en la cuenta (un activo, una oferta, otra firma), menos lo que
 * paga otra cuenta por ella: https://developers.stellar.org/docs/learn/fundamentals/lumens#minimum-balance
 */
export async function reservaDeLaCuenta(direccion: string): Promise<number> {
  try {
    const res = await fetch(`${HORIZON_URLS[network.name]}/accounts/${encodeURIComponent(direccion)}`, { signal: senalConPlazo(12_000) });
    // Todavía no existe: va a necesitar la de una cuenta nueva.
    if (res.status === 404) return RESERVA_BASE_XLM;
    if (!res.ok) return -1;
    const c = (await res.json()) as {
      subentry_count?: number;
      num_sponsoring?: number;
      num_sponsored?: number;
      balances?: { asset_type?: string; selling_liabilities?: string }[];
    };
    const enVenta = Number(c.balances?.find((b) => b.asset_type === "native")?.selling_liabilities ?? 0);
    const reservas = 2 + Number(c.subentry_count) + Number(c.num_sponsoring ?? 0) - Number(c.num_sponsored ?? 0);
    const total = (reservas * RESERVA_BASE_XLM) / 2 + enVenta;
    return Number.isFinite(total) && total >= 0 ? total : -1;
  } catch {
    return -1;
  }
}
