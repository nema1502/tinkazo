// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La parte de la llave en el panel de la cuenta (`account.ts`, detrás de `VITE_LLAVE`): solo sale en un aparato que guarda una cuenta
 * de sellar de quien está adentro, así que sin ella lo de la llave no se baja.
 */

const h = vi.hoisted(() => ({ enElPanel: vi.fn() }));

vi.mock("./history", () => ({ historyOf: () => [], renderHistory: () => undefined }));

async function abrirElPanel(): Promise<void> {
  const { openAccount } = await import("./account");
  openAccount({ address: "GAAA", label: "Google", name: "Ana", balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

/**
 * Si la llave armó su parte en el panel abierto ahora. Mira el cuerpo que recibió, no cuántas veces se bajó: un panel de una prueba
 * anterior que se repinta tarde no cuenta.
 */
function armoEstePanel(): boolean {
  const cuerpo = document.querySelector(".acct-body");
  return cuerpo !== null && h.enElPanel.mock.calls.some(([c]) => c === cuerpo);
}

async function cerrarElPanel(): Promise<void> {
  const { closeAccount } = await import("./account");
  closeAccount();
  expect(document.querySelector(".acct-body")).toBeNull();
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  h.enElPanel.mockReset();
  vi.doMock("./llave-sello", () => ({ llaveEnElPanel: h.enElPanel }));
  localStorage.clear();
  document.body.innerHTML = "";
});

afterEach(async () => {
  // El panel abierto de una prueba no se repinta durante la siguiente.
  (await import("./account")).closeAccount(false);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  vi.doUnmock("./llave-sello");
  vi.unstubAllEnvs();
});

describe("la llave en el panel de la cuenta", () => {
  it("sin una cuenta de sellar en este aparato, no se baja nada suyo", async () => {
    await abrirElPanel();
    expect(document.querySelector(".acct-body")).not.toBeNull();
    expect(armoEstePanel()).toBe(false);
  });

  /** Este aparato guarda una cuenta de sellar que es de `dueno` (la dirección de su sesión), o que no dice de quién es. */
  async function guardarLaDe(dueno: string | null): Promise<void> {
    const [{ claveDeLasCuentas }, { marcaPara }, { network }] = await Promise.all([import("../llave/sin-resolver"), import("../llave/dueno"), import("../stellar/config")]);
    localStorage.setItem(claveDeLasCuentas(network.name), JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", dueno: marcaPara(dueno) }]));
  }

  it("con la de otra persona, o una que no dice de quién es, tampoco", async () => {
    for (const dueno of ["GBBB", null]) {
      await guardarLaDe(dueno);
      await abrirElPanel();
      expect(armoEstePanel(), String(dueno)).toBe(false);
      await cerrarElPanel();
    }
  });

  it("con una suya guardada, sí, y arma su parte", async () => {
    await guardarLaDe("GAAA");
    await abrirElPanel();
    await vi.waitFor(() => expect(armoEstePanel()).toBe(true));
  });

  it("sin una cuenta de sellar acá, con Google en Oficial y el aviso de la bolsa única, se baja para ofrecer prepararlo (#570)", async () => {
    const [{ recordarBolsaUnica }, { network }] = await Promise.all([import("../llave/sin-resolver"), import("../stellar/config")]);
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    try {
      await abrirElPanel();
      expect(armoEstePanel()).toBe(false);
      await cerrarElPanel();
      recordarBolsaUnica("mainnet", true, Date.now(), localStorage);
      await abrirElPanel();
      await vi.waitFor(() => expect(armoEstePanel()).toBe(true));
      await cerrarElPanel();
    } finally {
      (network as { name: string }).name = antes;
    }
  });

  it("con una suya guardada y la unión de su cuenta de siempre pendiente, tampoco: sella como siempre (#570)", async () => {
    const [{ anotarUnionPendiente, anotarUnionSinVuelta }, { network }] = await Promise.all([import("../llave/sin-resolver"), import("../stellar/config")]);
    for (const [cual, anotar] of [["pendiente", () => anotarUnionPendiente(network.name, "GAAA", true, localStorage)], ["sin vuelta", () => anotarUnionSinVuelta(network.name, "GAAA", Date.now(), localStorage)]] as const) {
      localStorage.clear();
      await guardarLaDe("GAAA");
      anotar();
      await abrirElPanel();
      expect(document.querySelector(".acct-body")).not.toBeNull();
      expect(armoEstePanel(), cual).toBe(false);
      await cerrarElPanel();
    }
  });
});
