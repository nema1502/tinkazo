import { FeeBumpTransaction, Keypair, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it } from "vitest";
import { redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { Tinkazo, TinkazoError, keySigner } from "./index";
import type { SealOptions, Signer } from "./types";

/** Quién paga la comisión, cuando no es la cuenta que firma. */

const PEDIDO: SealOptions = { what: "2 entradas", people: ["Ana Quispe", "Beto Rojas", "Carla Paz", "Nora Vega"], winners: 2 };
let red: RedDeMentira;
let organiza: Keypair;
let paga: Keypair;
const saldo = (k: Keypair): Promise<unknown> => red.fetch(`https://friendbot.example.org/?addr=${k.publicKey()}`);
beforeEach(async () => {
  red = redDeMentira();
  organiza = Keypair.random();
  paga = Keypair.random();
  red.cuentaSinSaldo(organiza.publicKey());
  await saldo(paga);
});
const conectar = (op: Parameters<typeof Tinkazo.connect>[0] = {}): Promise<Tinkazo> => Tinkazo.connect({ fetch: red.fetch, ...op }, { clock: red.clock });
const comprobar = (r: string) => Tinkazo.verify(r, { fetch: red.fetch }, { clock: red.clock });
const falla = async (p: Promise<unknown>): Promise<TinkazoError> => {
  const e = await p.then(() => new Error("tenía que fallar"), (x: unknown) => x);
  expect(e).toBeInstanceOf(TinkazoError);
  return e as TinkazoError;
};
const mandadas = (): number => red.pedidos.filter((p) => p.metodo === "sendTransaction").length;

const abrir = (sobre: string, passphrase: string): Transaction => TransactionBuilder.fromXDR(sobre, passphrase) as Transaction;
const envolver = (tx: Transaction, passphrase: string, firma = true): FeeBumpTransaction => {
  const sobre = TransactionBuilder.buildFeeBumpTransaction(paga, "10000", tx, passphrase);
  if (firma) sobre.sign(paga);
  return sobre;
};
/** Una billetera que patrocina: firma la persona, y otra cuenta la envuelve y paga la comisión. */
const billetera = (hacer: (tx: Transaction, passphrase: string) => string | Promise<string>): Signer => ({
  getAddress: () => organiza.publicKey(),
  signTransaction: async (sobre, { networkPassphrase }) => ({ signedTxXdr: await hacer(abrir(sobre, networkPassphrase), networkPassphrase) }),
});

describe("una billetera que patrocina", () => {
  it("devuelve la transacción envuelta en otra que paga la comisión, y el sorteo sale igual", async () => {
    const tinkazo = await conectar({
      signer: billetera((tx, passphrase) => {
        tx.sign(organiza);
        return envolver(tx, passphrase).toXDR();
      }),
    });
    const sealed = await tinkazo.seal(PEDIDO);
    const [sello] = red.entraron();
    expect(sello).toEqual({ hash: sealed.transaction, de: organiza.publicKey(), paga: paga.publicKey(), metodo: "seal" });
    const result = await sealed.draw();
    expect(result.winners).toHaveLength(2);
    expect((await comprobar(result.receipt)).valid).toBe(true);
    // Con el sorteo ya borrado del contrato, el historial también la encuentra.
    delete red.sorteos[0];
    await red.clock.sleep(1);
    expect((await comprobar(result.receipt)).status).toBe("valid");
    expect((await (await conectar()).resume(sealed.receipt).catch((e: TinkazoError) => e)) as unknown).toMatchObject({ code: "draw-not-found" });
  });

  it("si además la manda ella con otro sobre, hay un solo sello y no se da por vencido", async () => {
    const tinkazo = await conectar({
      signer: billetera(async (tx, passphrase) => {
        tx.sign(organiza);
        const suya = TransactionBuilder.buildFeeBumpTransaction(paga, "20000", tx, passphrase);
        suya.sign(paga);
        await red.fetch("https://soroban-testnet.stellar.org", { method: "POST", body: JSON.stringify({ method: "sendTransaction", params: { transaction: suya.toXDR() } }) });
        return envolver(tx, passphrase).toXDR();
      }),
    });
    expect((await tinkazo.seal(PEDIDO)).id).toBe("1");
    expect(red.sorteos).toHaveLength(1);
  });

  it.each<[string, (tx: Transaction, passphrase: string) => string]>([
    ["otra transacción, bien firmada", (tx, passphrase) => {
      const otra = abrir(tx.toXDR(), passphrase);
      const cambiada = TransactionBuilder.cloneFrom(otra, { fee: "5000", networkPassphrase: passphrase }).build();
      cambiada.sign(organiza);
      return cambiada.toXDR();
    }],
    ["la misma, sin firmar", (tx) => tx.toXDR()],
    ["una envuelta sobre otra distinta", (tx, passphrase) => {
      const cambiada = TransactionBuilder.cloneFrom(tx, { fee: "5000", networkPassphrase: passphrase }).build();
      cambiada.sign(organiza);
      return envolver(cambiada, passphrase).toXDR();
    }],
    ["la misma, envuelta y sin la firma de la persona", (tx, passphrase) => envolver(tx, passphrase).toXDR()],
    ["la misma, firmada y envuelta sin la firma de quien paga", (tx, passphrase) => {
      tx.sign(organiza);
      return envolver(tx, passphrase, false).toXDR();
    }],
  ])("si devuelve %s, no se manda nada", async (_, hacer) => {
    const tinkazo = await conectar({ signer: billetera(hacer) });
    expect(await falla(tinkazo.seal(PEDIDO))).toMatchObject({ code: "signer-failed", details: { reason: "other-transaction" } });
    expect([mandadas(), red.sorteos.length]).toEqual([0, 0]);
  });
});

describe("uno firma y otro paga", () => {
  it("quien organiza no tiene saldo, paga otra cuenta y una tercera termina el sorteo", async () => {
    const termina = Keypair.random();
    await saldo(termina);
    const tinkazo = await conectar({ signer: keySigner(organiza.secret()), feePayer: keySigner(paga.secret()) });
    const sealed = await tinkazo.seal(PEDIDO);
    const result = await Tinkazo.finish(sealed.receipt, { signer: keySigner(termina.secret()), fetch: red.fetch }, { clock: red.clock });
    expect(red.entraron()).toEqual([
      { hash: sealed.transaction, de: organiza.publicKey(), paga: paga.publicKey(), metodo: "seal" },
      { hash: result.transaction, de: termina.publicKey(), paga: termina.publicKey(), metodo: "draw" },
    ]);
    expect(red.sorteos[0]!.organizer).toBe(organiza.publicKey());
    const v = await comprobar(result.receipt);
    expect(v).toMatchObject({ status: "valid", winners: result.winners });
    // Quien organiza llega después y ve lo mismo, sin mandar nada.
    expect(await sealed.draw()).toMatchObject({ recorded: true, transaction: undefined, winners: result.winners });
  });

  it("el resultado también lo paga la otra cuenta, y con una billetera que ya patrocina no se envuelve dos veces", async () => {
    const tinkazo = await conectar({ signer: keySigner(organiza.secret()), feePayer: keySigner(paga.secret()) });
    await (await tinkazo.seal(PEDIDO)).draw();
    expect(red.entraron().map((e) => [e.metodo, e.paga])).toEqual([["seal", paga.publicKey()], ["draw", paga.publicKey()]]);

    let pedidos = 0;
    const cuenta: Signer = { getAddress: () => paga.publicKey(), signTransaction: async (x, op) => (pedidos++, keySigner(paga.secret()).signTransaction(x, op)) };
    const patrocina = billetera((tx, passphrase) => {
      tx.sign(organiza);
      return envolver(tx, passphrase).toXDR();
    });
    await (await conectar({ signer: patrocina, feePayer: cuenta })).seal({ ...PEDIDO, what: "Otro" });
    expect(pedidos).toBe(0);
    expect(red.sorteos).toHaveLength(2);
  });

  it("sin quien pague, dice que falta saldo y qué hacer, y no sella nada", async () => {
    const e = await falla((await conectar({ signer: keySigner(organiza.secret()) })).seal(PEDIDO));
    expect(e).toMatchObject({ code: "seal-rejected", details: { reason: "txInsufficientBalance" } });
    expect(`${e.message} ${e.fix}`).toMatch(/fee.+feePayer/);
    expect(red.sorteos).toHaveLength(0);
  });

  it("si quien paga dice que no, devuelve otra cosa o no existe, se dice que fue quien paga y no se manda nada", async () => {
    const signer = keySigner(organiza.secret());
    const quien = (signTransaction: Signer["signTransaction"]): Signer => ({ getAddress: () => paga.publicKey(), signTransaction });
    const casos: [Signer, string][] = [
      [quien(async () => { throw new Error("no"); }), "not-signed"],
      [quien(async () => ({ signedTxXdr: "", error: "no" })), "not-signed"],
      [quien(async (x) => x), "other-transaction"],
      [quien(async (x, { networkPassphrase }) => {
        const { innerTransaction } = TransactionBuilder.fromXDR(x, networkPassphrase) as FeeBumpTransaction;
        return innerTransaction.toXDR();
      }), "other-transaction"],
    ];
    for (const [feePayer, reason] of casos) {
      const e = await falla((await conectar({ signer, feePayer })).seal(PEDIDO));
      expect(e).toMatchObject({ code: "signer-failed", details: { reason, who: "feePayer" }, message: expect.stringContaining("fee") });
    }
    const nueva = keySigner(Keypair.random().secret());
    expect(await falla(conectar({ signer, feePayer: nueva }))).toMatchObject({ code: "account-not-ready", message: expect.stringContaining("fee") });
    expect([mandadas(), red.sorteos.length]).toEqual([0, 0]);
  });
});

describe("terminar el sorteo de otro", () => {
  it("sin firmante crea una cuenta descartable, y uno que ya terminó no se graba dos veces", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const pasos: string[] = [];
    const terminar = (op: object = {}) => Tinkazo.finish(sealed.receipt, { fetch: red.fetch, ...op }, { clock: red.clock });
    const uno = await terminar({ onProgress: (p: { step: string }) => pasos.push(p.step) });
    expect(new Set(pasos)).toEqual(new Set(["waiting", "number", "recording"]));
    const dos = await terminar();
    expect(dos).toMatchObject({ winners: uno.winners, recorded: true, transaction: undefined });
    expect(red.entraron().filter((e) => e.metodo === "draw")).toHaveLength(1);
  });

  it("con una billetera de afuera la firma se le pide, y si no llega dice que se llame de nuevo a finish()", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const k = Keypair.random();
    await saldo(k);
    let firma = false;
    const signer: Signer = {
      getAddress: () => k.publicKey(),
      signTransaction: async (x, op) => {
        if (!firma) throw new Error("no");
        return keySigner(k.secret()).signTransaction(x, op);
      },
    };
    const terminar = () => Tinkazo.finish(sealed.receipt, { signer, fetch: red.fetch }, { clock: red.clock });
    expect(await falla(terminar())).toMatchObject({ code: "signer-failed", details: { id: "1" }, fix: expect.stringMatching(/do not seal it again.+call Tinkazo\.finish\(\) again/) });
    firma = true;
    await terminar();
    expect(red.entraron().at(-1)).toMatchObject({ de: k.publicKey(), metodo: "draw" });
  });

  it("lo que no es un comprobante de esta red se dice, y una opción que no existe también", async () => {
    const terminar = (r: string, op: object = {}) => Tinkazo.finish(r, { fetch: red.fetch, ...op }, { clock: red.clock });
    expect((await falla(terminar("nada"))).code).toBe("receipt-unreadable");
    expect((await falla(terminar("12"))).code).toBe("receipt-unreadable");
    expect((await falla(terminar("nada", { round: 3 }))).code).toBe("option-unknown");
  });
});

it("una cuenta de contrato todavía no puede sellar, y el error lo dice con esas palabras", async () => {
  const contrato = "CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW";
  const signTransaction = async (x: string): Promise<string> => x;
  const antes = red.pedidos.length;
  const e = await falla(conectar({ signer: { getAddress: () => contrato, signTransaction } }));
  expect(e).toMatchObject({ code: "signer-failed", details: { reason: "contract-account" }, message: expect.stringContaining("contract account") });
  expect(e.fix).toContain("starts with G");
  expect(red.pedidos).toHaveLength(antes);
});
