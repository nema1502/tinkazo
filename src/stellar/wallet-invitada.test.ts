import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUEST_KEY, WALLET_ERRORS } from "./wallet-lite";

/**
 * La llave de la cuenta de prueba queda guardada en este navegador, y se puede porque solo sirve en la red de prueba, donde
 * nada tiene valor. Acá queda fijo: fuera de esa red no se crea, no se guarda y no se lee ninguna, y en la red de prueba la
 * que ya estaba guardada vuelve a abrir la misma cuenta.
 */

const guardado = new Map<string, string>();
const getItem = vi.fn((k: string) => guardado.get(k) ?? null);
const setItem = vi.fn((k: string, v: string) => void guardado.set(k, v));

/** La cuenta de prueba de una página recién abierta en esa red. El grifo contesta que sí, sin salir a la red. */
async function abrir(red: "testnet" | "mainnet") {
  vi.resetModules();
  vi.doMock("./config", async (orig) => {
    const config = await orig<typeof import("./config")>();
    return { ...config, network: { ...config.network, name: red } };
  });
  return (await import("./wallet")).guestWallet;
}

beforeEach(() => {
  guardado.clear();
  vi.clearAllMocks();
  vi.stubGlobal("localStorage", { getItem, setItem, removeItem: (k: string) => void guardado.delete(k) });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => {
  vi.doUnmock("./config");
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe("la llave de la cuenta de prueba", () => {
  it("fuera de la red de prueba no se crea, no se guarda y no se lee, aunque haya una guardada", async () => {
    const llave = Keypair.random().secret();
    guardado.set(GUEST_KEY, llave);
    const cuenta = await abrir("mainnet");
    getItem.mockClear();
    await expect(cuenta.connect()).rejects.toThrow(WALLET_ERRORS.guestTestnetOnly);
    expect(await cuenta.restore()).toBeNull();
    expect(cuenta.address).toBeNull();
    expect(cuenta.secret()).toBeNull();
    expect(getItem).not.toHaveBeenCalledWith(GUEST_KEY);
    expect(setItem).not.toHaveBeenCalled();
    expect([...guardado]).toEqual([[GUEST_KEY, llave]]);
  });

  it("en la red de prueba, la que ya estaba guardada abre la misma cuenta y no se cambia por otra", async () => {
    const llave = Keypair.random();
    guardado.set(GUEST_KEY, llave.secret());
    expect(await (await abrir("testnet")).restore()).toBe(llave.publicKey());
    expect(await (await abrir("testnet")).connect()).toBe(llave.publicKey());
    expect(setItem).not.toHaveBeenCalled();
    expect(guardado.get(GUEST_KEY)).toBe(llave.secret());
  });

  it("en la red de prueba, una cuenta nueva se vuelve a abrir en la página siguiente", async () => {
    const nueva = await (await abrir("testnet")).connect();
    expect(await (await abrir("testnet")).restore()).toBe(nueva);
  });

  it("si el grifo no contesta a tiempo se entra igual, con la misma cuenta que queda guardada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"))));
    const cuenta = await abrir("testnet");
    const dir = await cuenta.connect();
    expect(Keypair.fromSecret(guardado.get(GUEST_KEY) ?? "").publicKey()).toBe(dir);
  });
});
