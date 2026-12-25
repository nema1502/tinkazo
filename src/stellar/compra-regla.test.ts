import { Account, Asset, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { cantidadConMisDolares, cantidadesConMisDolares, moverConMisDolares } from "./compra-config";
import { armarLaCompra } from "./compra-envio";
import { USDC_MAINNET } from "./pagos";
import { leerPagoArmado, motivoContraLaCompra } from "./pagos-regla";

/** La regla de la compra con Mis dólares y lo que arma la página: un pago a la cuenta de cobros, con la nota y el monto de la orden. */

const P = Keypair.random().publicKey();
const COBROS = Keypair.random().publicKey();
const OTRA = Keypair.random().publicKey();
const NOTA = "tk:o:7KQ2M9XA";
const usdc = new Asset(USDC_MAINNET.code, USDC_MAINNET.issuer);
const PEDIDO = { cuenta: P, destino: COBROS, monto: "2.45", nota: NOTA, cobros: COBROS };
const ahora = (): number => Math.floor(Date.now() / 1000);
type Op = ReturnType<typeof Operation.payment>;

const pago = (o: { a?: string; monto?: string; activo?: Asset; source?: string } = {}): Op =>
  Operation.payment({ destination: o.a ?? COBROS, asset: o.activo ?? usdc, amount: o.monto ?? "2.4500000", ...(o.source ? { source: o.source } : {}) });
function tx(ops: Op[] = [pago()], o: { nota?: Memo; de?: string; vida?: number; red?: string } = {}): string {
  const b = new TransactionBuilder(new Account(o.de ?? P, "10"), { fee: "1000", networkPassphrase: o.red ?? Networks.PUBLIC });
  for (const op of ops) b.addOperation(op);
  return b.addMemo(o.nota ?? Memo.text(NOTA)).setTimeout(o.vida ?? 240).build().toXDR();
}
const mira = async (xdr: string, pedido = PEDIDO): Promise<string | null> => motivoContraLaCompra(await leerPagoArmado(xdr, Networks.PUBLIC), pedido, { ahora: ahora() });

describe("motivoContraLaCompra", () => {
  it("deja pasar el pago exacto de la orden", async () => {
    expect(await mira(tx())).toBeNull();
  });

  it("no deja pasar nada más", async () => {
    expect(await mira(tx([pago({ a: OTRA })]))).toBe("otro destino");
    expect(await mira(tx([pago({ monto: "2.4500001" })]))).toBe("otro monto");
    expect(await mira(tx([pago({ monto: "2.4400000" })]))).toBe("otro monto");
    expect(await mira(tx([pago({ activo: Asset.native() })]))).toBe("otro activo");
    expect(await mira(tx([pago({ activo: new Asset("USDC", OTRA) })]))).toBe("otro activo");
    expect(await mira(tx([pago({ source: OTRA })]))).toBe("origen en la operación");
    expect(await mira(tx([pago(), pago({ a: OTRA })]))).toBe("operaciones de más");
    expect(await mira(tx(undefined, { de: OTRA }))).toBe("otra cuenta");
    expect(await mira(tx(undefined, { vida: 900 }))).toBe("vence tarde");
    expect(await mira(tx(undefined, { nota: Memo.none() }))).toBe("otra nota");
    expect(await mira(tx(undefined, { nota: Memo.text("tk:o:7KQ2M9XB") }))).toBe("otra nota");
    expect(await mira(tx(undefined, { nota: Memo.id("123") }))).toBe("otra nota");
    expect(motivoContraLaCompra(null, PEDIDO, { ahora: ahora() })).toBe("no se lee");
  });

  it("una orden que no va a la cuenta de cobros, o que no tiene forma de orden, no es un pedido", async () => {
    const x = tx([pago({ a: OTRA })]);
    expect(await mira(x, { ...PEDIDO, destino: OTRA })).toBe("pedido");
    for (const mal of [{ nota: "tk:premio:1:0" }, { nota: "tk:o:7kq2m9xa" }, { nota: `${NOTA}A` }, { nota: "" }, { monto: "0" }, { monto: "-1" }, { monto: "2,45" }, { cuenta: COBROS }, { cobros: "" }]) {
      expect(await mira(tx(), { ...PEDIDO, ...mal }), JSON.stringify(mal)).toBe("pedido");
    }
  });
});

describe("armarLaCompra", () => {
  const cuenta = async () => ({ secuencia: "10", saldos: [], xlm: null, xlmComprometido: null, subentradas: null, patrocinando: null, patrocinadas: null });
  const conSaldo = (saldo: string) => ({ saldo: async () => ({ tipo: "saldo" as const, saldo }), cuenta });
  const ORDEN = { destino: COBROS, usdc: "2.45", nota: NOTA };

  it("lo que arma pasa la regla, con lo justo en la cuenta", async () => {
    const r = await armarLaCompra(P, ORDEN, conSaldo("2.4500000"));
    if (!r.ok) throw new Error(r.motivo);
    expect(await mira(r.xdr)).toBeNull();
  });

  it("si no alcanza dice cuánto falta, y sin la moneda o sin la cuenta falta todo", async () => {
    expect(await armarLaCompra(P, ORDEN, conSaldo("1.0000000"))).toEqual({ ok: false, motivo: "sin-saldo", falta: "1.4500000" });
    expect(await armarLaCompra(P, ORDEN, { saldo: async () => ({ tipo: "sin-linea" }), cuenta })).toEqual({ ok: false, motivo: "sin-saldo", falta: "2.4500000" });
    expect(await armarLaCompra(P, ORDEN, { saldo: async () => ({ tipo: "sin-cuenta" }), cuenta: async () => "no-existe" })).toEqual({ ok: false, motivo: "sin-saldo", falta: "2.4500000" });
  });

  it("sin poder leer no arma nada, y nunca lanza", async () => {
    expect(await armarLaCompra(P, ORDEN, { saldo: async () => ({ tipo: "sin-red" }), cuenta })).toEqual({ ok: false, motivo: "sin-red" });
    expect(await armarLaCompra(P, ORDEN, { saldo: vi.fn().mockRejectedValue(new Error("corte")), cuenta })).toEqual({ ok: false, motivo: "sin-red" });
    expect(await armarLaCompra("no", ORDEN, conSaldo("9.0000000"))).toEqual({ ok: false, motivo: "orden" });
  });
});

describe("cuántos se compran así", () => {
  it("desde 5 hasta el tope del servidor", () => {
    const u = { minimo: 1, maximo: 50, paso: 1 };
    const l = cantidadesConMisDolares(u);
    expect([l[0], l[l.length - 1]]).toEqual([5, 50]);
    expect(cantidadConMisDolares(u, null)).toBe(5);
    expect(cantidadConMisDolares(u, 4)).toBe(5);
    expect(cantidadConMisDolares(u, 9)).toBe(9);
    expect(moverConMisDolares(u, 5, -1)).toBe(5);
    expect(moverConMisDolares(u, 5, 1)).toBe(6);
    expect(moverConMisDolares(u, 50, 1)).toBe(50);
  });

  it("si el servidor no vende tantos juntos, así no se compra", () => {
    expect(cantidadConMisDolares({ minimo: 1, maximo: 4, paso: 1 }, null)).toBeNull();
    expect(cantidadConMisDolares({ minimo: 2, maximo: 10, paso: 4 }, null)).toBe(6);
  });
});
