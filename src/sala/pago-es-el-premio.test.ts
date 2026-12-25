import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { USDC_DE_LA_RED } from "../../workers/sala/src/pago-armado";
import { mirarElPago } from "../../workers/sala/src/pago-en-la-red";

/**
 * Un premio anotado como pagado por fuera se da por recibido, y se borra lo de esa persona, solo si la red muestra que ese pago fue el de su
 * premio (issue 848). Con la huella de cualquier otra transacción que haya entrado sigue esperando. Con un nodo de mentira.
 */
const GANO = Keypair.random().publicKey();
const OTRA = Keypair.random().publicKey();
const PAGA = Keypair.random();
const USDC = new Asset("USDC", USDC_DE_LA_RED.mainnet);
const TX = "a1".repeat(32);
const PREMIO = { red: "mainnet", destino: GANO, monto: "50000000" } as const;

function armar(...ops: Parameters<TransactionBuilder["addOperation"]>[0][]): TransactionBuilder {
  const b = new TransactionBuilder(new Account(PAGA.publicKey(), "7"), { fee: "100", networkPassphrase: Networks.PUBLIC }).setTimeout(60);
  for (const op of ops) b.addOperation(op);
  return b;
}
const pago = (destination: string, amount: string, asset = USDC, source?: string) => Operation.payment({ destination, amount, asset, ...(source === undefined ? {} : { source }) });
const mirar = async (envelopeXdr: unknown, premio: Parameters<typeof mirarElPago>[0]["premio"] = PREMIO, status = "SUCCESS") => {
  const nodo = (async () => new Response(JSON.stringify({ result: { status, txHash: TX, envelopeXdr } }))) as typeof fetch;
  return mirarElPago({ tx: TX, limite: null, ...(premio === undefined ? {} : { premio }) }, ["https://nodo.example.org"], 1, nodo);
};

describe("si el pago que entró es el de ese premio", () => {
  it("lo es con el monto entero a esa cuenta, lo haya armado quien lo haya armado", async () => {
    const buenos = {
      solo: armar(pago(GANO, "5")).build().toXDR(),
      "con otras operaciones": armar(Operation.bumpSequence({ bumpTo: "9" }), pago(OTRA, "1"), pago(GANO, "5")).build().toXDR(),
      "en nombre de otra cuenta": armar(pago(GANO, "5", USDC, OTRA)).build().toXDR(),
      envuelto: TransactionBuilder.buildFeeBumpTransaction(PAGA, "500", armar(pago(GANO, "5")).build(), Networks.PUBLIC).toXDR(),
    };
    for (const [cual, xdr] of Object.entries(buenos)) expect((await mirar(xdr)).dijo, cual).toBe("entro");
  });

  it("cualquier otra cosa que haya entrado no dice nada de ese premio", async () => {
    const otros = {
      "a otra cuenta": armar(pago(OTRA, "5")).build().toXDR(),
      "otro monto": armar(pago(GANO, "4.9999999")).build().toXDR(),
      "otra moneda": armar(pago(GANO, "5", Asset.native())).build().toXDR(),
      "de otro emisor": armar(pago(GANO, "5", new Asset("USDC", OTRA))).build().toXDR(),
      "de la misma cuenta": armar(pago(GANO, "5", USDC, GANO)).build().toXDR(),
      "sin ningún pago": armar(Operation.bumpSequence({ bumpTo: "9" })).build().toXDR(),
      "no se lee": "AAAA",
      "el nodo no la trae": undefined,
    };
    for (const [cual, xdr] of Object.entries(otros)) expect(await mirar(xdr), cual).toEqual({ dijo: "no-se-sabe", nodos: ["otro-pago"] });
    const bueno = armar(pago(GANO, "5")).build().toXDR();
    expect((await mirar(bueno, { ...PREMIO, destino: null })).dijo).toBe("no-se-sabe");
    expect((await mirar(bueno, { ...PREMIO, monto: null })).dijo).toBe("no-se-sabe");
  });

  it("de uno que la sala ya leyó antes de que saliera alcanza con que haya entrado, y uno que falló falló igual", async () => {
    const nodo = (async () => new Response(JSON.stringify({ result: { status: "SUCCESS", txHash: TX } }))) as typeof fetch;
    expect((await mirarElPago({ tx: TX, limite: null }, ["https://nodo.example.org"], 1, nodo)).dijo).toBe("entro");
    expect((await mirar(undefined, PREMIO, "FAILED")).dijo).toBe("fallo");
  });
});
