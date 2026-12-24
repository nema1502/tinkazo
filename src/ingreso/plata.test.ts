// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Mis dólares en Tu cuenta (#854): el saldo solo cuando se sabe de verdad, y al entrar para verla se abre ella y no otra cosa. */

const CUENTA = `G${"A".repeat(55)}`;
const abrirSaldo = vi.hoisted(() => vi.fn());
const rampa = vi.hoisted(() => ({ modo: "todo" }));
vi.mock("../ui/saldo", () => ({ abrirSaldo }));
vi.mock("../stellar/cuenta-config", async (real) => ({ ...(await real<typeof import("../stellar/cuenta-config")>()), modoDeRampa: () => rampa.modo }));

beforeEach(() => {
  vi.resetModules();
  abrirSaldo.mockReset();
  rampa.modo = "todo";
  document.body.innerHTML = "";
});
afterEach(() => vi.restoreAllMocks());

const entra = (quien: string | null): boolean => document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: quien }));

describe("cuántos dólares tiene", () => {
  it("lo que tiene su cuenta en el dólar de la red, y con lo que no se sabe o con más de una cuenta no dice nada", async () => {
    const { dolaresDe } = await import("./plata");
    const { usdcDeLaRed } = await import("../stellar/usdc-cuenta");
    const de = (saldo: string, issuer = usdcDeLaRed("mainnet").issuer) => ({ saldos: [{ code: "USDC", issuer, saldo }] }) as never;
    const con = (...l: unknown[]) => dolaresDe("mainnet", l.map((_, i) => `G${i}`), "es", (async (_red: string, c: string) => l[Number(c.slice(1))]) as never);
    expect(await con(de("3.2500000"))).toBe("3,25");
    // Mis dólares abre una sola: un número de dos no es el que se ve al entrar.
    expect(await con(de("1.2500000"), de("2.0000000"))).toBeNull();
    expect(await con(de("1.2500000"), "no-existe")).toBeNull();
    expect(await con("no-existe")).toBeNull();
    expect(await con(de("7.0000000", "GOTRO"))).toBeNull();
    expect(await con("sin-red")).toBeNull();
    expect(await con(de("0.0000000"))).toBeNull();
    expect(await con()).toBeNull();
    expect(await dolaresDe("mainnet", ["G0"], "es", (() => Promise.reject(new Error("corte"))) as never)).toBeNull();
  });
});

describe("al entrar para ver la plata", () => {
  it("se abre su saldo, una sola vez", async () => {
    const { abrirLaPlataAlEntrar } = await import("./plata");
    abrirLaPlataAlEntrar();
    entra(null);
    entra(CUENTA);
    entra(CUENTA);
    await vi.waitFor(() => expect(abrirSaldo).toHaveBeenCalledTimes(1));
    expect(abrirSaldo).toHaveBeenCalledWith({ address: CUENTA });
  });

  it("si volvió a la suya sin entrar, si pasó mucho tiempo o si no hay dónde verlo, nada", async () => {
    const { abrirLaPlataAlEntrar } = await import("./plata");
    abrirLaPlataAlEntrar();
    entra(`tk:${"a".repeat(64)}`);
    entra(CUENTA);
    let hora = 0;
    abrirLaPlataAlEntrar(() => hora);
    hora = 3_600_000;
    entra(CUENTA);
    rampa.modo = "apagada";
    abrirLaPlataAlEntrar();
    entra(CUENTA);
    await new Promise((r) => setTimeout(r));
    expect(abrirSaldo).not.toHaveBeenCalled();
  });

  it("con el resultado de un sorteo ya cerrado también se abre, y con la lista sellada que espera su sorteo no", async () => {
    const { abrirLaPlataAlEntrar } = await import("./plata");
    const tecla = await import("./tecla");
    const { app } = await import("../state");
    tecla.mirarLaListaCon(() => true);
    try {
      Object.assign(app, { frozen: {}, drawn: null });
      abrirLaPlataAlEntrar();
      entra(CUENTA);
      await vi.dynamicImportSettled();
      expect(abrirSaldo).not.toHaveBeenCalled();
      Object.assign(app, { drawn: {} });
      abrirLaPlataAlEntrar();
      entra(CUENTA);
      await vi.waitFor(() => expect(abrirSaldo).toHaveBeenCalledTimes(1));
    } finally {
      Object.assign(app, { frozen: null, drawn: null });
      tecla.mirarLaListaCon(() => false);
    }
  });

  it("en el momento del sorteo o con otra ventana a la vista, tampoco", async () => {
    const { abrirLaPlataAlEntrar } = await import("./plata");
    const tecla = await import("./tecla");
    tecla.mirarLaListaCon(() => true);
    abrirLaPlataAlEntrar();
    entra(CUENTA);
    await vi.dynamicImportSettled();
    tecla.mirarLaListaCon(() => false);
    document.body.innerHTML = '<div class="modal-back"></div>';
    abrirLaPlataAlEntrar();
    entra(CUENTA);
    await vi.dynamicImportSettled();
    expect(abrirSaldo).not.toHaveBeenCalled();
  });
});
