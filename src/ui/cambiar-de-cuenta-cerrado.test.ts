// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LlaveParaLaVentana } from "../ingreso/ventana";

/**
 * Cambiar de cuenta, en el aviso del sorteo de antes, abre la cuenta o la ventana de entrar y anota que quien entre entra para
 * guardar ese sorteo. Si la persona cierra eso sin entrar, lo anotado se va en el acto y no espera cinco minutos: quien entra
 * después por otro lado ve la línea de recién entrado como siempre (issue 740). Lo que sigue el camino (Salir, Más formas de
 * entrar, abrir la otra cuenta) no lo borra.
 */

vi.mock("./history", () => ({ historyOf: () => [], renderHistory: () => undefined }));
vi.mock("./llave-sello", () => ({ laLlave: () => null, accionesSinLista: () => ({}) }));

const TU_CUENTA = { nombre: "Ana", foto: "", correo: "ana@example.org", persona: `tk:${"a".repeat(64)}`, red: "mainnet" as const };

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  localStorage.clear();
  document.body.innerHTML = '<aside id="grab-anterior"></aside>';
});
afterEach(() => vi.unstubAllEnvs());

/** El módulo del aviso, con lo que anota Cambiar de cuenta. */
async function conLaMarca(): Promise<{ sigue: () => boolean }> {
  const m = await import("./aviso-anterior-a-la-vista");
  m.marcarQueEntraParaElAviso();
  return { sigue: () => m.esperarAlAviso(() => undefined) };
}

const tocar = (selector: string): void => {
  const b = document.querySelector<HTMLElement>(selector);
  expect(b, selector).not.toBeNull();
  b?.click();
};
const conTexto = (texto: string): HTMLButtonElement | undefined => [...document.querySelectorAll<HTMLButtonElement>(".dlg-card button")].find((b) => b.textContent === texto);

describe("el panel de la cuenta", () => {
  async function abrir(alSalir = vi.fn()): Promise<typeof alSalir> {
    const { openAccount } = await import("./account");
    openAccount({ address: "GAAA", label: "Google", name: "Ana", balance: 0, onDisconnect: alSalir, onFund: () => undefined });
    return alSalir;
  }

  it("cerrarlo con la X borra lo anotado", async () => {
    const marca = await conLaMarca();
    await abrir();
    tocar('.acct-card [data-k="x"]');
    expect(marca.sigue()).toBe(false);
  });

  it("cerrarlo con Escape, también", async () => {
    const marca = await conLaMarca();
    await abrir();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".acct-card")).toBeNull();
    expect(marca.sigue()).toBe(false);
  });

  it("Salir es el camino para entrar con la otra: lo anotado queda", async () => {
    const marca = await conLaMarca();
    const alSalir = await abrir();
    tocar('.acct-card [data-k="out"]');
    expect(alSalir).toHaveBeenCalledTimes(1);
    expect(marca.sigue()).toBe(true);
  });
});

describe("Tu cuenta, con el ingreso propio", () => {
  async function abrir(salir = vi.fn()): Promise<typeof salir> {
    const { abrirTuCuenta } = await import("../ingreso/cuenta");
    abrirTuCuenta({ ...TU_CUENTA, salir });
    return salir;
  }

  it("cerrarla borra lo anotado", async () => {
    const marca = await conLaMarca();
    await abrir();
    tocar('.dlg-card [data-dlg="x"]');
    expect(marca.sigue()).toBe(false);
  });

  it("Salir y abrir la cuenta de Google siguen el camino: lo anotado queda", async () => {
    const marca = await conLaMarca();
    const salir = await abrir();
    conTexto("Salir o cambiar de cuenta")?.click();
    expect(salir).toHaveBeenCalledTimes(1);
    expect(marca.sigue()).toBe(true);

    const otra = await conLaMarca();
    await abrir();
    tocar("#in-mi-plata");
    tocar(".dlg-card .dlg-main");
    expect(document.querySelector(".dlg-card")).toBeNull();
    expect(otra.sigue()).toBe(true);
  });
});

describe("la ventana de entrar del ingreso propio", () => {
  const llave = { montarIngreso: () => ({ sacar: () => undefined, reintentar: () => undefined, repintar: () => undefined }), cliente: {}, clienteDeGoogle: "x.apps.googleusercontent.com", red: "mainnet" } as unknown as LlaveParaLaVentana;
  async function abrir(otrasFormas = vi.fn()): Promise<typeof otrasFormas> {
    const { abrirVentanaDeEntrar } = await import("../ingreso/ventana");
    abrirVentanaDeEntrar({ modo: "entrar", llave, alEntrar: () => undefined, otrasFormas });
    return otrasFormas;
  }

  it("cerrarla sin entrar borra lo anotado", async () => {
    const marca = await conLaMarca();
    await abrir();
    tocar('.dlg-card [data-dlg="x"]');
    expect(marca.sigue()).toBe(false);
  });

  it("Más formas de entrar sigue el camino: lo anotado queda", async () => {
    const marca = await conLaMarca();
    const otras = await abrir();
    tocar(".dlg-pie .login-modo");
    expect(otras).toHaveBeenCalledTimes(1);
    expect(marca.sigue()).toBe(true);
  });
});
