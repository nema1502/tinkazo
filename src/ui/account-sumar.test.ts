// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Sumar sorteos y Tengo un cupón en Tu cuenta (`account.ts`): salen en la red principal, con una cuenta de Google o de
 * correo, el acceso por cupón a la vista y fuera de la demo, el ensayo y el stand. No salen en Prueba, con Varial, con la
 * cuenta de prueba ni en la demo. En un aparato que sella con la llave salen solo si el portero tiene el cupón y la compra con la
 * llave (#552). Abren la hoja desde Tu cuenta y el campo del cupón.
 */

const h = vi.hoisted(() => ({
  red: "mainnet",
  alta: true,
  sinGrabar: false,
  aplica: true,
  sumar: vi.fn(async () => false),
  cupon: vi.fn(async (_desde: string) => false),
  noCargo: vi.fn(),
}));

vi.mock("./history", () => ({ historyOf: () => [], renderHistory: () => undefined }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
vi.mock("../stellar/alta-config", async (orig) => ({ ...(await orig<typeof import("../stellar/alta-config")>()), altaActiva: () => h.alta }));
vi.mock("../ensayo-modo", async (orig) => ({ ...(await orig<typeof import("../ensayo-modo")>()), sinGrabar: () => h.sinGrabar }));
vi.mock("./cuenta-lista-flujo", () => ({ abrirSumarSorteos: h.sumar, abrirElCupon: h.cupon, aplica: () => h.aplica }));
vi.mock("./aviso-no-cargo", async (orig) => ({ ...(await orig<typeof import("./aviso-no-cargo")>()), avisarQueNoCargo: h.noCargo }));

async function abrirElPanel(label = "Google"): Promise<void> {
  const { openAccount, closeAccount } = await import("./account");
  closeAccount(false);
  openAccount({ address: "GAAA", label, name: "Ana", balance: 0, onDisconnect: () => undefined, onFund: () => undefined });
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
}

const boton = (k: string): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>(`.acct-card [data-k="${k}"]`);

beforeEach(() => {
  h.red = "mainnet";
  h.alta = true;
  h.sinGrabar = false;
  h.aplica = true;
  h.sumar.mockClear();
  h.cupon.mockClear();
  h.noCargo.mockClear();
  localStorage.clear();
  document.body.innerHTML = "";
});
afterEach(async () => {
  const { closeAccount } = await import("./account");
  closeAccount(false);
  vi.unstubAllEnvs();
});

describe("Sumar sorteos en Tu cuenta", () => {
  it.each(["Google", "Email"])("con %s en la red principal salen los dos, con su ícono, y abren la hoja y el cupón", async (label) => {
    await abrirElPanel(label);
    expect(boton("sumar")?.textContent).toBe("Sumar sorteos");
    expect(boton("sumar")?.dataset.ico).toBe("mas");
    expect(boton("cupon")?.textContent).toBe("Tengo un cupón");
    expect(boton("cupon")?.dataset.ico).toBe("etiqueta");
    boton("sumar")?.click();
    await vi.waitFor(() => expect(h.sumar).toHaveBeenCalledWith({ desde: "cuenta" }));
    expect(document.querySelector(".acct-card")).toBeNull();
    await abrirElPanel(label);
    boton("cupon")?.click();
    // Desde Tu cuenta nadie está sellando: el campo del cupón se abre como al entrar.
    await vi.waitFor(() => expect(h.cupon).toHaveBeenCalledWith("cuenta"));
  });

  it("no salen en Prueba, con Varial, con la cuenta de prueba, sin el acceso por cupón ni en la demo", async () => {
    const casos: [string, () => void][] = [
      ["Google", () => (h.red = "testnet")],
      ["Varial", () => undefined],
      ["Freighter", () => undefined],
      ["Prueba", () => undefined],
      ["Google", () => (h.alta = false)],
      ["Google", () => (h.sinGrabar = true)],
    ];
    for (const [label, poner] of casos) {
      h.red = "mainnet";
      h.alta = true;
      h.sinGrabar = false;
      poner();
      await abrirElPanel(label);
      expect(boton("sumar"), label).toBeNull();
      expect(boton("cupon"), label).toBeNull();
    }
  });

  it.each(["sumar", "cupon"])("si lo que abre %s no baja, lo dice y Tu cuenta queda abierta", async (k) => {
    vi.doMock("./cuenta-lista-flujo", () => {
      throw new Error("sin red");
    });
    try {
      await abrirElPanel();
      boton(k)?.click();
      await vi.waitFor(() => expect(h.noCargo).toHaveBeenCalledTimes(1));
      expect(document.querySelector(".acct-card")).not.toBeNull();
      expect(h.sumar).not.toHaveBeenCalled();
      expect(h.cupon).not.toHaveBeenCalled();
    } finally {
      vi.doMock("./cuenta-lista-flujo", () => ({ abrirSumarSorteos: h.sumar, abrirElCupon: h.cupon, aplica: () => h.aplica }));
    }
  });

  it.each(["sumar", "cupon"])("sin la sesión de la cuenta viva, %s no cierra Tu cuenta: lo dice y queda abierta", async (k) => {
    h.aplica = false;
    await abrirElPanel();
    boton(k)?.click();
    await vi.waitFor(() => expect(h.noCargo).toHaveBeenCalledTimes(1));
    expect(document.querySelector(".acct-card")).not.toBeNull();
    expect(h.sumar).not.toHaveBeenCalled();
    expect(h.cupon).not.toHaveBeenCalled();
  });

  /** Este aparato sella con la llave de Ana (lo que guarda el navegador), y lo que el portero atiende con la llave (null: no se sabe). */
  async function conLaLlave(conoce: { cupon: boolean; venta: boolean } | null | Promise<never>): Promise<void> {
    vi.stubEnv("VITE_LLAVE", "1");
    vi.doMock("./llave-sello", () => ({ llaveEnElPanel: vi.fn() }));
    vi.doMock("./llave-comprado", () => ({ conoceLoComprado: () => Promise.resolve(conoce) }));
    const [{ claveDeLasCuentas }, { marcaPara }, { network }] = await Promise.all([import("../llave/sin-resolver"), import("../llave/dueno"), import("../stellar/config")]);
    localStorage.setItem(claveDeLasCuentas(network.name), JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", dueno: marcaPara("GAAA") }]));
  }

  it("en un aparato que sella con la llave no salen si el portero no tiene el cupón y la compra con la llave", async () => {
    await conLaLlave({ cupon: false, venta: false });
    await abrirElPanel("Google");
    await new Promise((r) => setTimeout(r, 20));
    expect(boton("sumar")).toBeNull();
    expect(boton("cupon")).toBeNull();
    vi.doUnmock("./llave-sello");
    vi.doUnmock("./llave-comprado");
  });

  it("en un aparato que sella con la llave salen si el portero los tiene, y abren la hoja y el cupón como siempre", async () => {
    await conLaLlave({ cupon: true, venta: true });
    await abrirElPanel("Google");
    await vi.waitFor(() => expect(boton("sumar")?.textContent).toBe("Sumar sorteos"));
    expect(boton("cupon")?.textContent).toBe("Tengo un cupón");
    boton("cupon")?.click();
    await vi.waitFor(() => expect(h.cupon).toHaveBeenCalledWith("cuenta"));
    // Y si después el portero deja de tenerlos (se volvió a una versión anterior), se esconden de nuevo.
    vi.doMock("./llave-comprado", () => ({ conoceLoComprado: async () => ({ cupon: false, venta: false }) }));
    await abrirElPanel("Google");
    await vi.waitFor(() => expect(boton("sumar")).toBeNull());
    vi.doUnmock("./llave-sello");
    vi.doUnmock("./llave-comprado");
  });

  it("con la venta y sin el cupón en el portero, sale Sumar sorteos solo: Tengo un cupón llevaría el cupón a la cuenta de Google", async () => {
    await conLaLlave({ cupon: false, venta: true });
    await abrirElPanel("Google");
    await vi.waitFor(() => expect(boton("sumar")?.textContent).toBe("Sumar sorteos"));
    expect(boton("cupon")).toBeNull();
    vi.doUnmock("./llave-sello");
    vi.doUnmock("./llave-comprado");
  });

  it("si la pregunta no sabe (no contestó a tiempo), Tu cuenta sigue con lo último que se supo: no esconde Sumar sorteos", async () => {
    vi.resetModules();
    sessionStorage.clear();
    const [{ recordarLoQueAtiende }, { network }] = await Promise.all([import("../llave/sin-resolver"), import("../stellar/config")]);
    recordarLoQueAtiende(network.name, { cupon: true, venta: true }, Date.now(), sessionStorage);
    await conLaLlave(null);
    await abrirElPanel("Google");
    expect(boton("sumar")?.textContent).toBe("Sumar sorteos");
    await new Promise((r) => setTimeout(r, 20));
    expect(boton("sumar")?.textContent).toBe("Sumar sorteos");
    expect(boton("cupon")?.textContent).toBe("Tengo un cupón");
    sessionStorage.clear();
    vi.doUnmock("./llave-sello");
    vi.doUnmock("./llave-comprado");
  });

  it("cuando la respuesta llega después, suma solo la fila de Sumar sorteos, debajo de la red, sin volver a pintar el panel", async () => {
    vi.resetModules();
    sessionStorage.clear();
    let contestar: (v: { cupon: boolean; venta: boolean }) => void = () => undefined;
    await conLaLlave(new Promise<{ cupon: boolean; venta: boolean }>((r) => (contestar = r)) as unknown as Promise<never>);
    await abrirElPanel("Google");
    expect(boton("sumar")).toBeNull();
    const sonido = boton("sound");
    const cuerpo = document.querySelector(".acct-card .acct-body");
    contestar({ cupon: true, venta: true });
    await vi.waitFor(() => expect(boton("sumar")?.textContent).toBe("Sumar sorteos"));
    expect(boton("cupon")?.textContent).toBe("Tengo un cupón");
    expect(sonido?.isConnected).toBe(true);
    expect(document.querySelector(".acct-card .acct-body")).toBe(cuerpo);
    expect(document.querySelector(".acct-body > .acct-sec + .acct-sumar")).not.toBeNull();
    expect(document.querySelectorAll(".acct-sumar")).toHaveLength(1);
    sessionStorage.clear();
    vi.doUnmock("./llave-sello");
    vi.doUnmock("./llave-comprado");
  });

  it("lo que el portero contestó en esta pestaña sale desde el primer pintado, sin esperar la pregunta: Tu cuenta no salta", async () => {
    // Una página nueva: Tu cuenta todavía no miró nada.
    vi.resetModules();
    const [{ recordarLoQueAtiende }, { network }] = await Promise.all([import("../llave/sin-resolver"), import("../stellar/config")]);
    recordarLoQueAtiende(network.name, { cupon: true, venta: true }, Date.now(), sessionStorage);
    // La pregunta no contesta nunca: lo que sale, sale por lo recordado.
    await conLaLlave(new Promise<never>(() => undefined));
    await abrirElPanel("Google");
    expect(boton("sumar")?.textContent).toBe("Sumar sorteos");
    expect(boton("cupon")?.textContent).toBe("Tengo un cupón");
    sessionStorage.clear();
    vi.doUnmock("./llave-sello");
    vi.doUnmock("./llave-comprado");
  });
});
