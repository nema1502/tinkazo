import { FeeBumpTransaction, Keypair, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk";
import { beforeEach, describe, expect, it } from "vitest";
import { rechazoDeAdentro, rechazoDeLaRed, redDeMentira, type RedDeMentira } from "../../pruebas/red-de-mentira";
import { BID } from "./chain";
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

describe("una firma que no vale para esta transacción", () => {
  const OTRA_RED = "Public Global Stellar Network ; September 2015";
  const PRUEBA = "Test SDF Network ; September 2015";
  /** Firma lo que le dan con esa llave, como si fuera de esa red, y contesta con la cuenta que se le dice. */
  const firma = (cuenta: Keypair, passphrase: string, llave = cuenta, otra?: Keypair): Signer => ({
    getAddress: () => cuenta.publicKey(),
    signTransaction: async (x) => {
      const tx = TransactionBuilder.fromXDR(x, passphrase);
      tx.sign(...(otra ? [llave, otra] : [llave]));
      return tx.toXDR();
    },
  });

  it("de otra red: se dice en el momento, con qué cambiar, y no se manda nada", async () => {
    await saldo(organiza);
    const tinkazo = await conectar({ signer: firma(organiza, OTRA_RED) });
    const antes = red.clock.now();
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "signer-failed", message: "The signer signed for another network.", fix: expect.stringMatching(/^Switch the wallet.+test network.+Nothing was sealed/), details: { reason: "wrong-network" } });
    expect(e.details).not.toHaveProperty("transaction");
    expect([red.clock.now(), mandadas()]).toEqual([antes, 0]);
  });

  it("de otra red, la de quien paga: se dice que fue quien paga. Como ya tenía el sello firmado, puede haberlo mandado", async () => {
    const e = await falla((await conectar({ signer: keySigner(organiza.secret()), feePayer: firma(paga, OTRA_RED) })).seal(PEDIDO));
    expect(e).toMatchObject({ code: "signer-failed", details: { reason: "wrong-network", who: "feePayer" }, fix: expect.stringContaining("Switch feePayer to the test network") });
    expect(mandadas()).toBe(0);
  });

  it("rota, no se manda. Con la llave de otro, o con una buena y otra más, lo decide la red", async () => {
    await saldo(organiza);
    const rota = billetera((tx, passphrase) => {
      const otra = TransactionBuilder.cloneFrom(tx, { fee: "5000", networkPassphrase: passphrase }).build();
      otra.sign(organiza);
      tx.addDecoratedSignature(otra.signatures[0]!);
      return tx.toXDR();
    });
    expect(await falla((await conectar({ signer: rota })).seal(PEDIDO))).toMatchObject({ details: { reason: "other-transaction" } });
    expect(mandadas()).toBe(0);
    await falla((await conectar({ signer: firma(organiza, PRUEBA, Keypair.random()) })).seal(PEDIDO));
    expect(mandadas()).toBe(1);
    expect((await (await conectar({ signer: firma(organiza, PRUEBA, organiza, Keypair.random()) })).seal(PEDIDO)).id).toBe("1");
  });

  it("con otra cuenta que la que se conectó: cuando la red no la reconoce se dice en el momento, con cuál hay que volver, y no se pide otra vez", async () => {
    await saldo(organiza);
    for (const automaticSigner of [false, true]) {
      let pedidas = 0;
      const otra = firma(organiza, PRUEBA, Keypair.random());
      const signer: Signer = { ...otra, signTransaction: (x, op) => (pedidas++, otra.signTransaction(x, op)) };
      const tinkazo = await conectar({ signer, automaticSigner });
      const antes = red.clock.now();
      const e = await falla(tinkazo.seal(PEDIDO));
      expect(e).toMatchObject({ code: "signer-failed", message: "The signer signed with another account.", details: { reason: "other-account" }, fix: expect.stringContaining(organiza.publicKey()) });
      expect(e.fix).toContain("Nothing was sealed");
      expect(e.details).not.toHaveProperty("transaction");
      expect([red.clock.now() - antes, pedidas]).toEqual([0, 1]);
    }
    expect(red.sorteos).toHaveLength(0);
  });

  it("lo mismo si es la de quien paga, y también al grabar el resultado", async () => {
    const e = await falla((await conectar({ signer: keySigner(organiza.secret()), feePayer: firma(paga, PRUEBA, Keypair.random()) })).seal(PEDIDO));
    expect(e).toMatchObject({ code: "signer-failed", details: { reason: "other-account", who: "feePayer" }, fix: expect.stringContaining(paga.publicKey()) });
    // Quien firma lo hizo con otra cuenta y quien paga lo envolvió bien: el motivo viene adentro del rechazo.
    await saldo(organiza);
    expect((await falla((await conectar({ signer: firma(organiza, PRUEBA, Keypair.random()), feePayer: keySigner(paga.secret()) })).seal(PEDIDO))).details).toEqual({ reason: "other-account" });
    expect(red.sorteos).toHaveLength(0);
    const sealed = await (await conectar()).seal(PEDIDO);
    const r = await Tinkazo.finish(sealed.receipt, { signer: firma(paga, PRUEBA, Keypair.random()), fetch: red.fetch }, { clock: red.clock });
    expect(r).toMatchObject({ recorded: false, notRecorded: { code: "signer-failed", message: expect.stringContaining("another account") } });
  });
});

describe("quien paga firma con otra cuenta, después de mandar el sello con la suya", () => {
  it.each([true, false])("la red mira esa firma antes que todo lo demás, así que no se dice que no se selló: el sello es ese (firma solo: %s)", async (automaticSigner) => {
    const ajena = Keypair.random();
    const feePayer: Signer = {
      getAddress: () => paga.publicKey(),
      signTransaction: async (x, { networkPassphrase }) => {
        const { innerTransaction } = TransactionBuilder.fromXDR(x, networkPassphrase) as FeeBumpTransaction;
        const suya = TransactionBuilder.buildFeeBumpTransaction(paga, "20000", innerTransaction, networkPassphrase);
        suya.sign(paga);
        await red.fetch("https://soroban-testnet.stellar.org", { method: "POST", body: JSON.stringify({ method: "sendTransaction", params: { transaction: suya.toXDR() } }) });
        // La de adentro ya entró, y el sobre que vuelve lo firmó otra llave.
        await red.clock.sleep(6_000);
        const mala = TransactionBuilder.fromXDR(x, networkPassphrase);
        mala.sign(ajena);
        return mala.toXDR();
      },
    };
    const sealed = await (await conectar({ signer: keySigner(organiza.secret()), automaticSigner, feePayer })).seal(PEDIDO);
    expect([sealed.id, red.sorteos.length]).toEqual(["1", 1]);
    expect(red.entraron()[0]).toMatchObject({ hash: sealed.transaction, metodo: "seal" });
  });
});

describe("la falta de saldo se dice cuanto antes", () => {
  it("si quien paga no tiene con qué, se dice al conectar. Al terminar el sorteo de otro no: quienes ganaron se dicen igual", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    red.cuentaSinSaldo(paga.publicKey());
    const quienes = { signer: keySigner(organiza.secret()), feePayer: keySigner(paga.secret()) };
    expect(await falla(conectar(quienes))).toMatchObject({ code: "account-not-ready", fix: expect.stringContaining("Give feePayer balance"), details: { reason: "txInsufficientBalance", who: "feePayer" } });
    const r = await Tinkazo.finish(sealed.receipt, { ...quienes, fetch: red.fetch }, { clock: red.clock });
    expect([r.winners.length, r.recorded]).toEqual([2, false]);
  });

  it("también a una llave que paga lo suyo y no tiene ni para la comisión más chica, y dice cómo terminar uno ya sellado. De una billetera sola no se sabe", async () => {
    const firmante = keySigner(organiza.secret());
    const minimo = BigInt(BID);
    red.cuentaSinSaldo(paga.publicKey(), minimo - 1n);
    expect(await falla(conectar({ signer: firmante, feePayer: keySigner(paga.secret()) }))).toMatchObject({ code: "account-not-ready", details: { who: "feePayer" } });
    red.cuentaSinSaldo(organiza.publicKey(), minimo - 1n);
    expect(await falla(conectar({ signer: firmante }))).toMatchObject({ code: "account-not-ready", fix: expect.stringMatching(/feePayer.+Tinkazo\.finish\(receipt\)/), details: { reason: "txInsufficientBalance" } });
    await conectar({ signer: billetera((tx) => tx.toXDR()) });
  });

  it("con algo de saldo conecta: retoma y dice quién ganó, y si no alcanza para un sello lo dice sin haber mandado nada", async () => {
    const signer = keySigner(organiza.secret());
    const ajeno = await (await conectar()).seal(PEDIDO);
    red.cuentaSinSaldo(organiza.publicKey(), BigInt(BID));
    const antes = mandadas();
    const tinkazo = await conectar({ signer });
    expect(await falla(tinkazo.seal({ ...PEDIDO, what: "Otra cosa" }))).toMatchObject({ code: "seal-rejected", details: { reason: "txInsufficientBalance" } });
    expect(mandadas()).toBe(antes);
    expect((await tinkazo.earlier(PEDIDO.people)).map((e) => e.id)).toEqual([ajeno.id]);
    // Para anotar el resultado tampoco alcanza, y quienes ganaron se dicen igual, con el motivo.
    const { winners, recorded, notRecorded } = await (await tinkazo.resume(ajeno.receipt)).draw();
    expect([winners.length, recorded, notRecorded?.code]).toEqual([2, false, "draw-rejected"]);
    // Lo que cuesta un sello de verdad en la red de prueba, y menos de lo que antes se pedía para conectar.
    red.cuentaSinSaldo(organiza.publicKey(), 1_500_000n);
    expect((await (await conectar({ signer })).seal({ ...PEDIDO, what: "Otra cosa" })).id).toBe("2");
  });

  it("con poco saldo conecta y lowBalance lo dice en ese momento, sea de quien firma o de quien paga por él", async () => {
    const UN_XLM = 10_000_000n;
    const [signer, feePayer] = [keySigner(organiza.secret()), keySigner(paga.secret())];
    for (const [libre, poco] of [[UN_XLM - 1n, true], [UN_XLM, false]] as const) {
      red.cuentaSinSaldo(organiza.publicKey(), libre);
      expect((await conectar({ signer })).lowBalance).toBe(poco);
      // Quien organiza no paga: cuenta el saldo del otro.
      red.cuentaSinSaldo(organiza.publicKey());
      red.cuentaSinSaldo(paga.publicKey(), libre);
      expect((await conectar({ signer, feePayer })).lowBalance).toBe(poco);
    }
    expect((await conectar()).lowBalance).toBe(false);
  });

  it("quien paga lo de otro paga el sobre de afuera: si le alcanza solo para la de adentro, se dice antes de pedir ninguna firma", async () => {
    let pedidas = 0;
    const signer = billetera((tx) => (pedidas++, tx.sign(organiza), tx.toXDR()));
    // Lo que ofrece la de adentro es BID y lo que cuesta el contrato, que en la red de mentira son 1.000. La de afuera, BID más.
    const adentro = BigInt(BID) + 1_000n;
    for (const libre of [adentro, adentro + BigInt(BID) - 1n]) {
      red.cuentaSinSaldo(paga.publicKey(), libre);
      expect(await falla((await conectar({ signer, feePayer: keySigner(paga.secret()) })).seal(PEDIDO))).toMatchObject({ code: "seal-rejected", details: { reason: "txInsufficientBalance" } });
      expect([pedidas, mandadas()]).toEqual([0, 0]);
    }
    red.cuentaSinSaldo(paga.publicKey(), adentro + BigInt(BID));
    expect((await (await conectar({ signer, feePayer: keySigner(paga.secret()) })).seal(PEDIDO)).id).toBe("1");
  });

  it("si se quedó sin saldo después, se dice antes de abrirle la billetera a la persona", async () => {
    let pedidas = 0;
    const signer = billetera((tx) => (pedidas++, tx.sign(organiza), tx.toXDR()));
    const tinkazo = await conectar({ signer, feePayer: keySigner(paga.secret()) });
    red.cuentaSinSaldo(paga.publicKey());
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "seal-rejected", details: { reason: "txInsufficientBalance" }, fix: expect.stringMatching(/Nothing was sealed.+feePayer/) });
    expect(e.details).not.toHaveProperty("transaction");
    expect([pedidas, mandadas()]).toEqual([0, 0]);
  });

  it("con una billetera sin saldo que no trae quien pague, en unos segundos y con la transacción, por si la mandó ella", async () => {
    const tinkazo = await conectar({ signer: billetera((tx) => (tx.sign(organiza), tx.toXDR())) });
    const antes = red.clock.now();
    const e = await falla(tinkazo.seal(PEDIDO));
    expect((red.clock.now() - antes) / 1000).toBeLessThan(15);
    expect(e).toMatchObject({ code: "seal-rejected", message: expect.stringContaining("enough balance"), details: { reason: "txInsufficientBalance", transaction: expect.stringMatching(/^[0-9a-f]{64}$/) }, fix: expect.stringMatching(/feePayer.+turned down.+If the signer sent it too, it may have gone in.+before sealing/) });
    expect(red.sorteos).toHaveLength(0);
  });

  it("y si esa billetera la mandó con otra cuenta que paga, el sello es ese", async () => {
    const signer = billetera(async (tx, passphrase) => {
      tx.sign(organiza);
      await red.fetch("https://soroban-testnet.stellar.org", { method: "POST", body: JSON.stringify({ method: "sendTransaction", params: { transaction: envolver(tx, passphrase).toXDR() } }) });
      return tx.toXDR();
    });
    red.contesta = (p) => (p.metodo === "sendTransaction" && !red.entraron().length && red.pedidos.filter((x) => x.metodo === "sendTransaction").length > 1 ? { status: "ERROR", errorResultXdr: rechazoDeLaRed(xdr.TransactionResultResult.txInsufficientBalance()) } : undefined);
    expect((await (await conectar({ signer })).seal(PEDIDO)).id).toBe("1");
    expect(red.sorteos).toHaveLength(1);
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

  it("dos programas con la misma cuenta, a la vez: el segundo espera el bloque del primero, y quedan sellados los dos", async () => {
    const quienes = { signer: keySigner(organiza.secret()), feePayer: keySigner(paga.secret()) };
    const [uno, dos] = [await conectar(quienes), await conectar(quienes)];
    const sellados = await Promise.all([uno.seal(PEDIDO), dos.seal({ ...PEDIDO, what: "Otra cosa" })]);
    expect(sellados.map((s) => s.id).sort()).toEqual(["1", "2"]);
    expect(red.sorteos).toHaveLength(2);
    // Se cruzaron de verdad: la red rechazó alguna.
    expect(mandadas()).toBeGreaterThan(2);
  });

  it("sin quien pague, dice que falta saldo y qué hacer, y no sella nada", async () => {
    // Al conectar tenía, y para el sello ya no.
    await saldo(organiza);
    const tinkazo = await conectar({ signer: keySigner(organiza.secret()) });
    red.cuentaSinSaldo(organiza.publicKey());
    const e = await falla(tinkazo.seal(PEDIDO));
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

describe("quien paga recibe la transacción firmada, y puede mandarla", () => {
  /** Firma como corresponde y además hace otra cosa. */
  const pagador = (hacer: (firmada: string, op: { networkPassphrase: string; address: string }) => string | Promise<string>): Signer => ({
    getAddress: () => paga.publicKey(),
    signTransaction: async (x, op) => hacer((await keySigner(paga.secret()).signTransaction(x, op)) as string, op),
  });
  const mandar = (transaction: string): Promise<unknown> => red.fetch("https://soroban-testnet.stellar.org", { method: "POST", body: JSON.stringify({ method: "sendTransaction", params: { transaction } }) });
  const automatico = (): { signer: Signer; automaticSigner: true } => ({ signer: keySigner(organiza.secret()), automaticSigner: true });
  const unoSolo = async (sellar: Promise<{ id: string; transaction: string | undefined }>): Promise<void> => {
    const { id, transaction } = await sellar;
    expect([id, red.sorteos.length]).toEqual(["1", 1]);
    expect(red.entraron()[0]).toMatchObject({ hash: transaction, metodo: "seal" });
  };

  it("si la manda y contesta tarde, se la busca en la red antes de armar otra: queda un solo sello", async () => {
    const feePayer = pagador(async (x) => {
      await mandar(x);
      await red.clock.sleep(200_000);
      return x;
    });
    await unoSolo((await conectar({ ...automatico(), feePayer })).seal(PEDIDO));
  });

  it.each<[string, (x: string) => string]>([
    ["devuelve su número en vez de la transacción", () => "ab".repeat(32)],
    ["después falla", () => { throw new Error("504"); }],
  ])("si la manda y %s, el sello es ese", async (_, contesta) => {
    const feePayer = pagador(async (x) => {
      await mandar(x);
      return contesta(x);
    });
    await unoSolo((await conectar({ ...automatico(), feePayer })).seal(PEDIDO));
  });

  const NOES_DE_LA_RED = [
    ["ese número de orden ya se usó", rechazoDeAdentro(xdr.InnerTransactionResultResult.txBadSeq())],
    ["ya venció", rechazoDeAdentro(xdr.InnerTransactionResultResult.txTooLate())],
    ["paga poco para reemplazar a la que espera", xdr.TransactionResultResult.txInsufficientFee()],
    ["falta saldo", xdr.TransactionResultResult.txInsufficientBalance()],
  ] as const;

  it.each(NOES_DE_LA_RED)("si la manda y a la nuestra la red le dice que %s, el sello es ese: ni se arma otro ni se dice que no hay ninguno", async (_, result) => {
    for (const solo of [true, false]) {
      const previos = red.sorteos.length;
      red.contesta = () => undefined;
      const feePayer = pagador(async (x) => {
        await mandar(x);
        red.contesta = (p) => (p.metodo === "sendTransaction" ? { status: "ERROR", errorResultXdr: rechazoDeLaRed(result) } : undefined);
        return x;
      });
      const { id } = await (await conectar({ signer: keySigner(organiza.secret()), automaticSigner: solo, feePayer })).seal({ ...PEDIDO, what: `Con ${solo}` });
      expect([id, red.sorteos.length]).toEqual([String(previos + 1), previos + 1]);
    }
  });

  it.each([1_000, 2_000, 6_000])("si la manda con otro sobre y contesta %i ms antes de que venza, queda un solo sello", async (faltan) => {
    const feePayer = pagador(async (x, { networkPassphrase }) => {
      const { innerTransaction } = TransactionBuilder.fromXDR(x, networkPassphrase) as FeeBumpTransaction;
      const suya = TransactionBuilder.buildFeeBumpTransaction(paga, "20000", innerTransaction, networkPassphrase);
      suya.sign(paga);
      await mandar(suya.toXDR());
      await red.clock.sleep(Number(innerTransaction.timeBounds!.maxTime) * 1000 - red.clock.now() - faltan);
      return x;
    });
    // Así el último bloque cierra unos segundos antes de que venza, y a lo que se manda después la red le dice que ya venció.
    await red.clock.sleep(3_000);
    await unoSolo((await conectar({ ...automatico(), feePayer })).seal(PEDIDO));
  });

  it("si la que falla es la de adentro, el error dice por qué, y no solo que falló", async () => {
    red.contesta = (p) => (p.metodo === "sendTransaction" ? { status: "ERROR", errorResultXdr: rechazoDeLaRed(rechazoDeAdentro(xdr.InnerTransactionResultResult.txBadSeq())) } : undefined);
    expect(await falla((await conectar({ signer: keySigner(organiza.secret()), feePayer: keySigner(paga.secret()) })).seal(PEDIDO))).toMatchObject({ code: "seal-rejected", details: { reason: "txBadSeq" } });
  });

  it("si nadie la mandó y la red dice que no, el error dice por qué, sin ninguna transacción que buscar", async () => {
    red.contesta = (p) => (p.metodo === "sendTransaction" ? { status: "ERROR", errorResultXdr: rechazoDeLaRed(xdr.TransactionResultResult.txInsufficientBalance()) } : undefined);
    const e = await falla((await conectar({ signer: keySigner(organiza.secret()), feePayer: pagador((x) => x) })).seal(PEDIDO));
    expect(e).toMatchObject({ code: "seal-rejected", details: { reason: "txInsufficientBalance" }, fix: expect.stringContaining("Nothing was sealed") });
    expect(e.details).not.toHaveProperty("transaction");
  });

  /** Un firmante de afuera, con saldo, que firma y además hace otra cosa. */
  const firmante = async (hacer: (firmada: string) => string | Promise<string>): Promise<Signer> => {
    const otro = Keypair.random();
    await saldo(otro);
    return { getAddress: () => otro.publicKey(), signTransaction: async (x, op) => hacer((await keySigner(otro.secret()).signTransaction(x, op)) as string) };
  };

  it.each<[string, (x: string) => string]>([
    ["devuelve su número en vez de la transacción", () => "ab".repeat(32)],
    ["después falla", () => { throw new Error("504"); }],
  ])("un firmante de afuera que manda el sello y %s: el sello es ese", async (_, contesta) => {
    const signer = await firmante(async (x) => {
      await mandar(x);
      return contesta(x);
    });
    await unoSolo((await conectar({ signer })).seal(PEDIDO));
  });

  it("si un firmante de afuera falla o se cancela y no se sabe si la mandó, el error trae la transacción y no dice que no se mandó", async () => {
    red.contesta = (p) => (p.metodo === "getTransaction" ? { status: "NOT_FOUND", latestLedgerCloseTime: "0" } : undefined);
    const roto = await firmante(async (x) => {
      await mandar(x);
      throw new Error("504");
    });
    const e = await falla((await conectar({ signer: roto })).seal(PEDIDO));
    expect(e).toMatchObject({ code: "signer-failed", details: { transaction: expect.stringMatching(/^[0-9a-f]{64}$/) }, fix: expect.stringMatching(/If the signer did, it may have gone in.+before sealing/) });
    expect(e.message + e.fix).not.toContain("Nothing was");
    red.contesta = () => undefined;
    expect((await (await conectar()).resume(e.details.transaction as string, { people: PEDIDO.people })).id).toBe("1");

    const control = new AbortController();
    const cortado = await firmante(async (x) => {
      await mandar(x);
      control.abort();
      return x;
    });
    expect(await falla((await conectar({ signer: cortado })).seal({ ...PEDIDO, signal: control.signal }))).toMatchObject({ code: "cancelled", details: { transaction: expect.any(String) } });
  });

  it.each([[45], [0]])("si la billetera cambia lo que firma y lo manda ella, no dice que no se selló ni manda a buscar la que no existe (tarda %i s)", async (tarda) => {
    const cambia = (): Signer =>
      billetera(async (tx, passphrase) => {
        const otra = TransactionBuilder.cloneFrom(tx, { fee: "5000", networkPassphrase: passphrase }).build();
        otra.sign(organiza);
        await mandar(otra.toXDR());
        // Con menos de veinte segundos por delante se espera a que venza la que se pidió, y esa nunca entró.
        await red.clock.sleep(tarda * 1_000);
        return otra.toXDR();
      });
    await saldo(organiza);
    const tinkazo = await conectar({ signer: cambia() });
    const e = await falla(tinkazo.seal({ ...PEDIDO, repeated: "once" }));
    expect(e).toMatchObject({ code: "signer-failed", details: { reason: "other-transaction" }, fix: expect.stringContaining('earlier(people, { repeated: "once" }) before sealing') });
    expect(e.fix).not.toContain("Nothing was sealed");
    expect((await tinkazo.earlier(PEDIDO.people, { repeated: "once" })).map((d) => d.id)).toEqual(["1"]);
    const con = await falla(tinkazo.seal({ ...PEDIDO, codes: true }));
    expect(con.fix).toContain("earlier(tickets), with the tickets of this error,");
    expect(await tinkazo.earlier(con.tickets!)).toHaveLength(1);
  });

  it("un no con el código de la norma se sabe en el momento, y no se sale a buscar nada", async () => {
    await saldo(organiza);
    const tinkazo = await conectar({ signer: { getAddress: () => organiza.publicKey(), signTransaction: async () => ({ signedTxXdr: "", error: { code: -4, message: "Closed by modal" } }) } });
    const antes = red.clock.now();
    const e = await falla(tinkazo.seal(PEDIDO));
    expect(e).toMatchObject({ code: "signer-failed", details: { reason: "not-signed" }, fix: expect.stringContaining("Nothing was sealed") });
    expect(e.details).not.toHaveProperty("transaction");
    expect(red.clock.now() - antes).toBeLessThan(2_000);
  });

  it("mientras se espera a saber si el sello entró, seal() lo va diciendo, y si falla quien lo muestra el sello no se pierde", async () => {
    const dicho: number[] = [];
    const onProgress: SealOptions["onProgress"] = ({ step, secondsLeft }) => {
      expect(step).toBe("confirming");
      dicho.push(secondsLeft);
    };
    const tinkazo = await conectar({ signer: billetera((tx, passphrase) => (tx.sign(organiza), envolver(tx, passphrase).toXDR())) });
    red.contesta = (p) => (p.metodo === "sendTransaction" ? { status: "ERROR", errorResultXdr: rechazoDeLaRed(xdr.TransactionResultResult.txBadSeq()) } : undefined);
    const antes = red.clock.now();
    expect(await falla(tinkazo.seal({ ...PEDIDO, onProgress }))).toMatchObject({ code: "seal-rejected", details: { reason: "txBadSeq" } });
    // La espera es larga, y no hubo un hueco de más de unos segundos sin decir nada.
    expect((red.clock.now() - antes) / 1000).toBeGreaterThan(30);
    expect(dicho.length).toBeGreaterThan(8);
    expect(dicho).toEqual([...dicho].sort((a, b) => b - a));
    expect([dicho[0]! > 30, dicho.at(-1)! < 5]).toEqual([true, true]);
    red.contesta = () => undefined;
    let veces = 0;
    const sealed = await tinkazo.seal({
      ...PEDIDO,
      onProgress: () => {
        veces++;
        throw new Error("la página se cerró");
      },
    });
    expect([sealed.id, veces > 0]).toEqual(["1", true]);
  });

  it("si la persona dice que no en su billetera, se dice enseguida y sin nada que buscar", async () => {
    const contesta = (error: unknown) => async () => ({ signedTxXdr: "", error });
    // Las hay que lanzan un texto suelto, y no un error.
    const lanza = (error: unknown) => () => Promise.reject(error as Error);
    for (const signTransaction of [contesta({ code: -4, message: "The request was rejected" }), contesta("User declined access"), lanza("The user rejected this request"), lanza({ code: -4 })]) {
      const signer = { ...(await firmante((x) => x)), signTransaction };
      const tinkazo = await conectar({ signer });
      const antes = red.clock.now();
      const e = await falla(tinkazo.seal(PEDIDO));
      expect(e).toMatchObject({ code: "signer-failed", details: { reason: "not-signed" }, fix: expect.stringContaining("Nothing was sealed, so it can be asked for again") });
      expect(e.details).not.toHaveProperty("transaction");
      expect(red.clock.now()).toBe(antes);
    }
    expect(mandadas()).toBe(0);
  });

  it("lo mismo con un firmante de afuera que manda lo que firma y contesta tarde", async () => {
    await saldo(organiza);
    const otro = Keypair.random();
    await saldo(otro);
    const signer: Signer = {
      getAddress: () => otro.publicKey(),
      signTransaction: async (x, op) => {
        const firmada = (await keySigner(otro.secret()).signTransaction(x, op)) as string;
        await mandar(firmada);
        await red.clock.sleep(200_000);
        return firmada;
      },
    };
    await unoSolo((await conectar({ signer, automaticSigner: true })).seal(PEDIDO));
  });

  it("si contesta tarde sin haberla mandado, se arma otra, y si no llega nunca se dice que fue quien paga", async () => {
    let tardes = 1;
    let pedidas = 0;
    const feePayer = pagador(async (x) => {
      pedidas++;
      if (tardes-- > 0) await red.clock.sleep(200_000);
      return x;
    });
    const tinkazo = await conectar({ ...automatico(), feePayer });
    await unoSolo(tinkazo.seal(PEDIDO));
    expect(pedidas).toBe(2);
    tardes = 99;
    expect(await falla(tinkazo.seal({ ...PEDIDO, what: "Otro" }))).toMatchObject({ code: "seal-rejected", details: { reason: "signed-late", who: "feePayer" }, fix: expect.stringContaining("feePayer") });
    expect([pedidas, red.sorteos.length]).toEqual([5, 1]);
  });

  it("si no se llega a saber, el error trae la transacción y los papeles, y como dice se retoma", async () => {
    let caer = false;
    const pedido = { ...PEDIDO, codes: true };
    // Falla mucho antes de que venza, y la red tarda en mostrarla.
    red.contesta = (p) => (caer && p.metodo === "getTransaction" ? { status: "NOT_FOUND", latestLedgerCloseTime: "0" } : undefined);
    const feePayer = pagador(async (x) => {
      caer = true;
      await mandar(x);
      throw new Error("504");
    });
    const tinkazo = await conectar({ signer: keySigner(organiza.secret()), feePayer });
    const e = await falla(tinkazo.seal(pedido));
    expect(e).toMatchObject({ code: "signer-failed", details: { who: "feePayer", transaction: expect.stringMatching(/^[0-9a-f]{64}$/) }, fix: expect.stringMatching(/may have gone in.+resume\(transaction, \{ tickets \}\).+before sealing/) });
    expect(e.message + e.fix).not.toContain("Nothing was se");
    caer = false;
    expect((await tinkazo.resume(e.details.transaction as string, { tickets: e.tickets! })).id).toBe("1");

    // Tarde y con la red caída: tampoco se arma otra.
    const mudo = pagador(async (x) => {
      await red.clock.sleep(200_000);
      red.antes = (p) => (p.metodo === "getTransaction" ? 503 : undefined);
      return x;
    });
    expect(await falla((await conectar({ ...automatico(), feePayer: mudo })).seal(PEDIDO))).toMatchObject({ code: "seal-unconfirmed", details: { transaction: expect.any(String) } });
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  it("si falla cuando falta poco para que venza, se espera a saber que no entró, y se dice", async () => {
    const feePayer = pagador(() => { throw new Error("no"); });
    const e = await falla((await conectar({ ...automatico(), feePayer })).seal(PEDIDO));
    expect(e).toMatchObject({ code: "signer-failed", details: { reason: "not-signed", who: "feePayer" }, fix: expect.stringContaining("Nothing was sealed") });
    expect(e.details).not.toHaveProperty("transaction");
  });

  it("si se cancela mientras firma quien paga, el error dice que puede haber entrado y con qué averiguarlo", async () => {
    const control = new AbortController();
    const feePayer = pagador(async (x) => {
      await mandar(x);
      control.abort();
      return x;
    });
    const e = await falla((await conectar({ ...automatico(), feePayer })).seal({ ...PEDIDO, signal: control.signal }));
    expect(e).toMatchObject({ code: "cancelled", details: { transaction: expect.any(String) }, fix: expect.stringContaining("before sealing the same list again") });
  });
});

describe("quien paga y el momento de decir quién ganó", () => {
  const pagadorLento = () => {
    let pedidas = 0;
    const feePayer: Signer = {
      getAddress: () => paga.publicKey(),
      signTransaction: async (x, op) => {
        pedidas++;
        await red.clock.sleep(200_000);
        return keySigner(paga.secret()).signTransaction(x, op);
      },
    };
    return { feePayer, pedidas: () => pedidas };
  };

  it("si es de afuera, hay tiempo de aprobar al sellar, y al sortear no se le pide nada: graba otra cuenta", async () => {
    let pedidas = 0;
    let firma = true;
    const feePayer: Signer = {
      getAddress: () => paga.publicKey(),
      signTransaction: async (x, op) => {
        pedidas++;
        if (!firma) throw new Error("no");
        await red.clock.sleep(40_000);
        return keySigner(paga.secret()).signTransaction(x, op);
      },
    };
    const tinkazo = await conectar({ signer: keySigner(organiza.secret()), feePayer });
    const sealed = await tinkazo.seal(PEDIDO);
    expect(pedidas).toBe(1);
    firma = false;
    const result = await sealed.draw();
    expect(result).toMatchObject({ recorded: true });
    expect([result.winners.length, pedidas]).toEqual([2, 1]);
    expect(red.entraron().at(-1)!.de).not.toBe(organiza.publicKey());
    // Uno que no contesta: una sola ventana.
    const lento = pagadorLento();
    expect(await falla((await conectar({ signer: keySigner(organiza.secret()), feePayer: lento.feePayer })).seal(PEDIDO))).toMatchObject({ details: { reason: "signed-late", who: "feePayer" } });
    expect(lento.pedidas()).toBe(1);

    // Dice que firma solo: no hay espera de más, y tampoco se le pide nada antes de decir quién ganó.
    firma = true;
    const solo = await conectar({ signer: keySigner(organiza.secret()), feePayer: { ...feePayer, signTransaction: (x, op) => (pedidas++, keySigner(paga.secret()).signTransaction(x, op)) }, automaticSigner: true });
    const otro = await solo.seal({ ...PEDIDO, what: "Otro" });
    expect((otro.drawsAt.getTime() - otro.sealedAt.getTime()) / 1000).toBeLessThan(50);
    expect([(await otro.draw()).recorded, pedidas]).toEqual([true, 2]);
  });

  it("sin saldo para la cuenta que graba, se dice quién ganó sin pedirle nada, y a pedido se le pide una vez", async () => {
    red.antes = (p) => (new URL(p.url).host === "friendbot.example.org" ? 429 : undefined);
    let pedidas = 0;
    let firma = true;
    const feePayer: Signer = {
      getAddress: () => paga.publicKey(),
      signTransaction: async (x, op) => {
        pedidas++;
        if (!firma) throw new Error("no");
        return keySigner(paga.secret()).signTransaction(x, op);
      },
    };
    const sealed = await (await conectar({ signer: keySigner(organiza.secret()), feePayer })).seal(PEDIDO);
    firma = false;
    const dicho = await sealed.draw();
    expect([dicho.winners.length, dicho.recorded, pedidas]).toEqual([2, false, 1]);
    expect(await falla(sealed.record())).toMatchObject({ code: "signer-failed", details: { who: "feePayer" }, fix: expect.stringMatching(/do not seal it again.+call record\(\) again/) });
    expect(pedidas).toBe(2);
    firma = true;
    expect(await sealed.record()).toMatchObject({ recorded: true, winners: dicho.winners });
  }, 30_000);

  it("si quien paga se quedó sin saldo, se dice quién ganó enseguida y por qué no quedó grabado", async () => {
    const sealed = await (await conectar({ signer: keySigner(organiza.secret()), feePayer: keySigner(paga.secret()) })).seal(PEDIDO);
    red.cuentaSinSaldo(paga.publicKey());
    const antes = mandadas();
    const dicho = await sealed.draw();
    expect(dicho).toMatchObject({ recorded: false, notRecorded: { code: "draw-rejected", fix: expect.stringContaining("the winners cannot change") } });
    expect([dicho.winners.length, mandadas() - antes]).toEqual([2, 1]);
    expect((await comprobar(dicho.receipt)).status).toBe("pending");
    // Con otra cuenta se termina igual.
    expect((await Tinkazo.finish(dicho.receipt, { fetch: red.fetch }, { clock: red.clock })).winners).toEqual(dicho.winners);
  });
});

describe("terminar el sorteo de otro", () => {
  it("si la cuenta que graba no está lista, quienes ganaron se dicen igual, con por qué no quedó grabado y qué hacer", async () => {
    const terminar = (receipt: string, op: object = {}) => Tinkazo.finish(receipt, { fetch: red.fetch, ...op }, { clock: red.clock });
    const [uno, dos, tres] = await Promise.all(["Uno", "Dos", "Tres"].map(async (what) => (await conectar()).seal({ ...PEDIDO, what })));
    const nueva = keySigner(Keypair.random().secret());
    const casos = [
      // El grifo no da saldo, y no hay firmante.
      [uno!.receipt, {}, /gave no money/, /Pass a signer/],
      // La cuenta de quien firma, o la de quien paga, no existe en la red.
      [dos!.receipt, { signer: nueva }, /account that signs does not exist/, /account\/fund/],
      [tres!.receipt, { signer: keySigner(organiza.secret()), feePayer: nueva }, /pays the fee does not exist/, /account\/fund/],
    ] as const;
    red.antes = (p) => (new URL(p.url).host === "friendbot.example.org" ? 429 : undefined);
    const dichos = [];
    for (const [receipt, op, message, fix] of casos) {
      const r = await terminar(receipt, op);
      expect(r).toMatchObject({ recorded: false, notRecorded: { code: "account-not-ready", message: expect.stringMatching(message), fix: expect.stringMatching(fix) } });
      expect(r.notRecorded!.fix).toMatch(/do not seal it again.+call Tinkazo\.finish\(\) again/);
      expect(r.winners).toHaveLength(2);
      dichos.push(r.winners);
    }
    red.antes = () => undefined;
    for (const [i, [receipt]] of casos.entries()) expect(await terminar(receipt)).toMatchObject({ recorded: true, winners: dichos[i] });
  });

  it("si el grifo vuelve mientras se espera el número, el resultado se graba igual", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    let veces = 0;
    red.antes = (p) => (new URL(p.url).host === "friendbot.example.org" && ++veces <= 3 ? 429 : undefined);
    expect(await Tinkazo.finish(sealed.receipt, { fetch: red.fetch }, { clock: red.clock })).toMatchObject({ recorded: true, transaction: expect.any(String) });
  });

  it("quien cancela mientras se prepara la cuenta que graba se va en el momento, y no se le pide nada más a nadie", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    const control = new AbortController();
    let grifo = 0;
    red.antes = (p) => {
      if (new URL(p.url).host !== "friendbot.example.org") return undefined;
      grifo++;
      control.abort();
      return 429;
    };
    expect(await falla(Tinkazo.finish(sealed.receipt, { signal: control.signal, fetch: red.fetch }, { clock: red.clock }))).toMatchObject({ code: "cancelled" });
    const pedidos = red.pedidos.length;
    await new Promise((r) => setTimeout(r, 20));
    expect([grifo, red.pedidos.length - pedidos]).toEqual([1, 0]);
    // Tampoco se queda esperando a una billetera que no dice su cuenta.
    const otra = new AbortController();
    const muda: Signer = { getAddress: () => new Promise<string>(() => setTimeout(() => otra.abort(), 5)), signTransaction: () => Promise.reject(new Error("no")) };
    expect(await falla(Tinkazo.finish(sealed.receipt, { signer: muda, signal: otra.signal, fetch: red.fetch }, { clock: red.clock }))).toMatchObject({ code: "cancelled" });
  }, 10_000);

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

  it("con una billetera de afuera la firma se le pide, y si no llega dice quiénes ganaron y que se llame de nuevo a finish()", async () => {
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
    // Quienes ganaron ya se saben: se dicen igual, con por qué no quedó grabado.
    const sin = await terminar();
    expect(sin).toMatchObject({ recorded: false, transaction: undefined, notRecorded: { code: "signer-failed", fix: expect.stringMatching(/do not seal it again.+call Tinkazo\.finish\(\) again/) } });
    expect(sin.winners).toHaveLength(2);
    expect((await comprobar(sin.receipt)).status).toBe("pending");
    firma = true;
    const con = await terminar();
    expect(con).toMatchObject({ recorded: true, winners: sin.winners });
    expect(con).not.toHaveProperty("notRecorded");
    expect(red.entraron().at(-1)).toMatchObject({ de: k.publicKey(), metodo: "draw" });
  });

  it("a uno de afuera que no contesta, o al que la red no le toma lo que firmó, se le pide una sola vez", async () => {
    const sealed = await (await conectar()).seal(PEDIDO);
    let pedidas = 0;
    let tarda = 200_000;
    const feePayer: Signer = {
      getAddress: () => paga.publicKey(),
      signTransaction: async (x, op) => {
        pedidas++;
        await red.clock.sleep(tarda);
        return keySigner(paga.secret()).signTransaction(x, op);
      },
    };
    const terminar = () => Tinkazo.finish(sealed.receipt, { signer: keySigner(organiza.secret()), feePayer, fetch: red.fetch }, { clock: red.clock });
    expect(await terminar()).toMatchObject({ recorded: false, notRecorded: { code: "draw-rejected" } });
    expect(pedidas).toBe(1);
    tarda = 0;
    red.contesta = (p) => (p.metodo === "sendTransaction" ? { status: "ERROR" } : undefined);
    expect(await terminar()).toMatchObject({ recorded: false, notRecorded: { code: "draw-rejected" } });
    expect(pedidas).toBe(2);
    red.contesta = () => undefined;
    expect((await terminar()).recorded).toBe(true);
  });

  it("con la misma gente que se selló, quienes ganan vuelven con su id y su nombre", async () => {
    const people = ["u1", "u2", "u1", "u3"].map((id) => ({ id, name: `Persona ${id}` }));
    const sealed = await (await conectar()).seal({ what: "Una taza", people, winners: 1, repeated: "once" });
    const terminar = (op: object) => Tinkazo.finish(sealed.receipt, { fetch: red.fetch, ...op }, { clock: red.clock });
    const [w] = (await terminar({ people, repeated: "once" })).winners;
    expect(w).toEqual({ place: 1, id: w!.id, name: `Persona ${w!.id}` });
    expect((await terminar({})).winners).toEqual([{ place: 1, name: w!.id }]);
    expect((await falla(terminar({ people: people.slice(0, 2) }))).code).toBe("list-mismatch");
  });

  it("varios a la vez con la misma cuenta, que firma sola en otro servicio, quedan grabados todos", async () => {
    const tinkazo = await conectar();
    const sellados = await Promise.all(["Uno", "Dos", "Tres"].map((what) => tinkazo.seal({ ...PEDIDO, what })));
    await red.clock.sleep(120_000);
    const signer: Signer = { getAddress: () => paga.publicKey(), signTransaction: (x, op) => keySigner(paga.secret()).signTransaction(x, op) };
    const hechos = await Promise.all(sellados.map((s) => Tinkazo.finish(s.receipt, { signer, automaticSigner: true, fetch: red.fetch }, { clock: red.clock })));
    expect(hechos.map((r) => [r.recorded, r.notRecorded])).toEqual([[true, undefined], [true, undefined], [true, undefined]]);
    expect(red.entraron().filter((e) => e.metodo === "draw").map((e) => e.de)).toEqual([paga.publicKey(), paga.publicKey(), paga.publicKey()]);
    expect((await falla(Tinkazo.finish(sellados[0]!.receipt, { automaticSigner: "yes" as never, fetch: red.fetch }, { clock: red.clock }))).code).toBe("option-invalid");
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
