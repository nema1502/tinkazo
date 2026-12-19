import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { aprobarYEnviar, cuponesConLaCuentaDeGoogle } from "./envio";

/**
 * Dar los cupones con la cuenta con la que se entró, en un toque y sin salir de Tinkazo (issue 583). Nunca un código
 * para pegar en otra herramienta. Con la cuenta de Google, en Prueba la firma es la del botón, igual que Mandar. En
 * Oficial esa cuenta no firma cupones: no se le pide nada y se dice.
 */

const PASS = "Test SDF Network ; September 2015";
const EVENTO = Keypair.random().publicKey();

const google = (o: { address?: string; firmar?: (xdr: string) => Promise<string> } = {}) => {
  const signAndSubmit = vi.fn(o.firmar ?? (async () => "HASH-G"));
  const signTransaction = vi.fn(async () => ({ signedTxXdr: "no" }));
  const w = {
    kind: "pollar",
    label: "Google",
    address: o.address ?? EVENTO,
    submitsItself: true,
    connect: async () => EVENTO,
    disconnect: async () => undefined,
    networkPassphrase: async () => PASS,
    signTransaction,
    signAndSubmit,
  };
  return { w: w as never, signAndSubmit, signTransaction };
};

describe("dar los cupones con la cuenta de Google", () => {
  it("en Prueba, se aprueban y se mandan con el mismo toque, con la transacción armada", async () => {
    const g = google();
    const enviar = vi.fn();
    const r = await aprobarYEnviar("XDR-ARMADA", EVENTO, { billetera: g.w, passphrase: PASS, red: "testnet", enviar });
    expect(r).toEqual({ tipo: "enviado", hash: "HASH-G" });
    expect(g.signAndSubmit).toHaveBeenCalledTimes(1);
    expect(g.signAndSubmit).toHaveBeenCalledWith("XDR-ARMADA");
    expect(g.signTransaction).not.toHaveBeenCalled();
    // La cuenta de Google manda sola: la página no manda nada por su lado.
    expect(enviar).not.toHaveBeenCalled();
  });

  it("en Oficial no se le pide ninguna firma: sale un motivo, nunca un código", async () => {
    const g = google();
    const r = await aprobarYEnviar("XDR-ARMADA", EVENTO, { billetera: g.w, passphrase: PASS, red: "mainnet" });
    expect(r).toEqual({ tipo: "fallo", motivo: "con-google" });
    expect(g.signAndSubmit).not.toHaveBeenCalled();
  });

  it("sin decir el modo, se cuida como en Oficial", async () => {
    const g = google();
    expect(await aprobarYEnviar("XDR-ARMADA", EVENTO, { billetera: g.w, passphrase: PASS })).toEqual({ tipo: "fallo", motivo: "con-google" });
    expect(g.signAndSubmit).not.toHaveBeenCalled();
  });

  it("con otra cuenta de Google no firma: pide entrar con la del evento", async () => {
    const g = google({ address: Keypair.random().publicKey() });
    expect(await aprobarYEnviar("XDR-ARMADA", EVENTO, { billetera: g.w, passphrase: PASS, red: "testnet" })).toEqual({ tipo: "fallo", motivo: "otra-cuenta" });
    expect(g.signAndSubmit).not.toHaveBeenCalled();
  });

  it("si la aprobación queda en camino, se dice así y no se reintenta", async () => {
    const g = google({
      firmar: async () => {
        throw new Error("pollar-pending");
      },
    });
    expect(await aprobarYEnviar("XDR-ARMADA", EVENTO, { billetera: g.w, passphrase: PASS, red: "testnet" })).toEqual({ tipo: "en-camino" });
    expect(g.signAndSubmit).toHaveBeenCalledTimes(1);
  });

  it("si la red no la acepta, dice por qué con los mismos motivos de siempre", async () => {
    const con = async (e: Error) =>
      aprobarYEnviar("X", EVENTO, {
        billetera: google({
          firmar: async () => {
            throw e;
          },
        }).w,
        passphrase: PASS,
        red: "testnet",
      });
    expect(await con(new Error("tx_failed · op_underfunded"))).toEqual({ tipo: "fallo", motivo: "sin-saldo" });
    expect(await con(new Error("tx_insufficient_balance"))).toEqual({ tipo: "fallo", motivo: "sin-saldo" });
    expect(await con(new Error("tx_failed · op_no_destination"))).toEqual({ tipo: "fallo", motivo: "sin-destino" });
    expect(await con(new Error("tx_bad_seq"))).toEqual({ tipo: "fallo", motivo: "secuencia" });
    expect(await con(new Error("tx_too_late"))).toEqual({ tipo: "fallo", motivo: "tarde" });
    expect(await con(new TypeError("Failed to fetch"))).toEqual({ tipo: "fallo", motivo: "red" });
    expect(await con(new Error("pollar-submit-failed"))).toEqual({ tipo: "fallo", motivo: "rechazada" });
  });
});

describe("la cuenta de Google en Oficial, aunque no sea la cuenta del evento", () => {
  it("dice que esa cuenta no da cupones, no que entre con otra: ya entró, y entrar de nuevo con Google no sirve", async () => {
    const g = google({ address: Keypair.random().publicKey() });
    expect(await aprobarYEnviar("XDR-ARMADA", EVENTO, { billetera: g.w, passphrase: PASS, red: "mainnet" })).toEqual({ tipo: "fallo", motivo: "con-google" });
    expect(g.signAndSubmit).not.toHaveBeenCalled();
    expect(g.signTransaction).not.toHaveBeenCalled();
  });
});

describe("lo que no es un corte de la red", () => {
  const con = async (e: unknown) =>
    aprobarYEnviar("X", EVENTO, {
      billetera: google({
        firmar: async () => {
          throw e;
        },
      }).w,
      passphrase: PASS,
      red: "testnet",
    });

  it("un error de código no se cuenta como sin conexión", async () => {
    expect(await con(new TypeError("Cannot read properties of undefined (reading 'x')"))).toEqual({ tipo: "fallo", motivo: "rechazada" });
  });

  it("si la persona cancela, se dice que canceló, no que la red no aceptó", async () => {
    expect(await con(new Error("User declined the request"))).toEqual({ tipo: "fallo", motivo: "cancelada" });
  });
});

describe("lo que la cuenta de Google dice cuando no sabe cómo terminó", () => {
  const con = async (e: unknown) =>
    aprobarYEnviar("X", EVENTO, {
      billetera: google({
        firmar: async () => {
          throw e;
        },
      }).w,
      passphrase: PASS,
      red: "testnet",
    });

  it("un envío sin confirmar queda en camino: se mira la red, no se da por rechazado", async () => {
    for (const texto of [
      "TX_SUBMIT_UNCONFIRMED",
      "tx-NOT_FOUND",
      "tx-PENDING",
      "DUPLICATE",
      "Waited 30 seconds for transaction to complete, but it did not",
    ]) {
      expect(await con(new Error(texto)), texto).toEqual({ tipo: "en-camino" });
    }
  });

  it("un corte de la red que llega como texto es un corte, no un rechazo", async () => {
    for (const texto of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "Request timed out after 30000ms"]) {
      expect(await con(new Error(texto)), texto).toEqual({ tipo: "fallo", motivo: "red" });
    }
  });
});

describe("sin la cuenta del evento a mano", () => {
  it("sin billetera, o con otra cuenta, no hay código para pegar: pide entrar", async () => {
    const otra = {
      kind: "external",
      label: "Freighter",
      address: Keypair.random().publicKey(),
      networkPassphrase: async () => PASS,
      signTransaction: vi.fn(),
    } as never;
    expect(await aprobarYEnviar("XDR", EVENTO, { billetera: null, passphrase: PASS, red: "testnet" })).toEqual({ tipo: "fallo", motivo: "sin-billetera" });
    expect(await aprobarYEnviar("XDR", EVENTO, { billetera: otra, passphrase: PASS, red: "testnet" })).toEqual({ tipo: "fallo", motivo: "otra-cuenta" });
  });
});

describe("cuándo la cuenta de Google da cupones", () => {
  it("en Prueba sí, en Oficial no", () => {
    expect(cuponesConLaCuentaDeGoogle("testnet")).toBe(true);
    expect(cuponesConLaCuentaDeGoogle("mainnet")).toBe(false);
  });
});
