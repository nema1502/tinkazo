// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Avisame de novedades (#861) en el panel de quien entró con el código de su correo: con su sesión, y la misma casilla al repintar. */

const h = vi.hoisted(() => ({ pide: vi.fn() }));
vi.mock("./history", () => ({ historyOf: () => [], renderHistory: () => undefined }));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { tokenDeSesion: async () => "tok" } }));
vi.mock("../llave/carga", () => ({ cargarLlave: async () => ({ contextoDelArmado: () => ({ cliente: { contacto: h.pide } }) }) }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet" } };
});

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = "";
  h.pide.mockReset().mockResolvedValue({ guardado: true, novedades: false });
});
afterEach(async () => {
  (await import("./account")).closeAccount(false);
  vi.unstubAllEnvs();
});

async function abrir(label: string): Promise<typeof import("./account")> {
  const m = await import("./account");
  m.openAccount({ address: "GAAA", label, balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  return m;
}
const casilla = (): HTMLInputElement | null => document.querySelector<HTMLInputElement>(".acct-body > .in-novedades input");

it("se ve si está guardada, se cambia con su sesión, y al repintar es la misma con el foco donde estaba", async () => {
  const m = await abrir("Email");
  await vi.waitFor(() => expect(casilla()).not.toBeNull());
  const suya = casilla() as HTMLInputElement;
  suya.focus();
  suya.click();
  await vi.waitFor(() => expect(h.pide).toHaveBeenLastCalledWith("tok", { cambio: { novedades: true, frase: "1" } }));
  m.actualizarSaldo("GAAA", 5);
  expect(casilla()).toBe(suya);
  expect(document.activeElement).toBe(suya);
});

it("con el Google del proveedor también, y a quien no está guardada no se le ve nada", async () => {
  await abrir("Google");
  await vi.waitFor(() => expect(casilla()).not.toBeNull());
  (await import("./account")).closeAccount(false);
  document.body.innerHTML = "";
  h.pide.mockClear().mockResolvedValue({ guardado: false, novedades: false });
  await abrir("Google");
  await vi.waitFor(() => expect(h.pide).toHaveBeenCalledTimes(1));
  await new Promise((listo) => setTimeout(listo, 0));
  expect(casilla()).toBeNull();
  expect(document.querySelector<HTMLElement>(".in-novedades")?.hidden).toBe(true);
});

it("al cambiarla, lo que había quedado sin mandar de esa cuenta ya no sale", async () => {
  const { dejarPorGuardar, porGuardar } = await import("../ingreso/por-guardar");
  dejarPorGuardar("GAAA", { version: "1", idioma: "es", aparato: "compu", novedades: true });
  await abrir("Email");
  await vi.waitFor(() => expect(casilla()).not.toBeNull());
  expect(porGuardar("GAAA")).not.toBeNull();
  casilla()?.click();
  await vi.waitFor(() => expect(porGuardar("GAAA")).toBeNull());
});

it("a quien entró de otra forma no se le pregunta nada", async () => {
  await abrir("Freighter");
  expect(document.querySelector(".in-novedades")).toBeNull();
  expect(h.pide).not.toHaveBeenCalled();
});
