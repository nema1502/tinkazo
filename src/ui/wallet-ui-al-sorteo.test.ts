// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardarCupon } from "../stellar/cupon-guardado";
import { pedirPasoDelCupon } from "./cupon-paso";

/**
 * Lo que dice la página al entrar con una cuenta nueva de Google en Oficial (`wallet-ui.ts`), según
 * `VITE_CUENTA_AL_SORTEO`. Apagada, como siempre: la entrada no se anuncia abajo porque el paso de la cuenta se abre
 * enseguida y lo dice él, y la etapa «se abrió» se cuenta cuando el paso se abre. Prendida, el paso espera al primer
 * sello: la entrada se anuncia enseguida, como con cualquier cuenta, y al entrar no se cuenta nada del paso.
 *
 * Simulados: el proveedor de cuentas (una billetera que entra sola y cuya cuenta todavía se está creando), el flujo del
 * paso (la prueba decide qué devuelve y cuándo) y los contadores.
 */

const DIR = "GDVZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";

const h = vi.hoisted(() => ({
  activa: null as unknown,
  nombre: "Ana",
  marca: "Google",
  revisar: vi.fn(),
  contar: vi.fn(),
  frase: "",
  activacion: "falta" as string,
  saldo: 10,
  pollar: null as null | { submitsItself: boolean },
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  h.frase = o.network.networkPassphrase;
  return {
    ...o,
    hayModoOficial: true,
    anchoringAvailable: true,
    get network() {
      return { ...o.network, name: "mainnet", contractId: "CREAL" };
    },
  };
});
vi.mock("../stellar/pollar-config", async (orig) => ({
  ...(await orig<typeof import("../stellar/pollar-config")>()),
  hasPollarKey: () => true,
}));
vi.mock("../stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("../stellar/wallet-lite")>()),
  freighterInstalled: async () => false,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: (w: unknown) => void (h.activa = w),
  activeWallet: () => h.activa,
  xlmBalance: async () => h.saldo,
}));
vi.mock("../stellar/wallet-pollar", () => {
  const pollarWallet = {
    kind: "external",
    get label() { return h.marca; },
    submitsItself: true,
    address: null as string | null,
    connect: async (): Promise<string> => {
      pollarWallet.address = DIR;
      return DIR;
    },
    networkPassphrase: async (): Promise<string> => h.frase,
    profile: () => ({ name: h.nombre, avatar: "", mail: "ana@gmail.com" }),
    // La cuenta nueva: el kit la está creando.
    estadoOficialLocal: () => ({ activacion: h.activacion, proteccion: "no-se-sabe" }),
    estadoOficial: async () => ({ activacion: "falta", proteccion: "falta" }),
    restore: async () => null,
    hayMarca: () => false,
    disconnect: async () => undefined,
  };
  h.pollar = pollarWallet;
  return {
    pollarWallet,
    pollarConfigured: () => false,
    submitsItself: (w: unknown) => (w as { submitsItself?: unknown } | null)?.submitsItself === true,
    precargarSdk: () => undefined,
  };
});
vi.mock("./cuenta-lista-flujo", () => ({ revisarCuentaOficial: (...a: unknown[]) => h.revisar(...a) }));
vi.mock("./contadores", async (orig) => ({
  ...(await orig<typeof import("./contadores")>()),
  contarPasoOficial: (...a: unknown[]) => h.contar(...a),
  contarEntradaConRed: () => true,
}));
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => undefined, abrirHojaDeModo: () => undefined }));

const aviso = (): string => document.getElementById("cuenta-aviso")?.textContent ?? "";
const asentar = async (): Promise<void> => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  h.activa = null;
  h.nombre = "Ana";
  h.marca = "Google";
  h.revisar.mockReset();
  h.activacion = "falta";
  h.saldo = 10;
  if (h.pollar) h.pollar.submitsItself = true;
  h.contar.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div><button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
  for (const m of ["log", "info", "warn", "debug"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function entrarConGoogle(): Promise<{ ui: typeof import("./wallet-ui"); t: typeof import("../i18n").t }> {
  const ui = await import("./wallet-ui");
  const { t } = await import("../i18n");
  await ui.entrar({ soloGoogle: true });
  await asentar();
  return { ui, t };
}

describe("al entrar con una cuenta nueva en Oficial", () => {
  it.each([
    ["Google", "$&{n}Varial", "Entraste con Google como $&{n}Varial"],
    ["Albedo", "Ana", "Entraste con Albedo"],
  ])("anuncia el nombre y la marca de %s como texto literal", async (marca, nombre, esperado) => {
    localStorage.setItem("tinkazo.lang", "es");
    h.nombre = nombre;
    h.marca = marca;
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    h.revisar.mockResolvedValue(false);
    await entrarConGoogle();
    expect(aviso()).toBe(esperado);
  });

  it("prendida: la entrada se anuncia enseguida, y al entrar no se cuenta que se abrió el paso", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    // El flujo todavía no contestó: la entrada ya está dicha igual.
    h.revisar.mockReturnValue(new Promise(() => undefined));
    const { ui } = await entrarConGoogle();
    expect(ui.currentSession()?.address).toBe(DIR);
    expect(aviso()).toContain("Ana");
    expect(h.revisar).toHaveBeenCalledWith("entrada");
    expect(h.contar).not.toHaveBeenCalled();
  });

  it("prendida, cuando el flujo dice que no abrió nada: la entrada queda dicha una vez y nada se cuenta", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    h.revisar.mockResolvedValue(false);
    await entrarConGoogle();
    expect(aviso()).toContain("Ana");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
    expect(h.contar).not.toHaveBeenCalled();
  });

  it("prendida, con un cupón guardado: la entrada se calla mientras se abre el paso, y se cuenta al abrirse", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    expect(guardarCupon("K7M29QXA4HTR")).toBe(true);
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValue(new Promise<boolean>((r) => (abrir = r)));
    await entrarConGoogle();
    expect(aviso()).toBe("");
    expect(h.contar).not.toHaveBeenCalled();
    abrir(true);
    await asentar();
    expect(h.contar).toHaveBeenCalledWith("abrio", "mainnet");
    expect(aviso()).toBe("");
  });

  it.each([
    ["no abre nada", () => Promise.resolve(false)],
    ["falla", () => Promise.reject(new Error("no bajo"))],
  ])("prendida, con un cupón guardado, si el paso callado %s: la entrada se anuncia una sola vez", async (_, resultado) => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    expect(guardarCupon("K7M29QXA4HTR")).toBe(true);
    h.revisar.mockImplementation(resultado);
    await entrarConGoogle();
    expect(aviso()).toContain("Ana");
    // El aviso de que el paso no cargó es otro: la entrada, una sola vez.
    expect(document.querySelectorAll(".wallet-notice:not(.cl-no-cargo)")).toHaveLength(1);
  });

  it("prendida, por Tengo un cupón: la entrada se calla mientras se abre el paso y se cuenta al abrirse", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    pedirPasoDelCupon(false);
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValue(new Promise<boolean>((r) => (abrir = r)));
    await entrarConGoogle();
    expect(aviso()).toBe("");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(0);
    abrir(true);
    await asentar();
    expect(h.contar).toHaveBeenCalledWith("abrio", "mainnet");
    expect(aviso()).toBe("");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(0);
  });

  it("prendida, por Tengo un cupón, si el paso no se abre: la entrada se anuncia una sola vez", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    pedirPasoDelCupon(false);
    h.revisar.mockResolvedValue(false);
    await entrarConGoogle();
    expect(aviso()).toContain("Ana");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
  });

  it.each([
    ["lista", "lista"],
    ["que no se sabe", "no-se-sabe"],
  ])("prendida, por Tengo un cupón con la cuenta local %s: la entrada se calla igual mientras se abre el paso", async (_, activacion) => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    pedirPasoDelCupon(false);
    h.activacion = activacion;
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValue(new Promise<boolean>((r) => (abrir = r)));
    await entrarConGoogle();
    expect(aviso()).toBe("");
    abrir(true);
    await asentar();
    expect(aviso()).toBe("");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(0);
  });

  it("prendida, por Tengo un cupón con un paso que no abre ni falla: a los 8 segundos la entrada se anuncia una vez, y si abre después no se repite", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    pedirPasoDelCupon(false);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValue(new Promise<boolean>((r) => (abrir = r)));
    await entrarConGoogle();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(aviso()).toBe("");
    await vi.advanceTimersByTimeAsync(1_500);
    expect(aviso()).toContain("Ana");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
    const dicho = document.querySelector(".wallet-notice")?.textContent;
    // El paso abre tarde: se cuenta, pero la entrada no se anuncia de nuevo.
    document.querySelector(".wallet-notice")?.remove();
    abrir(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(h.contar).toHaveBeenCalledWith("abrio", "mainnet");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(0);
    expect(dicho).toContain("Ana");
  });

  it("prendida, por Tengo un cupón: al cerrar sesión y entrar con otra cuenta, el reloj viejo no anuncia sobre la entrada nueva", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    pedirPasoDelCupon(false);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let resolverVieja: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValueOnce(new Promise<boolean>((r) => (resolverVieja = r)));
    h.revisar.mockReturnValueOnce(new Promise<boolean>(() => undefined));
    const { ui } = await entrarConGoogle();
    await vi.advanceTimersByTimeAsync(4_000);
    await ui.cerrarSesion();
    await ui.entrar({ soloGoogle: true });
    await asentar();
    expect(ui.currentSession()?.address).toBe(DIR);
    // El reloj de la entrada vieja habría vencido a los 8 segundos: la nueva todavía no cumplió los suyos.
    await vi.advanceTimersByTimeAsync(4_500);
    expect(aviso()).not.toContain("Ana");
    // La revisión vieja termina tarde y sin abrir nada: tampoco anuncia sobre la entrada nueva.
    resolverVieja(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(aviso()).not.toContain("Ana");
    // A los 8 segundos de la entrada nueva, ahora sí, una vez.
    await vi.advanceTimersByTimeAsync(4_000);
    expect(aviso()).toContain("Ana");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
  });

  it("sin la variable y sin Tengo un cupón: el reloj de 8 segundos no anuncia, la entrada sale una sola vez cuando se sabe que el paso no abre", async () => {
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValue(new Promise<boolean>((r) => (abrir = r)));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await entrarConGoogle();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(aviso()).toBe("");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(0);
    abrir(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(aviso()).toContain("Ana");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
  });

  it("sin la variable, si el paso abre pasados los 8 segundos, la entrada no se anuncia nunca por la página", async () => {
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValue(new Promise<boolean>((r) => (abrir = r)));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await entrarConGoogle();
    await vi.advanceTimersByTimeAsync(9_000);
    abrir(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(aviso()).toBe("");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(0);
    expect(h.contar).toHaveBeenCalledWith("abrio", "mainnet");
  });

  it("con una billetera externa y menos de 1 XLM, la entrada callada se anuncia antes de la pantalla de fondos", async () => {
    pedirPasoDelCupon(false);
    h.saldo = 0.5;
    const { ui } = await (async () => {
      const ui = await import("./wallet-ui");
      const { t } = await import("../i18n");
      if (h.pollar) h.pollar.submitsItself = false;
      await ui.entrar({ soloGoogle: true });
      await asentar();
      return { ui, t };
    })();
    expect(ui.currentSession()?.address).toBe(DIR);
    // El paso de la cuenta no se abre desde acá: la entrada no puede quedar sin decirse.
    expect(h.revisar).not.toHaveBeenCalled();
    expect(aviso()).toContain("Ana");
  });

  it("al cerrar sesión se van los avisos del flujo de la cuenta, y los de otros módulos quedan", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    h.revisar.mockResolvedValue(false);
    const { ui } = await entrarConGoogle();
    const { avisarQueNoCargo, avisarQueTarda } = await import("./aviso-no-cargo");
    avisarQueNoCargo();
    avisarQueTarda();
    await ui.cerrarSesion();
    expect(document.querySelectorAll(".cl-cuenta")).toHaveLength(0);
    expect(document.querySelectorAll(".cl-no-cargo")).toHaveLength(1);
  });

  it("al entrar con otra cuenta se suelta el ciclo del sello: el intento viejo ya no vale", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    h.revisar.mockResolvedValue(false);
    const { ui } = await entrarConGoogle();
    const { avisarQueTarda, esElIntento, nuevoIntento } = await import("./aviso-no-cargo");
    const intento = nuevoIntento();
    avisarQueTarda();
    await ui.cerrarSesion();
    await ui.entrar({ soloGoogle: true });
    await asentar();
    expect(esElIntento(intento)).toBe(false);
    expect(document.querySelectorAll(".cl-cuenta")).toHaveLength(0);
  });

  it("prendida, por Tengo un cupón: si el flujo rechaza o abre después de cerrar sesión, ni avisa de no cargó ni cuenta", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    pedirPasoDelCupon(false);
    let rechazar: (e: unknown) => void = () => undefined;
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValueOnce(new Promise<boolean>((_, no) => (rechazar = no)));
    h.revisar.mockReturnValueOnce(new Promise<boolean>((r) => (abrir = r)));
    const { ui } = await entrarConGoogle();
    await ui.cerrarSesion();
    await ui.entrar({ soloGoogle: true });
    await asentar();
    rechazar(new Error("no bajo"));
    await asentar();
    expect(document.querySelectorAll(".cl-no-cargo")).toHaveLength(0);
    // La entrada nueva abre su paso: eso sí se cuenta, una vez.
    abrir(true);
    await asentar();
    expect(h.contar).toHaveBeenCalledTimes(1);
  });

  it("prendida, por Tengo un cupón: un paso de una entrada soltada que abre tarde no se cuenta", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    pedirPasoDelCupon(false);
    let abrirVieja: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValueOnce(new Promise<boolean>((r) => (abrirVieja = r)));
    h.revisar.mockReturnValueOnce(new Promise<boolean>(() => undefined));
    const { ui } = await entrarConGoogle();
    await ui.cerrarSesion();
    await ui.entrar({ soloGoogle: true });
    await asentar();
    abrirVieja(true);
    await asentar();
    expect(h.contar).not.toHaveBeenCalled();
  });

  it("sin la variable y sin cupón pedido, con la cuenta local ya lista: la entrada se anuncia enseguida, como en la rama principal", async () => {
    h.activacion = "lista";
    h.revisar.mockReturnValue(new Promise<boolean>(() => undefined));
    await entrarConGoogle();
    expect(aviso()).toContain("Ana");
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
  });

  it("sin la variable: el rechazo y la apertura de una entrada ya soltada no avisan ni cuentan, y la vigente sí", async () => {
    let rechazar: (e: unknown) => void = () => undefined;
    h.revisar.mockReturnValueOnce(new Promise<boolean>((_, no) => (rechazar = no)));
    h.revisar.mockReturnValueOnce(new Promise<boolean>(() => undefined));
    const { ui } = await entrarConGoogle();
    await ui.cerrarSesion();
    await ui.entrar({ soloGoogle: true });
    await asentar();
    rechazar(new Error("no bajo"));
    await asentar();
    expect(document.querySelectorAll(".cl-no-cargo")).toHaveLength(0);
    expect(h.contar).not.toHaveBeenCalled();
  });

  it.each([
    ["sin definir", undefined],
    ["con 0", "0"],
  ])("apagada (%s): la entrada se calla mientras se abre el paso, y se cuenta cuando se abre", async (_, valor) => {
    if (valor !== undefined) vi.stubEnv("VITE_CUENTA_AL_SORTEO", valor);
    let abrir: (v: boolean) => void = () => undefined;
    h.revisar.mockReturnValue(new Promise<boolean>((r) => (abrir = r)));
    await entrarConGoogle();
    expect(aviso()).toBe("");
    expect(h.contar).not.toHaveBeenCalled();
    abrir(true);
    await asentar();
    expect(h.contar).toHaveBeenCalledWith("abrio", "mainnet");
    expect(aviso()).toBe("");
  });

  it("apagada: si el paso no se abrió, la entrada se anuncia igual", async () => {
    h.revisar.mockResolvedValue(false);
    await entrarConGoogle();
    expect(aviso()).toContain("Ana");
    expect(h.contar).not.toHaveBeenCalled();
  });
});
