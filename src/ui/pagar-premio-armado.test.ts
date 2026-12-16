import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { USDC_MAINNET } from "../stellar/pagos";
import { prepararPago } from "../stellar/pagos-envio";
import { leerPagoArmado, motivoContraElPremio } from "../stellar/pagos-regla";
import { type Dependencias, type PedidoDeLaCuenta, type Resultado, pagarUnPremio } from "./pagar-premio";

/**
 * Lo que la cuenta de Google que paga sola manda de verdad por un premio: se arma con el armado del sitio (`prepararPago`, con
 * un Horizon de mentira) y se mira que los dos pagos sumen el total que dice la pantalla, que lo prueba con los mismos premios
 * `pagar-premio-envio.test.ts`, y que lo armado pase la regla con la que la billetera lo aprueba. Va sin navegador simulado,
 * donde el SDK de Stellar no puede armar. Nada se firma ni se manda: la cuenta que paga sola solo guarda lo que se le pasa.
 */

const cuentaNueva = (): string => Keypair.random().publicKey();
const [ORG, GANA, COBROS] = [cuentaNueva(), cuentaNueva(), cuentaNueva()];
/** El costo de cada envío: 0,50, el de la configuración del build y el que exige el servicio de comisiones. */
const COSTO_ENVIO = { stroops: 5_000_000n, destino: COBROS };
const HASH = "ab".repeat(32);
const NOTA = "tk:premio:777:2";

/** Una cuenta de Horizon con la línea del USDC de Circle y este saldo. */
const cuentaConUsdc = (saldo: string): Record<string, unknown> => ({
  sequence: "1000",
  balances: [
    { balance: saldo, limit: "922337203685.4775807", asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: USDC_MAINNET.issuer, is_authorized: true },
    { balance: "10.0000000", asset_type: "native" },
  ],
});

/** Un Horizon que contesta las tres cuentas: la que paga, la de quien ganó y la de cobros. */
function horizon(saldoDeLaQuePaga: string): typeof fetch {
  const cuentas: Record<string, Record<string, unknown>> = {
    [ORG]: cuentaConUsdc(saldoDeLaQuePaga),
    [GANA]: cuentaConUsdc("0.0000000"),
    [COBROS]: cuentaConUsdc("1.5000000"),
  };
  return (async (url: string | URL | Request) => {
    const c = cuentas[decodeURIComponent(String(url).split("/accounts/")[1] ?? "")];
    return c ? new Response(JSON.stringify(c), { status: 200 }) : new Response("{}", { status: 404 });
  }) as typeof fetch;
}

/** Paga un premio de este monto con la cuenta que paga sola: lo que contesta y lo que se le pasó a la cuenta. */
async function pagar(monto: string, saldo: string): Promise<{ r: Resultado; pasado: Array<{ xdr: string; pedido: PedidoDeLaCuenta }> }> {
  const pasado: Array<{ xdr: string; pedido: PedidoDeLaCuenta }> = [];
  const fetch = horizon(saldo);
  const deps: Dependencias = {
    buscar: async () => ({ tipo: "no-hay" }),
    preparar: (d) => prepararPago(d, { fetch }),
    mandar: vi.fn(),
    billetera: {
      direccion: ORG,
      firmaAdentro: true,
      red: async () => null,
      firmar: vi.fn(),
      mandaSola: {
        costo: COSTO_ENVIO,
        saldo: async () => null,
        pagar: async (xdr, pedido) => {
          pasado.push({ xdr, pedido });
          return { estado: "salio", hash: HASH };
        },
      },
    },
  };
  const r = await pagarUnPremio(deps, { red: "mainnet", raffleId: "777", puesto: 2, destino: GANA, activo: USDC_MAINNET, monto, desde: 1_800_000_000 });
  expect(deps.mandar).not.toHaveBeenCalled();
  return { r, pasado };
}

/** Los pagos de lo armado, en stroops y en orden: a quién y cuánto. */
function pagosDe(xdr: string): Array<{ destino: string; stroops: bigint }> {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.PUBLIC);
  if ("innerTransaction" in tx) throw new Error("lo armado no se envuelve");
  return tx.operations.map((op) => {
    if (op.type !== "payment") throw new Error("lo armado lleva solo pagos");
    return { destino: op.destination, stroops: BigInt(op.amount.replace(".", "")) };
  });
}

const ahora = (): number => Math.floor(Date.now() / 1000);

describe("lo que se arma es lo que dijo la pantalla, y la billetera lo aprueba", () => {
  it.each([
    { premio: "40.0000000", entero: 400_000_000n, total: 405_000_000n },
    { premio: "3.0000000", entero: 30_000_000n, total: 35_000_000n },
    { premio: "12.5000000", entero: 125_000_000n, total: 130_000_000n },
  ])("un premio de $premio: el premio entero a quien ganó, el costo a la cuenta de cobros, y entre los dos el total", async ({ premio, entero, total }) => {
    const { r, pasado } = await pagar(premio, "100.0000000");
    expect(r).toEqual({ tipo: "listo", hash: HASH, origen: ORG });
    expect(pasado).toHaveLength(1);
    const { xdr, pedido } = pasado[0] as (typeof pasado)[number];
    expect(pedido).toEqual({ cuenta: ORG, destino: GANA, monto: premio, nota: NOTA });
    const pagos = pagosDe(xdr);
    expect(pagos).toEqual([
      { destino: GANA, stroops: entero },
      { destino: COBROS, stroops: COSTO_ENVIO.stroops },
    ]);
    expect(pagos.reduce((suma, p) => suma + p.stroops, 0n)).toBe(total);
    const leido = await leerPagoArmado(xdr, Networks.PUBLIC);
    expect(motivoContraElPremio(leido, { ...pedido, costo: COSTO_ENVIO }, { ahora: ahora() })).toBeNull();
    // Sin el costo, o con otro, no se aprueba: ni un pago de más ni uno de menos.
    expect(motivoContraElPremio(leido, { ...pedido, costo: null }, { ahora: ahora() })).toBe("operaciones de más");
    expect(motivoContraElPremio(leido, { ...pedido, costo: { ...COSTO_ENVIO, stroops: 10_000_000n } }, { ahora: ahora() })).not.toBeNull();
  });

  it("con el saldo justo para el premio pero no para el costo, no se arma nada ni se le pasa nada a la cuenta", async () => {
    const { r, pasado } = await pagar("40.0000000", "40.0000000");
    expect(r).toEqual({ tipo: "no-se-puede", motivo: "origen-sin-saldo", saldo: "40.0000000" });
    expect(pasado).toEqual([]);
  });
});
