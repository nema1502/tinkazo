// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La parte de la llave en el panel de la cuenta (`account.ts`, detrás de `VITE_LLAVE`): solo sale en un aparato que guarda una cuenta
 * de sellar de quien está adentro, así que sin ella lo de la llave no se baja.
 */

const h = vi.hoisted(() => ({ enElPanel: vi.fn() }));

vi.mock("./history", () => ({ historyOf: () => [], renderHistory: () => undefined }));

let bajadas = 0;

async function abrirElPanel(): Promise<void> {
  const { openAccount } = await import("./account");
  openAccount({ address: "GAAA", label: "Google", name: "Ana", balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  bajadas = 0;
  h.enElPanel.mockReset();
  vi.doMock("./llave-sello", () => {
    bajadas += 1;
    return { llaveEnElPanel: h.enElPanel };
  });
  localStorage.clear();
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.doUnmock("./llave-sello");
  vi.unstubAllEnvs();
});

describe("la llave en el panel de la cuenta", () => {
  it("sin una cuenta de sellar en este aparato, no se baja nada suyo", async () => {
    await abrirElPanel();
    expect(document.querySelector(".acct-body")).not.toBeNull();
    expect(bajadas).toBe(0);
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
      expect(bajadas, String(dueno)).toBe(0);
    }
  });

  it("con una suya guardada, sí, y arma su parte", async () => {
    await guardarLaDe("GAAA");
    await abrirElPanel();
    await vi.waitFor(() => expect(h.enElPanel).toHaveBeenCalled());
    expect(bajadas).toBe(1);
  });
});
