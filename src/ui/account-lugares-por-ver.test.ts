// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Issue #641: el panel de la cuenta (`account.ts`) no ofrece el comprobante del sorteo en pantalla mientras faltan lugares
 * por mostrar: nombra a todos los ganadores, también al del premio mayor. Con el último lugar a la vista, vuelve.
 */

const { PROOF, FILA } = vi.hoisted(() => {
  const PROOF = "https://tinkazo.app/verificar.html#p=comprobante-de-prueba";
  const FILA = { organizer: "GAAA", listHash: "ab".repeat(32), count: 5, numWinners: 3, round: 4242, sealedAt: 1_700_000_000, prize: "Bici", winners: ["Ana Rojas", "Beto Mamani", "Cami Quispe"], proof: PROOF, id: "9" };
  return { PROOF, FILA };
});

vi.mock("./history", () => ({ historyOf: () => [FILA], renderHistory: () => undefined }));

async function abrirElPanel(): Promise<void> {
  const { openAccount } = await import("./account");
  openAccount({ address: "GAAA", label: "Google", name: "Ana", balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

const comprobantes = (): (string | null)[] => [...document.querySelectorAll(".acct-proof")].map((a) => a.getAttribute("href"));

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = "";
  // Lo de afuera (monedas, saldo) no contesta: lo que se mira es la lista de sorteos.
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});

afterEach(async () => {
  (await import("./account")).closeAccount(false);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  vi.unstubAllGlobals();
});

describe("el comprobante en el panel de la cuenta (issue #641)", () => {
  it("con el sorteo en pantalla y lugares por mostrar, no se ofrece", async () => {
    const { contarLugaresPorVer } = await import("./lugares-por-ver");
    contarLugaresPorVer((listHash, round) => listHash === FILA.listHash && round === FILA.round);
    await abrirElPanel();
    expect(document.querySelector(".acct-row")).not.toBeNull();
    expect(comprobantes()).toEqual([]);
  });

  it("con todos los lugares a la vista, se ofrece como siempre", async () => {
    const { contarLugaresPorVer } = await import("./lugares-por-ver");
    contarLugaresPorVer(() => false);
    await abrirElPanel();
    expect(comprobantes()).toEqual([PROOF]);
  });
});
