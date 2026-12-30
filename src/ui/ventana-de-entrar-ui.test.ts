// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La ventana de entrar, abierta por `wallet-ui.ts` de verdad: con qué se entra en cada aparato y en cada modo, y cómo termina cada forma. Lo
 * simulado es el proveedor de cuentas (`@pollar/core`), Varial y el cambio de modo. Cómo se ve cada paso está en
 * `../ingreso/escena/ventana.test.ts`.
 */

const TEST = "Test SDF Network ; September 2015";
const MAIN = "Public Global Stellar Network ; September 2015";

const h = vi.hoisted(() => ({
  red: "testnet" as "testnet" | "mainnet",
  /** La entrada con Google: ok o sin-sesion (el proveedor no arma la entrada). */
  google: "ok",
  paso: "idle",
  oyentes: new Set<(estado: unknown) => void>(),
  config: null as null | { openAuthUrl?: (ctx: { getUrl: () => Promise<string | null> }) => unknown },
  activa: null as unknown,
  /** Varial instalada, y si ya le dio permiso al sitio. */
  freighter: false,
  permiso: false,
  /** Una cuenta de prueba guardada en este navegador. */
  guardada: false,
  /** El saldo de una billetera propia, cuando se lo pregunta. */
  saldo: async (): Promise<number> => 10,
  /** El código del correo: el proveedor dice que no es, o no contesta. */
  codigo: "mal" as "mal" | "calla",
  /** Las veces que se le dijo al proveedor que deje de esperar. */
  soltado: 0,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    anchoringAvailable: true,
    get network() {
      return { ...o.network, name: h.red, contractId: "CREAL", networkPassphrase: h.red === "mainnet" ? MAIN : TEST };
    },
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("../stellar/wallet-lite")>()),
  freighterInstalled: async () => h.freighter,
  freighterAllowed: async () => h.permiso,
  guestStored: () => h.guardada,
  guestAvailable: () => h.red === "testnet",
  setActiveWallet: (w: unknown) => void (h.activa = w),
  activeWallet: () => h.activa,
  xlmBalance: () => h.saldo(),
}));
vi.mock("@pollar/core", () => {
  const emitir = (estado: { step: string; errorCode?: string }): void => {
    h.paso = estado.step;
    setTimeout(() => {
      for (const aviso of [...h.oyentes]) aviso(estado);
    }, 0);
  };
  class ClienteFalso {
    apiKeyHash = "huella";
    constructor(config: typeof h.config) {
      h.config = config;
    }
    getWallet(): null {
      return null;
    }
    getAuthState(): { step: string } {
      return { step: h.paso };
    }
    ready = async (): Promise<void> => undefined;
    onConfirmationRequest(): () => void {
      return () => undefined;
    }
    onAuthStateChange(aviso: (estado: unknown) => void): () => void {
      h.oyentes.add(aviso);
      aviso({ step: h.paso });
      return () => void h.oyentes.delete(aviso);
    }
    beginEmailLogin(): void {
      emitir({ step: "entering_email" });
    }
    sendEmailCode(): void {
      emitir({ step: "entering_code" });
    }
    verifyEmailCode(): void {
      if (h.codigo === "calla") return void (h.paso = "verifying");
      emitir({ step: "error", errorCode: "EMAIL_CODE_INVALID" });
    }
    login(): void {
      const getUrl = async (): Promise<string | null> => (h.google === "sin-sesion" ? null : "https://pollar.invalid/entrar");
      void Promise.resolve(h.config?.openAuthUrl?.({ getUrl }));
    }
    cancelLogin(): void {
      h.soltado++;
      h.paso = "idle";
    }
    logout = async (): Promise<void> => undefined;
    getUserProfile(): null {
      return null;
    }
  }
  return { PollarClient: ClienteFalso, isValidSession: () => false };
});
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("../contar", () => ({ contarEntrada: () => undefined, contarUnaVez: () => undefined, origenActual: () => "home", marcarEntrada: () => undefined, tomarEntrada: () => undefined }));
vi.mock("./modo-ui", () => ({
  pasarAModo: () => true,
  abrirHojaDeModo: () => undefined,
  puedeCambiarDeModo: () => true,
  practicarEnPrueba: () => true,
}));

type Ui = typeof import("./wallet-ui");

// Las billeteras se arman acá, una sola vez: si dos las pedían a la vez sin estar armadas salían dos copias, y la prueba miraba la otra.
await import("../stellar/wallet-lite");

/** Lo que hay en la página, para que una falla diga qué se veía. */
const volcado = (): string => document.body.innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, "<svg/>").slice(0, 2400);
const esperar = { timeout: 5000 };
const ventanaFalsa = (): unknown => ({ closed: false, close: () => undefined, location: { href: "" }, opener: null });
const UA_DE_SIEMPRE = navigator.userAgent;

const ventana = (): HTMLElement | null => document.querySelector<HTMLElement>(".ent-velo.in-ventana");
const paso = (): string | undefined => document.querySelector<HTMLElement>(".ent-vt")?.dataset.paso;
const boton = (q: string): HTMLButtonElement => document.querySelector(q) as HTMLButtonElement;
/** Con qué se puede entrar, a la vista. */
const formas = (): string[] => [...document.querySelectorAll<HTMLElement>(".ent-velo :is(.login-google, [data-ir], [data-cuenta-de-prueba])")].filter((e) => !e.closest("[hidden]")).map((e) => e.textContent ?? "");
const enLaCompu = (): void => void vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("hover: hover"), addEventListener: () => undefined, removeEventListener: () => undefined }));

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_de_ejemplo");
  h.red = "testnet";
  h.google = "ok";
  h.paso = "idle";
  h.oyentes.clear();
  h.config = null;
  h.activa = null;
  h.freighter = false;
  h.permiso = false;
  h.guardada = false;
  h.saldo = async () => 10;
  h.codigo = "mal";
  h.soltado = 0;
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  vi.stubGlobal("open", () => ventanaFalsa());
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div>' +
    '<button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
});

afterEach(() => {
  // Lo que quedó abierto se cierra: si sus billeteras llegan tarde, ya no dibujan en una página que no está.
  document.querySelector<HTMLButtonElement>(".ent-velo .ent-x")?.click();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  Object.defineProperty(navigator, "userAgent", { value: UA_DE_SIEMPRE, configurable: true });
});

async function abrir(pedido?: Parameters<Ui["openPicker"]>[0]): Promise<{ ui: Ui; t: (k: string) => string }> {
  const ui = await import("./wallet-ui");
  const { t } = await import("../i18n");
  ui.initWalletUI();
  await ui.openPicker(pedido);
  return { ui, t };
}

describe("con qué se entra", () => {
  it("en Prueba, en la compu: Google, Correo, Billetera y la cuenta de prueba, todo a la vista", async () => {
    enLaCompu();
    await abrir();
    expect(formas(), volcado()).toEqual(["Continuar con Google", "Correo", "Billetera", "Cuenta de prueba"]);
    expect(document.querySelector(".ent-velo details, .ent-velo [aria-expanded]")).toBeNull();
  });

  it("en el celular no hay ninguna billetera que ande: su botón no está", async () => {
    await abrir();
    expect(formas(), volcado()).toEqual(["Continuar con Google", "Correo", "Cuenta de prueba"]);
  });

  it("sin la llave del proveedor no hay Google ni correo", async () => {
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "");
    enLaCompu();
    await abrir();
    expect(formas(), volcado()).toEqual(["Billetera", "Cuenta de prueba"]);
  });

  it("en Oficial no está la cuenta de prueba, y sí los términos", async () => {
    h.red = "mainnet";
    await abrir();
    expect(formas(), volcado()).toEqual(["Continuar con Google", "Correo"]);
    expect(document.querySelector<HTMLElement>(".ent-legal")?.hidden).toBe(false);
  });

  it("dentro de una app: Abrir en el navegador y el correo, sin Google", async () => {
    Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 (iPhone) Instagram 300.0", configurable: true });
    await abrir();
    expect(paso()).toBe("app");
    expect(document.querySelector(".ent-velo .login-google")).toBeNull();
    boton('[data-p="solo"]').click();
    expect(paso()).toBe("correo");
  });

  it("para usar el cupón de un enlace no se ofrece la billetera, que no lo puede usar", async () => {
    enLaCompu();
    const { ui } = await abrir({ cupon: true });
    expect(document.querySelector("#ent-titulo")?.textContent).toBe("Entrá y usá tu cupón");
    expect(formas(), volcado()).toEqual(["Continuar con Google"]);
    boton(".ent-x").click();
    // Lo mismo por la puerta de la franja del cupón.
    await ui.entrar({ conTerminos: true, cupon: true });
    expect(document.querySelector("#ent-titulo")?.textContent).toBe("Entrá y usá tu cupón");
  });

  it("a un correo de Google se le manda el código solo si en este navegador ya se entró así, o si vuelve a esa cuenta", async () => {
    const correoDeGoogle = ["ana", "gmail.com"].join("@");
    const mandaCodigo = async (pedido?: Parameters<Ui["openPicker"]>[0]): Promise<boolean> => {
      const { openPicker } = await import("./wallet-ui");
      await openPicker(pedido);
      if (paso() !== "correo") boton('[data-ir="correo"]').click();
      const campo = document.querySelector(".ent-campo") as HTMLInputElement;
      campo.value = correoDeGoogle;
      campo.dispatchEvent(new Event("input", { bubbles: true }));
      const si = !boton('[data-p="tecla"]').hidden;
      boton(".ent-x").click();
      return si;
    };
    const { ui } = await abrir();
    boton(".ent-x").click();
    expect(ui.currentSession()).toBeNull();
    expect(await mandaCodigo()).toBe(false);
    expect(await mandaCodigo({ cuenta: "proveedor", paso: "correo" })).toBe(true);
    localStorage.setItem("tinkazo.pollar.intent.testnet", "email");
    expect(await mandaCodigo()).toBe(true);
    localStorage.clear();
    expect(await mandaCodigo()).toBe(false);
    (await import("./entro-con-correo")).anotarQueEntroConCorreo("testnet");
    expect(await mandaCodigo()).toBe(true);
    // En el otro modo es otra cuenta.
    expect((await import("./entro-con-correo")).yaEntroConCorreo("mainnet")).toBe(false);
  });

  it("dos toques abren una sola", async () => {
    const { ui } = await abrir();
    await Promise.all([ui.openPicker(), ui.openPicker()]);
    expect(document.querySelectorAll(".ent-velo")).toHaveLength(1);
  });

  it("cada puerta con su paso, y el foco vuelve a quien la abrió", async () => {
    enLaCompu();
    const volverA = document.getElementById("btn-freeze") as HTMLElement;
    await abrir({ paso: "correo", volverA });
    expect(paso()).toBe("correo");
    boton(".ent-x").click();
    expect(document.activeElement).toBe(volverA);
    const { openPicker } = await import("./wallet-ui");
    await openPicker({ paso: "billetera", volverA });
    expect(paso()).toBe("billetera");
  });

  it("si pide la billetera y acá no hay ninguna, se abre en el principio", async () => {
    await abrir({ paso: "billetera" });
    expect(paso()).toBe("entrar");
  });
});

describe("cómo termina cada forma", () => {
  it("un código que el proveedor no acepta es de la persona: se marca, sin aviso ni código de error", async () => {
    await abrir();
    boton('[data-ir="correo"]').click();
    const campo = document.querySelector(".ent-campo") as HTMLInputElement;
    campo.value = "ana@example.org";
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    boton('[data-p="tecla"]').click();
    await vi.waitFor(() => expect(paso(), volcado()).toBe("codigo"), esperar);
    const codigo = document.querySelector(".ent-codigo") as HTMLInputElement;
    codigo.value = "123456";
    codigo.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector(".ent-numeros")?.classList.contains("ent-mal"), volcado()).toBe(true), esperar);
    expect(document.querySelector("[data-codigo-de-error]")).toBeNull();
    expect(document.querySelector(".wallet-notice")).toBeNull();
  });

  it("Varial instalada está lista, y si la persona no acepta se dice con Probar", async () => {
    enLaCompu();
    h.freighter = true;
    await abrir({ paso: "billetera" });
    await vi.waitFor(() => expect(document.querySelector(".ent-grupo")?.textContent, volcado()).toBe("Listas en esta compu"), esperar);
    const { freighterWallet, WALLET_ERRORS } = await import("../stellar/wallet-lite");
    vi.spyOn(freighterWallet, "connect").mockRejectedValue(new Error(WALLET_ERRORS.rejected));
    boton('[data-billetera="Varial"]').click();
    await vi.waitFor(() => expect(document.querySelector(".ent-aviso span")?.textContent, volcado()).toBe("No aceptaste en Varial. Podés probar otra vez."), esperar);
  });

  it("cancelar con Varial cancela: lo que conteste después no entra a nadie, y Entrar vuelve a andar", async () => {
    enLaCompu();
    h.freighter = true;
    const { ui } = await abrir({ paso: "billetera" });
    await vi.waitFor(() => expect(document.querySelector(".ent-grupo"), volcado()).not.toBeNull(), esperar);
    const { freighterWallet } = await import("../stellar/wallet-lite");
    const contesta: ((cuenta: string) => void)[] = [];
    vi.spyOn(freighterWallet, "connect").mockImplementation(() => new Promise((r) => void contesta.push(r)));
    const estado = (): string | undefined => document.querySelector<HTMLElement>("#wallet-box .cuenta-chip")?.dataset.estado;
    for (const [i, sale] of ['[data-p="dos"] button + button', ".ent-x"].entries()) {
      boton('[data-billetera="Varial"]').click();
      await vi.waitFor(() => expect(contesta, volcado()).toHaveLength(i + 1), esperar);
      expect(estado()).toBe("conectando");
      boton(sale).click();
      await vi.waitFor(() => expect(estado(), volcado()).toBe("fuera"), esperar);
      contesta[i]?.("GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY");
      await new Promise((r) => setTimeout(r, 20));
      expect(ui.currentSession()).toBeNull();
      // La segunda vuelta se cierra con la equis: la ventana se vuelve a abrir.
      if (i === 0) await vi.waitFor(() => expect(document.querySelector('[data-billetera="Varial"]'), volcado()).not.toBeNull(), esperar);
    }
    expect(ventana()).toBeNull();
    await ui.openPicker();
    expect(ventana(), volcado()).not.toBeNull();
  });

  it("sin Varial, se dice que va con su extensión y dónde está", async () => {
    enLaCompu();
    await abrir({ paso: "billetera" });
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Varial"]'), volcado()).not.toBeNull(), esperar);
    // Albedo no pide instalar nada: es la que está lista. Varial va con las demás.
    expect([...document.querySelectorAll(".ent-bs")].map((g) => g.textContent)).toEqual(["Albedo", "Varial"]);
    boton('[data-billetera="Varial"]').click();
    expect(new URL(document.querySelector<HTMLAnchorElement>(".ent-aviso a")?.href ?? "").host).toBe("varialwallet.com");
  });

  it("con otra billetera: se abre en el mismo toque, entra con su nombre, y al recargar vuelve sola sin abrir nada", async () => {
    enLaCompu();
    history.replaceState(null, "", "/?billeteras=probar");
    const G = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY", connect = vi.fn(async () => ({ publicKey: G }));
    vi.stubGlobal("rabet", { connect });
    vi.stubGlobal("fetch", async () => Response.json({ balances: [{ asset_type: "native", balance: "50" }] }));
    await abrir({ paso: "billetera" });
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Rabet"]'), volcado()).not.toBeNull(), esperar);
    boton('[data-billetera="Rabet"]').click();
    expect(connect).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(ventana(), volcado()).toBeNull(), esperar);
    expect(document.querySelector("#wallet-box .cuenta-chip")?.textContent).toContain("Rabet");
    expect([localStorage.getItem("tinkazo.session.kind.testnet"), localStorage.getItem("tinkazo.billetera.testnet")]).toEqual(["billetera", `Rabet ${G}`]);
    vi.resetModules();
    document.getElementById("wallet-box")!.replaceChildren();
    const { initWalletUI, cerrarSesion } = await import("./wallet-ui");
    initWalletUI();
    await vi.waitFor(() => expect(document.querySelector("#wallet-box .cuenta-chip")?.textContent, volcado()).toContain("Rabet"), esperar);
    expect(connect).toHaveBeenCalledTimes(1);
    await cerrarSesion();
    expect([localStorage.getItem("tinkazo.session.kind.testnet"), localStorage.getItem("tinkazo.billetera.testnet")]).toEqual([null, null]);
    history.replaceState(null, "", "/");
  });

  it("si Google falla, el motivo queda en la ventana, con Probar de nuevo y Correo", async () => {
    h.google = "sin-sesion";
    await abrir();
    boton(".login-google").click();
    await vi.waitFor(() => expect(paso(), volcado()).toBe("fallo"), esperar);
    expect(document.querySelector("#ent-linea")?.textContent).not.toBe("");
    expect(document.querySelector(".wallet-notice")).toBeNull();
    expect(formas()).toEqual(["Correo"]);
    expect(ventana()).not.toBeNull();
  });
});

describe("lo que no puede pasar al entrar", () => {
  const MIA = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
  const GMAIL = ["ana", "gmail.com"].join("@");
  const escribirElCorreo = (correo: string): void => {
    const campo = document.querySelector(".ent-campo") as HTMLInputElement;
    campo.value = correo;
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  };

  it("con la ventana de Google bloqueada se dice cómo dejarla abrir, con su código, y un correo de Google puede pedir el suyo", async () => {
    vi.stubGlobal("open", () => null);
    const { t } = await abrir();
    boton(".login-google").click();
    await vi.waitFor(() => expect(paso(), volcado()).toBe("fallo"), esperar);
    expect(document.querySelector("#ent-linea")?.textContent).toBe(t("cuentaBloqueada"));
    await vi.waitFor(() => expect(document.querySelector("#ent-linea")?.getAttribute("data-codigo-de-error"), volcado()).toBeTruthy(), esperar);
    boton('[data-ir="correo"]').click();
    escribirElCorreo(GMAIL);
    expect(boton('[data-p="tecla"]').hidden).toBe(false);
    boton('[data-p="tecla"]').click();
    await vi.waitFor(() => expect(paso(), volcado()).toBe("codigo"), esperar);
  });

  it("quien cierra la ventana de Google vuelve al principio, sin ningún aviso", async () => {
    await abrir();
    const { pollarWallet } = await import("../stellar/wallet-pollar"), { WALLET_ERRORS } = await import("../stellar/wallet-lite");
    vi.spyOn(pollarWallet, "connect").mockRejectedValue(new Error(WALLET_ERRORS.popupClosed));
    boton(".login-google").click();
    expect(paso()).toBe("entrando");
    await vi.waitFor(() => expect(paso(), volcado()).toBe("entrar"), esperar);
    expect(document.querySelector<HTMLElement>("#ent-linea")?.hidden).toBe(true);
    expect(document.querySelector("[data-codigo-de-error]")).toBeNull();
  });

  /** Entra con Varial y deja la pregunta del saldo sin contestar. */
  const conElSaldoEnElAire = async (): Promise<{ ui: Ui; contesta: (n: number) => void }> => {
    enLaCompu();
    h.freighter = true;
    // La página lo pregunta más de una vez: para la ventana y para la caja de fondos.
    const preguntas: ((n: number) => void)[] = [];
    h.saldo = () => new Promise((r) => void preguntas.push(r));
    const { ui } = await abrir({ paso: "billetera" });
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Varial"]'), volcado()).not.toBeNull(), esperar);
    const { freighterWallet } = await import("../stellar/wallet-lite");
    vi.spyOn(freighterWallet, "connect").mockResolvedValue(MIA);
    vi.spyOn(freighterWallet, "networkPassphrase").mockResolvedValue(TEST);
    boton('[data-billetera="Varial"]').click();
    await vi.waitFor(() => expect(ui.currentSession()?.address, volcado()).toBe(MIA), esperar);
    return { ui, contesta: (n) => preguntas.splice(0).forEach((f) => f(n)) };
  };

  it("sin saldo, el paso de cargar sale si la ventana de entrar sigue ahí", async () => {
    const { contesta } = await conElSaldoEnElAire();
    // Ya aceptó en Varial: mientras se mira su cuenta no queda un Cancelar que no cancela.
    expect(paso(), volcado()).toBe("entrando");
    await vi.waitFor(() => (contesta(0.5), expect(document.querySelector(".modal-back .fund"), volcado()).not.toBeNull()), esperar);
    expect(ventana()).toBeNull();
  });

  it.each(["cerró la ventana", "ya está sellando"])("si %s mientras se preguntaba el saldo, no aparece nada encima", async (que) => {
    const { contesta } = await conElSaldoEnElAire();
    const { app } = await import("../state");
    if (que === "cerró la ventana") boton(".ent-x").click();
    else app.frozen = { names: ["Ana", "Beto"] } as never;
    for (let i = 0; i < 10; i++) {
      contesta(0.5);
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(ventana(), volcado()).toBeNull();
    expect(document.querySelector(".modal-back")).toBeNull();
    app.frozen = null;
  });

  it("si la billetera falla no se dice que la persona no aceptó: se dice que no se pudo, con su código", async () => {
    enLaCompu();
    h.freighter = true;
    await abrir({ paso: "billetera" });
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Varial"]'), volcado()).not.toBeNull(), esperar);
    const { freighterWallet, WALLET_ERRORS } = await import("../stellar/wallet-lite");
    vi.spyOn(freighterWallet, "connect").mockRejectedValue(new Error(WALLET_ERRORS.fallo));
    boton('[data-billetera="Varial"]').click();
    await vi.waitFor(() => expect(paso(), volcado()).toBe("fallo"), esperar);
    await vi.waitFor(() => expect(document.querySelector("#ent-linea")?.getAttribute("data-codigo-de-error"), volcado()).toBeTruthy(), esperar);
  });

  it("cerrar la ventana mientras se comprueba el código lo cancela de verdad: nadie entra después", async () => {
    h.codigo = "calla";
    const { ui } = await abrir();
    boton('[data-ir="correo"]').click();
    escribirElCorreo("ana@example.org");
    boton('[data-p="tecla"]').click();
    await vi.waitFor(() => expect(paso(), volcado()).toBe("codigo"), esperar);
    const codigo = document.querySelector(".ent-codigo") as HTMLInputElement;
    codigo.value = "123456";
    codigo.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(h.paso, volcado()).toBe("verifying"), esperar);
    boton(".ent-x").click();
    await vi.waitFor(() => expect(h.soltado).toBe(1), esperar);
    expect(ui.currentSession()).toBeNull();
  });

  it("Ya la instalé guarda dónde estaba, y la página nueva abre las billeteras con lo mismo", async () => {
    enLaCompu();
    const volverA = document.getElementById("btn-freeze") as HTMLElement;
    const { ui } = await abrir({ paso: "billetera", motivo: "Entrá para sellar tu lista", detalle: "Con otra cuenta.", volverA });
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Varial"]'), volcado()).not.toBeNull(), esperar);
    boton('[data-billetera="Varial"]').click();
    const enlace = document.querySelector(".ent-aviso a") as HTMLAnchorElement;
    enlace.addEventListener("click", (e) => e.preventDefault());
    enlace.click();
    await vi.waitFor(() => expect(document.querySelector(".ent-aviso button"), volcado()).not.toBeNull(), esperar);
    boton(".ent-aviso button").click();
    expect(sessionStorage.getItem("tinkazo.ingresar")).toBe("1");
    const { tomarLoQuePedia } = await import("./entrar-de-nuevo"), sigue = tomarLoQuePedia();
    expect(sigue).toEqual({ paso: "billetera", motivo: "Entrá para sellar tu lista", detalle: "Con otra cuenta.", volverA });
    ui.pedirEntrar(sigue ?? undefined);
    await vi.waitFor(() => expect(paso(), volcado()).toBe("billetera"), esperar);
    await vi.waitFor(() => expect(document.querySelector("#ent-linea")?.textContent).toBe("Con otra cuenta."), esperar);
  });

  it("Ya la instalé vuelve a las billeteras también con una cuenta adentro: la persona había pedido otra", async () => {
    enLaCompu();
    history.replaceState(null, "", "/?billeteras=probar");
    vi.stubGlobal("rabet", { connect: async () => ({ publicKey: "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY" }) });
    vi.stubGlobal("fetch", async () => Response.json({ balances: [{ asset_type: "native", balance: "50" }] }));
    const { ui } = await abrir({ paso: "billetera" });
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Rabet"]'), volcado()).not.toBeNull(), esperar);
    boton('[data-billetera="Rabet"]').click();
    await vi.waitFor(() => expect(ventana(), volcado()).toBeNull(), esperar);
    expect(ui.currentSession()?.label).toBe("Rabet");
    // Sin nada que seguir, a quien ya está adentro no se le abre.
    ui.pedirEntrar();
    await new Promise((r) => setTimeout(r, 20));
    expect(ventana()).toBeNull();
    ui.pedirEntrar({ paso: "billetera" });
    await vi.waitFor(() => expect(paso(), volcado()).toBe("billetera"), esperar);
    history.replaceState(null, "", "/");
  });

  it("con un cupón guardado de su enlace, Entrar no ofrece la billetera. En Prueba sí, que ahí no se usa", async () => {
    enLaCompu();
    sessionStorage.setItem("tinkazo.cupon", "K7M29QXA4HTR");
    const { ui } = await abrir();
    expect(formas(), volcado()).toContain("Billetera");
    boton(".ent-x").click();
    h.red = "mainnet";
    await ui.openPicker();
    expect(document.querySelector("#ent-titulo")?.textContent).toBe("Entrá y usá tu cupón");
    expect(formas(), volcado()).not.toContain("Billetera");
  });
});
