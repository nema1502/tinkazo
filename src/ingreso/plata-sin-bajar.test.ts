// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

/**
 * Mis dólares cuando una de sus ventanas no se pudo bajar (#725): el navegador recuerda esa falla hasta recargar, así que se ofrece volver a
 * cargar la página, y no un Probar de nuevo que no puede salir bien.
 */
const ANA = `tk:${"a".repeat(64)}`;
const G = `G${"A".repeat(55)}`;
vi.mock("../stellar/config", async (orig) => ({ ...(await orig<typeof import("../stellar/config")>()), network: { name: "mainnet" } }));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { restore: async () => G, pedirElCorreoOtraVez: async () => G, connect: async () => G, profile: () => ({ mail: "ana@example.org" }) } }));
vi.mock("../ui/wallet-ui", () => ({ currentSession: () => ({ label: "Tinkazo", address: ANA, mail: "ana@example.org" }) }));
vi.mock("./resultado-cerrado", () => ({ enPlenoMomento: () => false }));
vi.mock("../stellar/cuenta-config", async (real) => ({ ...(await real<typeof import("../stellar/cuenta-config")>()), modoDeRampa: () => "premios" }));
vi.mock("../ui/cuenta-que-paga", () => ({ retomarLaQuePaga: async () => null, soltarLaGuardada: () => undefined, soltarLaGuardadaSiEstaLibre: () => true, volverALaPropia: () => undefined }));
vi.mock("../ui/mandar-usdc", () => ({}));
vi.mock("../ui/saldo", () => {
  throw new Error("sin red");
});
const { irAMisDolares } = await import("./plata");
const { ponerLoDeAntes } = await import("./las-de-antes");

afterEach(() => vi.unstubAllGlobals());

it("ofrece volver a cargar la página", async () => {
  ponerLoDeAntes(ANA, { cuentas: [G], marcas: [] });
  const reload = vi.fn();
  vi.stubGlobal("location", { reload });
  const va = irAMisDolares({}, async () => undefined);
  const hoja = (): HTMLElement | null => document.querySelector('[data-hoja="mis-dolares"]');
  const boton = (): HTMLButtonElement | null => hoja()?.querySelector<HTMLButtonElement>(".dlg-pie:not([hidden]) .tecla") ?? null;
  await vi.waitFor(() => expect(boton()?.textContent).toBe("Volver a cargar"));
  expect(hoja()?.textContent).toContain("No hubo respuesta");
  boton()?.click();
  expect(reload).toHaveBeenCalledTimes(1);
  hoja()?.querySelector<HTMLElement>('[data-dlg="x"]')?.click();
  await va;
});
