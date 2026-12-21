import { Account, Keypair, Networks, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { almacenEnMemoria, reiniciar } from "./pollar-falso";

/**
 * Lo último antes de abrir la firma (`justoAntesDeAbrir`, en `#firmando` de `wallet-pollar.ts`) corre después de TODAS las
 * esperas de la billetera, no solo de armar el cliente: la puerta del premio, que lee la red, y el voto a mano, que mira lo
 * permitido. Lo usa el sorteo que se guarda desde el aviso del sorteo de antes (`draw.ts`): si en cualquiera de esas esperas
 * arranca otro sorteo, no se pide ninguna firma encima (docs/ux.md, principio 9). Cada espera queda colgada de una promesa
 * que maneja la prueba, sin reloj: el otro sorteo arranca mientras esa espera sigue, y recién después se la suelta.
 */

const h = await vi.hoisted(async () => (await import("./pollar-falso")).estadoPollarFalso());

/** La espera de lo permitido con el voto a mano: si la prueba pone una promesa, la regla la espera antes de contestar. */
const regla = vi.hoisted(() => ({ espera: null as Promise<void> | null, miro: 0 }));

vi.mock("./config", async (orig) => ({ ...(await orig<typeof import("./config")>()), network: h.red }));
vi.mock("@pollar/core", async (orig) => {
  const real = await orig<typeof import("@pollar/core")>();
  const { clienteFalso } = await import("./pollar-falso");
  return { ...real, PollarClient: clienteFalso(h) };
});
// Sin la pausa entre lecturas de la puerta del premio: la espera que importa es la de la prueba.
vi.mock("./usdc-cuenta", async (orig) => {
  const real = await orig<typeof import("./usdc-cuenta")>();
  return {
    ...real,
    mirarPuertaDelPremio: (red: Parameters<typeof real.mirarPuertaDelPremio>[0], cuenta: string, op: object = {}) => real.mirarPuertaDelPremio(red, cuenta, { ...op, pausaMs: 0 }),
  };
});
vi.mock("./cofirma-regla", async (orig) => {
  const real = await orig<typeof import("./cofirma-regla")>();
  return {
    ...real,
    motivoContraLoPermitido: async (...a: Parameters<typeof real.motivoContraLoPermitido>) => {
      regla.miro++;
      if (regla.espera) await regla.espera;
      return real.motivoContraLoPermitido(...a);
    },
  };
});

const { pollarWallet } = await import("./wallet-pollar");

const P = Keypair.random().publicKey();
const CONTRATO = StrKey.encodeContract(new Uint8Array(32).fill(7));

/** El sorteo que arma la página: una invocación del contrato oficial, de la cuenta de la sesión. */
const sorteo = (): string =>
  new TransactionBuilder(new Account(P, "10"), { fee: "1000", networkPassphrase: Networks.PUBLIC, timebounds: { minTime: 0, maxTime: 1_900_000_000 } })
    .addOperation(Operation.invokeContractFunction({ contract: CONTRATO, function: "draw", args: [] }))
    .build()
    .toXDR();

/** Una cuenta que solo tiene su saldo nativo: la puerta del premio la deja pasar. */
const cuentaLibre = (): Record<string, unknown> => ({
  id: P,
  sequence: "1",
  subentry_count: 0,
  num_sponsoring: 0,
  num_sponsored: 0,
  balances: [{ asset_type: "native", balance: "0.0000000", selling_liabilities: "0.0000000", buying_liabilities: "0.0000000" }],
});

/** Una promesa que la prueba suelta a mano. */
function aMano(): { promesa: Promise<void>; soltar: () => void } {
  let soltar: () => void = () => undefined;
  const promesa = new Promise<void>((r) => (soltar = r));
  return { promesa, soltar };
}

/** Frena desde que arrancó el sorteo siguiente (`arranca`). */
function frenaSiArranco() {
  const frenado = new Error("frenado");
  const estado = { arranco: false };
  const justo = vi.fn((): void => {
    if (estado.arranco) throw frenado;
  });
  return { frenado, justo, arranca: () => void (estado.arranco = true) };
}

/** Las firmas que llegaron al cliente de Pollar. */
const firmasPedidas = (): string[] => h.llamadas.filter((n) => n === "signTx" || n === "signAndSubmitTx");

beforeEach(() => {
  reiniciar(h);
  regla.espera = null;
  regla.miro = 0;
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_mainnet_prueba");
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_testnet_prueba");
  vi.stubGlobal("sessionStorage", almacenEnMemoria());
  vi.stubGlobal("localStorage", almacenEnMemoria());
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  h.billetera = { address: P, provisioning: "READY", existsOnStellar: true };
  pollarWallet.address = P;
});

afterEach(async () => {
  await pollarWallet.disconnect();
  h.red.contractId = null;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la puerta del premio: el otro sorteo arranca mientras se lee la red", () => {
  let lectura: ReturnType<typeof aMano>;
  let lecturas: number;

  beforeEach(() => {
    vi.stubEnv("VITE_RAMPA", "premios");
    lectura = aMano();
    lecturas = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        lecturas++;
        await lectura.promesa;
        return new Response(JSON.stringify(cuentaLibre()), { status: 200 });
      }),
    );
  });

  for (const [como, firmar] of [
    ["firma y manda (signAndSubmit)", (justo: () => void) => pollarWallet.signAndSubmit(sorteo(), undefined, justo)],
    ["firma sin patrocinio (signUnsponsored)", (justo: () => void) => pollarWallet.signUnsponsored(sorteo(), justo)],
  ] as const) {
    it(`no se pide la firma: ${como}`, async () => {
      const { frenado, justo, arranca } = frenaSiArranco();
      const firma = firmar(justo);
      await vi.waitFor(() => expect(lecturas).toBeGreaterThan(0));
      // La puerta sigue leyendo: arranca el sorteo siguiente, y recién después contesta la red.
      arranca();
      lectura.soltar();
      await expect(firma).rejects.toBe(frenado);
      expect(justo).toHaveBeenCalledTimes(1);
      expect(firmasPedidas()).toEqual([]);
    });
  }

  it("sin otro sorteo, después de leer la red se firma como siempre", async () => {
    const justo = vi.fn();
    const firma = pollarWallet.signAndSubmit(sorteo(), undefined, justo);
    await vi.waitFor(() => expect(lecturas).toBeGreaterThan(0));
    expect(justo).not.toHaveBeenCalled();
    lectura.soltar();
    await expect(firma).resolves.toBe("deadbeef");
    expect(justo).toHaveBeenCalledTimes(1);
    expect(firmasPedidas()).toEqual(["signAndSubmitTx"]);
  });
});

describe("el voto a mano: el otro sorteo arranca mientras se mira lo permitido", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_VOTO_POR_CONTENIDO", "1");
    h.red.contractId = CONTRATO;
    const recuperacion = { required: true, configured: true, subOrgId: "sub-org-de-la-cuenta", email: { address: null, verified: false }, passkeys: [], devices: [] };
    h.impl["recovery.status"] = async () => recuperacion;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("la prueba no le pide nada a la red");
      }),
    );
  });

  for (const [como, firmar] of [
    ["firma y manda (signAndSubmit)", (justo: () => void) => pollarWallet.signAndSubmit(sorteo(), undefined, justo)],
    ["firma sin patrocinio (signUnsponsored)", (justo: () => void) => pollarWallet.signUnsponsored(sorteo(), justo)],
  ] as const) {
    it(`no se pide la firma: ${como}`, async () => {
      const espera = aMano();
      regla.espera = espera.promesa;
      const { frenado, justo, arranca } = frenaSiArranco();
      const firma = firmar(justo);
      await vi.waitFor(() => expect(regla.miro).toBe(1));
      // Lo permitido sigue en camino: arranca el sorteo siguiente, y recién después contesta.
      arranca();
      espera.soltar();
      await expect(firma).rejects.toBe(frenado);
      expect(justo).toHaveBeenCalledTimes(1);
      expect(firmasPedidas()).toEqual([]);
    });
  }

  it("sin otro sorteo, después de mirar lo permitido llega a pedir la firma", async () => {
    const espera = aMano();
    regla.espera = espera.promesa;
    const justo = vi.fn();
    const firma = pollarWallet.signUnsponsored(sorteo(), justo).catch(() => undefined);
    await vi.waitFor(() => expect(regla.miro).toBe(1));
    expect(justo).not.toHaveBeenCalled();
    espera.soltar();
    await firma;
    expect(justo).toHaveBeenCalledTimes(1);
    expect(firmasPedidas()).toEqual(["signTx"]);
  });
});
