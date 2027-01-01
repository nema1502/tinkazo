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
const h = vi.hoisted(() => ({ filas: [] as Record<string, unknown>[] }));

vi.mock("./history", () => ({ historyOf: () => h.filas, renderHistory: () => undefined }));

async function abrirElPanel(): Promise<void> {
  const { openAccount } = await import("./account");
  openAccount({ address: "GAAA", label: "Google", name: "Ana", balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
}

const comprobantes = (): (string | null)[] => [...document.querySelectorAll(".acct-proof")].map((a) => a.getAttribute("href"));

beforeEach(() => {
  vi.resetModules();
  h.filas = [FILA];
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

  it("con el show que se cortó antes de verlo, tampoco: el comprobante dice quién ganó (#955)", async () => {
    h.filas = [{ ...FILA, vistos: 1 }];
    await abrirElPanel();
    expect(document.querySelector(".acct-row")).not.toBeNull();
    expect(comprobantes()).toEqual([]);
  });

  it("en un aparato nuevo, sin filas guardadas, Mis sorteos se abre igual: ahí se traen los de los otros (#854)", async () => {
    h.filas = [];
    history.replaceState(null, "", "/#sortear");
    await abrirElPanel();
    const ir = document.querySelector<HTMLElement>('.acct-more [data-k="all"]');
    expect(ir?.textContent).toBe("Ver Mis sorteos");
    ir?.click();
    expect(location.hash).toBe("#mis-sorteos");
    expect(document.querySelector(".acct-body")).toBeNull();
  });

  it("con todos los lugares a la vista, se ofrece como siempre", async () => {
    const { contarLugaresPorVer } = await import("./lugares-por-ver");
    contarLugaresPorVer(() => false);
    await abrirElPanel();
    expect(comprobantes()).toEqual([PROOF]);
  });

  it("con el panel abierto, el comprobante aparece solo al mostrarse el último lugar, sin perder el foco (issue #663)", async () => {
    let faltan = true;
    const m = await import("./lugares-por-ver");
    m.contarLugaresPorVer(() => faltan);
    await abrirElPanel();
    expect(comprobantes()).toEqual([]);
    const cuerpo = document.querySelector(".acct-body");
    document.querySelector<HTMLElement>('.acct-more [data-k="all"]')?.focus();
    faltan = false;
    // Lo que avisa Mis sorteos cada vez que se anota un sorteo: el último lugar completa la fila (`buildProof`, draw.ts).
    document.dispatchEvent(new CustomEvent("tinkazo:mis-sorteos"));
    expect(comprobantes()).toEqual([PROOF]);
    expect((document.activeElement as HTMLElement | null)?.dataset.k).toBe("all");
    // Solo cambia la lista: lo demás del panel queda como estaba.
    expect(document.querySelector(".acct-body")).toBe(cuerpo);
  });

  it("también cuando la marca de otra pestaña se va, y cerrado el panel no pasa nada (issue #663)", async () => {
    let faltan = true;
    const m = await import("./lugares-por-ver");
    m.contarLugaresPorVer(() => faltan);
    await abrirElPanel();
    faltan = false;
    document.dispatchEvent(new CustomEvent(m.CAMBIARON_LOS_LUGARES));
    expect(comprobantes()).toEqual([PROOF]);
    (await import("./account")).closeAccount(false);
    expect(() => document.dispatchEvent(new CustomEvent("tinkazo:mis-sorteos"))).not.toThrow();
    expect(document.querySelector(".acct-row")).toBeNull();
  });

  it("con el resultado en duda el comprobante vuelve: es la forma de revisarlo (issue #663)", async () => {
    h.filas = [{ ...FILA, noCoincide: true }];
    (await import("./lugares-por-ver")).contarLugaresPorVer(() => true);
    await abrirElPanel();
    expect(comprobantes()).toEqual([PROOF]);
  });
});
