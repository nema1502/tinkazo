// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La cuenta abierta en el otro modo, en `wallet-ui.ts` de verdad (nema1502/tinkazo#90).
 *
 * La sesión se guarda por red: quien ya entró en Oficial y llega a Prueba sin
 * sesión (una pestaña nueva, un cupón, el celular de un equipo) ve "Entrar"
 * como si no hubiera entrado nunca. Si no hay sesión en este modo pero queda
 * cuenta guardada de Oficial, la ventana de entrar lo ofrece con un botón
 * secundario debajo de Google: Ir a Oficial. Una cuenta guardada de Prueba no se
 * ofrece desde Oficial. Entrar va siempre directo a Google: la ventana se abre
 * solo desde la cabecera o desde Entrar para sellar. Desde el 16 de diciembre de
 * 2026 la ficha ya no lo dice con una línea arriba de la lista.
 *
 * Solo se lee si existe la marca: nunca se abre acá la sesión de la otra red.
 */

const h = vi.hoisted(() => ({
  hayModo: true,
  red: "testnet" as "mainnet" | "testnet",
  pollar: false,
  /** Si el plan B del ingreso ya fue elegido (`sin-cuenta.ts`). */
  sinCuenta: false,
  pasar: vi.fn(),
  /** Lo que devuelve la ventana de Google: la cuenta, o una espera sin fin. */
  conectar: vi.fn<() => Promise<string>>(() => new Promise<string>(() => undefined)),
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get hayModoOficial() {
      return h.hayModo;
    },
    anchoringAvailable: true,
    get network() {
      return { ...o.network, name: h.red, contractId: "CREAL" };
    },
  };
});
vi.mock("../stellar/pollar-config", async (orig) => ({
  ...(await orig<typeof import("../stellar/pollar-config")>()),
  hasPollarKey: () => h.pollar,
}));
const MAIN = "Public Global Stellar Network ; September 2015";
const TEST = "Test SDF Network ; September 2015";
const DIR = "GDVZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";

vi.mock("../stellar/wallet-lite", () => ({
  freighterWallet: {
    kind: "external",
    label: "Varial",
    restore: async () => DIR,
    networkPassphrase: async () => (h.red === "mainnet" ? MAIN : TEST),
  },
  freighterAllowed: () => Promise.resolve(true),
  freighterInstalled: async () => true,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: () => undefined,
  activeWallet: () => null,
  xlmBalance: async () => 10,
}));
vi.mock("../stellar/wallet-pollar", () => ({
  pollarConfigured: () => false,
  submitsItself: () => false,
  precargarSdk: () => undefined,
  pollarWallet: {
    kind: "external",
    label: "Google",
    hayMarca: () => false,
    restore: async () => null,
    connect: () => h.conectar(),
    networkPassphrase: async () => (h.red === "mainnet" ? MAIN : TEST),
  },
}));
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("../contar", () => ({ contarEntrada: () => undefined, contarUnaVez: () => undefined, origenActual: () => "home", tomarEntrada: () => undefined }));
vi.mock("./modo-ui", () => ({ pasarAModo: (...a: unknown[]) => h.pasar(...a), abrirHojaDeModo: () => undefined }));
// El plan B del ingreso ya elegido (`sin-cuenta.ts` lo dice por su marca), solo en la prueba que lo pide: un `vi.doMock`
// quedaba puesto para las pruebas que venían después.
vi.mock("./sin-cuenta", async (orig) => ({ ...(await orig<typeof import("./sin-cuenta")>()), sinCuentaElegido: () => h.sinCuenta }));

type Ui = typeof import("./wallet-ui");

beforeEach(() => {
  vi.resetModules();
  h.hayModo = true;
  h.red = "testnet";
  h.pollar = false;
  h.sinCuenta = false;
  h.pasar.mockReset();
  h.conectar.mockReset();
  h.conectar.mockImplementation(() => new Promise<string>(() => undefined));
  localStorage.clear();
  sessionStorage.clear();
  // Lo que la página prepara con el "load" (Freighter y Pollar) no es de estas pruebas.
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  document.body.innerHTML = `<div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div><button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>`;
});

/** La puerta del sorteo, tal como quedó después de abrir la página. */
const puerta = (): { texto: string; botones: string[] } => {
  const gate = document.getElementById("gate");
  return {
    texto: (gate?.textContent ?? "").trim(),
    botones: [...(gate?.querySelectorAll("button") ?? [])].map((b) => b.textContent ?? ""),
  };
};

const chip = (): { texto: string; aria: string } => {
  const el = document.querySelector<HTMLElement>('#wallet-box [data-estado="fuera"]');
  return { texto: el?.textContent?.trim() ?? "", aria: el?.getAttribute("aria-label") ?? "" };
};

/** Abre la página (con las marcas de sesión ya puestas, si las hubo). */
async function alAbrir(): Promise<{ ui: Ui; t: (k: string) => string }> {
  const ui = await import("./wallet-ui");
  const { t } = await import("../i18n");
  ui.initWalletUI();
  return { ui, t };
}

const conMarcaDelOtroModo = (): void => {
  h.pollar = true;
  localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
};

const ventana = (): Element | null => document.querySelector(".ent-velo.in-ventana");
/** La ventana de entrar, abierta desde el chip de la cabecera. */
async function ventanaDesdeElChip(): Promise<Element | null> {
  document.querySelector<HTMLButtonElement>('#wallet-box [data-estado="fuera"]')?.click();
  await vi.waitFor(() => expect(ventana()).not.toBeNull());
  return ventana();
}
/** Entrar por la ventana con Google, como desde la portada. */
async function conGoogle(ui: Ui): Promise<void> {
  await ui.entrar({ conTerminos: true });
  await vi.waitFor(() => expect(document.querySelector(".login-google")).not.toBeNull());
  document.querySelector<HTMLButtonElement>(".login-google")?.click();
}

describe("la cuenta abierta en el otro modo: pasar de modo es de la hoja del modo, y la ventana de entrar no lo mezcla", () => {
  it("en Prueba con la cuenta de Oficial guardada, la ficha no dice nada y la ventana solo ofrece entrar", async () => {
    conMarcaDelOtroModo();
    const { t } = await alAbrir();
    expect(puerta().texto).toBe("");
    expect(puerta().botones).toEqual([]);
    expect((await ventanaDesdeElChip())?.textContent).not.toContain(t("netMain"));
    expect(h.pasar).not.toHaveBeenCalled();
  });

  it("quien pasó de modo para entrar ve la ventana abrirse sola, aunque quede la otra cuenta guardada", async () => {
    // Pasar de modo deja la marca de entrar y, al recargar, la página llama a pedirEntrar (main.ts).
    h.red = "mainnet";
    h.pollar = true;
    localStorage.setItem("tinkazo.session.kind.testnet", "google");
    const { ui, t } = await alAbrir();
    ui.pedirEntrar();
    await vi.waitFor(() => expect(ventana()).not.toBeNull());
    expect(puerta().botones).toEqual([]);
    expect(chip().texto).toContain(t("cuentaEntrar"));
    expect(chip().texto).not.toContain(t("netTest"));
  });

  it("en los dos modos Entrar abre la ventana, y Google sale recién del toque en su botón", async () => {
    for (const red of ["testnet", "mainnet"] as const) {
      h.red = red;
      h.pollar = true;
      h.conectar.mockClear();
      vi.resetModules();
      const { ui } = await alAbrir();
      await ui.entrar();
      await vi.waitFor(() => expect(ventana()).not.toBeNull());
      expect(h.conectar).not.toHaveBeenCalled();
      document.querySelector<HTMLButtonElement>(".login-google")?.click();
      await vi.waitFor(() => expect(h.conectar).toHaveBeenCalledTimes(1));
      ventana()?.remove();
    }
  });

  it("en Oficial la ventana lleva los términos que se aceptan al entrar, y en Prueba no hay nada que aceptar", async () => {
    h.red = "mainnet";
    h.pollar = true;
    await alAbrir();
    const deOficial = await ventanaDesdeElChip();
    expect(deOficial?.querySelector(".ent-legal a")?.getAttribute("href")).toBe("/terminos.html");
    expect(deOficial?.querySelector<HTMLElement>(".ent-legal")?.hidden).toBe(false);
  });

  it("sin cuenta guardada en el otro modo, la puerta no aparece y la cabecera pide entrar, como siempre", async () => {
    const { t } = await alAbrir();
    expect(puerta().texto).toBe("");
    expect(puerta().botones).toEqual([]);
    expect(chip().texto).toContain(t("cuentaEntrar"));
  });

  it("sin modo Oficial para ofrecer, la puerta y la cabecera se quedan como siempre", async () => {
    h.hayModo = false;
    localStorage.setItem("tinkazo.session.kind.mainnet", "guest");
    const { t } = await alAbrir();
    expect(puerta().texto).toBe("");
    expect(chip().texto).toContain(t("cuentaEntrar"));
    // Sin contrato en Oficial, Oficial no existe: no se ofrece llegar a un modo que no está.
    expect(chip().aria).not.toContain(t("netMain"));
  });

  it("mientras la sesión de este modo vuelve, la puerta dice Retomando y no manda a ningún modo", async () => {
    // Una sesión de este modo guardada: al abrir, retoma, y la puerta no se repinta; el chip dice "Retomando…".
    localStorage.setItem(`tinkazo.session.kind.${h.red}`, "freighter");
    conMarcaDelOtroModo();
    const ui = await import("./wallet-ui");
    const { t } = await import("../i18n");
    // Sin esperar: la retoma le gana a nada que la página vuelva a pintarse.
    ui.initWalletUI();
    expect(ui.estadoDeLaCuenta().estado).toBe("retomando");
    expect(puerta().texto).toContain(t("gateRetomando"));
    expect(puerta().botones).toEqual([]);
    expect(document.querySelector('#wallet-box [data-estado="retomando"]')?.textContent).toContain(t("cuentaRetomando"));
  });

  it("con el plan B del ingreso elegido, la puerta no aparece y la cabecera pide entrar, como siempre", async () => {
    h.sinCuenta = true;
    conMarcaDelOtroModo();
    const { t } = await alAbrir();
    expect(puerta().texto).toBe("");
    expect(chip().texto).toContain(t("cuentaEntrar"));
  });

  it("quien ya tiene sesión en este modo no ve la puerta del otro modo: la suya está acá", async () => {
    h.red = "mainnet";
    const ui = await import("./wallet-ui");
    const t = (await import("../i18n")).t;
    // La sesión de Oficial vuelve: guardada de Oficial y Freighter que da el paso.
    localStorage.setItem(`tinkazo.session.kind.${h.red}`, "freighter");
    localStorage.setItem("tinkazo.session.kind.testnet", "guest");
    ui.initWalletUI();
    await vi.waitFor(() => expect(ui.estadoDeLaCuenta().estado).toBe("dentro"), { timeout: 5000 });
    // Con la sesión, la puerta que decía Retomando se esconde: queda su texto, pero no se ve.
    expect(document.getElementById("gate")?.style.display).toBe("none");
    expect(document.querySelector('[data-estado="fuera"]')).toBeNull();
  });
});

describe("la cabecera con la cuenta abierta en el otro modo", () => {
  it("en Prueba con la cuenta de Oficial guardada, el chip pide entrar y tocarlo abre la entrada", async () => {
    conMarcaDelOtroModo();
    const { t } = await alAbrir();
    expect(chip().texto).toContain(t("cuentaEntrar"));
    expect(chip().aria).toBe(t("cuentaEntrarAria"));
    document.querySelector<HTMLButtonElement>('#wallet-box [data-estado="fuera"]')?.click();
    await vi.waitFor(() => expect(ventana()).not.toBeNull());
    expect(h.pasar).not.toHaveBeenCalled();
  });

  it("en Oficial con la cuenta de Prueba guardada, el chip pide entrar y tocarlo abre la entrada", async () => {
    h.red = "mainnet";
    localStorage.setItem("tinkazo.session.kind.testnet", "guest");
    const { t } = await alAbrir();
    expect(chip().texto).toContain(t("cuentaEntrar"));
    document.querySelector<HTMLButtonElement>('#wallet-box [data-estado="fuera"]')?.click();
    await vi.waitFor(() => expect(ventana()).not.toBeNull());
    expect(h.pasar).not.toHaveBeenCalled();
  });
});

describe("los términos quedan aceptados solo donde la línea estaba a la vista", () => {
  const aceptados = (): boolean => localStorage.getItem("tinkazo.terminos") !== null;
  /** Abre la página y espera a que termine de mirar si había sesión: recién ahí se toca Entrar. */
  const abiertaYQuieta = async (): Promise<{ ui: Ui; t: (k: string) => string }> => {
    const r = await alAbrir();
    await vi.waitFor(() => expect(r.ui.estadoDeLaCuenta().estado).toBe("fuera"));
    await new Promise((listo) => setTimeout(listo, 50));
    return r;
  };
  const conCuentaNueva = (): void => {
    h.red = "mainnet";
    h.pollar = true;
    h.conectar.mockImplementation(async () => DIR);
  };

  it("Entrar sin la línea a la vista (una campaña, entrar de nuevo) no los anota", async () => {
    conCuentaNueva();
    const { ui } = await abiertaYQuieta();
    await ui.entrar({ soloGoogle: true });
    expect(ui.currentSession()?.address).toBe(DIR);
    expect(aceptados()).toBe(false);
  });

  it("Entrar por la ventana, que lleva la línea en Oficial, los anota", async () => {
    conCuentaNueva();
    const { ui } = await abiertaYQuieta();
    await conGoogle(ui);
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(DIR));
    expect(aceptados()).toBe(true);
  });

  it("en Prueba no hay nada que aceptar: entrar no anota nada", async () => {
    h.pollar = true;
    h.conectar.mockImplementation(async () => DIR);
    const { ui } = await abiertaYQuieta();
    await conGoogle(ui);
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(DIR));
    expect(aceptados()).toBe(false);
  });
});
