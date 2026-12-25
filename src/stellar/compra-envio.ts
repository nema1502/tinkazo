import type { OrdenDePago } from "./alta-api";
import { passphraseDe } from "./oficiales";
import { USDC_MAINNET, esDireccionG, stroopsDe } from "./pagos";
import { COMISION_POR_OPERACION, VIDA_DEL_PAGO_S } from "./pagos-regla";
import { type SaldoDeDolares, alcanza, faltaPara, leerSaldoDeDolares } from "./saldo-dolares";
import { type LecturaDeCuenta, mirarCuenta } from "./usdc-cuenta";

/**
 * Armar la compra de una orden con Mis dólares: un solo pago a la cuenta de cobros, por el monto de la orden y con su nota. No firma ni
 * manda nada: lo armado pasa después por su regla (`motivoContraLaCompra`) y lo firma la cuenta (`comprar` de `wallet-pollar.ts`).
 */

export type CompraArmada =
  | { ok: true; xdr: string }
  /** `falta`, con siete decimales: lo que no alcanza ahora. */
  | { ok: false; motivo: "sin-saldo"; falta: string }
  | { ok: false; motivo: "sin-red" | "orden" };

export interface LecturasDeLaCompra {
  saldo?: (cuenta: string) => Promise<SaldoDeDolares>;
  cuenta?: (cuenta: string) => Promise<LecturaDeCuenta>;
}

/** Los siete decimales de un monto del servidor. */
const siete = (m: string): string => {
  const [e = "0", d = ""] = m.split(".");
  return `${e}.${d.padEnd(7, "0")}`;
};

/** Lo que se puede usar para pagar: `null` si no se pudo leer. Sin cuenta o sin la moneda todavía, no hay nada. */
export const loQueTiene = (s: SaldoDeDolares): string | null => (s.tipo === "saldo" ? s.saldo : s.tipo === "sin-red" ? null : "0.0000000");

/** Mira la cuenta que paga y arma la compra si alcanza. Nunca lanza. */
export async function armarLaCompra(cuenta: string, orden: Pick<OrdenDePago, "destino" | "usdc" | "nota">, l: LecturasDeLaCompra = {}): Promise<CompraArmada> {
  try {
    if (!esDireccionG(cuenta) || !esDireccionG(orden.destino) || cuenta === orden.destino || stroopsDe(orden.usdc) <= 0n) return { ok: false, motivo: "orden" };
    const [saldo, leida] = await Promise.all([(l.saldo ?? leerSaldoDeDolares)(cuenta), (l.cuenta ?? ((c: string) => mirarCuenta("mainnet", c)))(cuenta)]);
    const tiene = loQueTiene(saldo);
    if (tiene === null || leida === "sin-red") return { ok: false, motivo: "sin-red" };
    if (leida === "no-existe" || !alcanza(tiene, orden.usdc)) return { ok: false, motivo: "sin-saldo", falta: faltaPara(leida === "no-existe" ? "0" : tiene, orden.usdc) };
    const { Account, Asset, Memo, Operation, TransactionBuilder } = await import("@stellar/stellar-sdk");
    const tx = new TransactionBuilder(new Account(cuenta, leida.secuencia), { fee: COMISION_POR_OPERACION.toString(), networkPassphrase: passphraseDe("mainnet") })
      .addOperation(Operation.payment({ destination: orden.destino, asset: new Asset(USDC_MAINNET.code, USDC_MAINNET.issuer), amount: siete(orden.usdc) }))
      .addMemo(Memo.text(orden.nota))
      .setTimeout(VIDA_DEL_PAGO_S)
      .build();
    return { ok: true, xdr: tx.toXDR() };
  } catch {
    return { ok: false, motivo: "sin-red" };
  }
}
