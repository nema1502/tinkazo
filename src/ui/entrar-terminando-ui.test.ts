// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Entrar con una cuenta nueva de Google, en `wallet-ui.ts` y `wallet-pollar.ts` de verdad (15 de noviembre de 2026).
 *
 * Con la ventana de Google ya cerrada y el pedido de ingreso en camino, crear la cuenta puede tardar. La puerta no queda
 * muda: dice que se está terminando de entrar y ofrece Cancelar. Cancelar le pide al SDK que pare y la puerta vuelve a
 * como estaba, sin un aviso de error. Lo único simulado es el proveedor (`@pollar/core`).
 */

const TEST = "Test SDF Network ; September 2015";
const DIR = "GDVZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";

const h = vi.hoisted(() => ({
  paso: "idle",
  oyentes: new Set<(estado: unknown) => void>(),
  billetera: null as null | { address: string },
  config: null as null | { openAuthUrl?: (ctx: { getUrl: () => Promise<string | null> }) => unknown },
  miradores: [] as Array<{ onRequest: (x: unknown) => unknown }>,
  cancelados: 0,
  activa: null as unknown,
  /** Las veces que se cerró la sesión del proveedor. */
  salidas: 0,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    anchoringAvailable: true,
    get network() {
      return { ...o.network, name: "testnet", contractId: "CREAL", networkPassphrase: TEST };
    },
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("../stellar/wallet-lite")>()),
  freighterInstalled: async () => false,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: (w: unknown) => void (h.activa = w),
  activeWallet: () => h.activa,
  xlmBalance: async () => 10,
}));
// El proveedor: como el de verdad, con la ventana ya en Google pasa a autenticar, y deja mirar sus pedidos.
vi.mock("@pollar/core", () => {
  class ClienteFalso {
    apiKeyHash = "huella";
    _api = {
      use: (m: { onRequest: (x: unknown) => unknown }) => void h.miradores.push(m),
      eject: (m: unknown) => void (h.miradores = h.miradores.filter((x) => x !== m)),
    };
    constructor(config: typeof h.config) {
      h.config = config;
    }
    getWallet(): { address: string } | null {
      return h.billetera;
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
    login(): void {
      void Promise.resolve(h.config?.openAuthUrl?.({ getUrl: async () => "https://pollar.invalid/entrar" })).then(() => {
        h.paso = "authenticating";
      });
    }
    cancelLogin(): void {
      h.cancelados++;
      h.paso = "idle";
    }
    logout = async (): Promise<void> => {
      h.salidas++;
    };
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
vi.mock("./modo-ui", () => ({ pasarAModo: () => undefined, abrirHojaDeModo: () => undefined }));

const volcado = (): string => document.body.innerHTML.replace(/<svg[\s\S]*?<\/svg>/g, "<svg/>").slice(0, 1800);
// Terminando de entrar aparece recién 2,5 segundos después del cierre de la ventana (`AVISO_TERMINANDO_MS`).
const esperar = { timeout: 10_000 };
const aviso = (): HTMLElement | null => document.querySelector(".wallet-notice.bad");

/** La ventana de Google: se abre, y la prueba decide cuándo se cierra. */
const ventana = { closed: false, close: (): void => undefined, location: { href: "" }, opener: null as unknown };

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_de_ejemplo");
  h.paso = "idle";
  h.oyentes.clear();
  h.billetera = null;
  h.config = null;
  h.miradores = [];
  h.cancelados = 0;
  h.activa = null;
  h.salidas = 0;
  ventana.closed = false;
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  vi.stubGlobal("open", () => ventana);
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div><button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function cargar() {
  const ui = await import("./wallet-ui");
  const { t } = await import("../i18n");
  ui.initWalletUI();
  return { ui, t };
}

/** La persona terminó en Google: sale el pedido de ingreso y la página del proveedor cierra la ventana. */
async function terminaEnGoogle(): Promise<void> {
  await vi.waitFor(() => expect(h.miradores.length, volcado()).toBe(1), esperar);
  for (const m of h.miradores) m.onRequest({ request: { method: "POST" }, schemaPath: "/auth/login" });
  ventana.closed = true;
}

describe("la ventana de entrar que abrió Cambiar de cuenta del sorteo de antes (issue 740)", () => {
  async function conLaMarca() {
    const m = await import("./aviso-anterior-a-la-vista");
    const anterior = document.createElement("aside");
    anterior.id = "grab-anterior";
    document.body.append(anterior);
    m.marcarQueEntraParaElAviso();
    return { sigue: () => m.esperarAlAviso(() => undefined) };
  }
  const ventanaAbierta = (): Element | null => document.querySelector(".ent-velo.in-ventana");

  it("cerrarla sin entrar borra lo anotado: quien entra después por otro lado ve la línea como siempre", async () => {
    const { ui } = await cargar();
    const marca = await conLaMarca();
    await ui.openPicker();
    expect(ventanaAbierta(), volcado()).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(marca.sigue()).toBe(false);
  });

  it("si la entrada la abre Sellar, con su motivo, es para sellar: lo anotado no cuenta", async () => {
    const { ui } = await cargar();
    const marca = await conLaMarca();
    await ui.openPicker({ motivo: "Entrá para sellar tu lista." });
    expect(ventanaAbierta(), volcado()).not.toBeNull();
    expect(marca.sigue()).toBe(false);
  });

  it("mientras está abierta, lo anotado sigue", async () => {
    const { ui } = await cargar();
    const marca = await conLaMarca();
    await ui.openPicker();
    expect(marca.sigue()).toBe(true);
  });
});

describe("la ventana de entrar después de Tengo un cupón", () => {
  const titulo = (): string => document.querySelector("#ent-titulo")?.textContent ?? "";
  it("dice para qué se entra", async () => {
    const { ui } = await cargar();
    (await import("./cupon-paso")).pedirPasoDelCupon(true);
    await ui.openPicker();
    expect(titulo()).toBe("Entrá y usá tu cupón");
  });

  it("sin ese pedido dice lo de siempre", async () => {
    const { ui } = await cargar();
    (await import("./cupon-paso")).consumirPasoDelCupon();
    await ui.openPicker();
    expect(titulo()).toBe("Entrá y conocé a tu personaje");
  });
});

describe("la puerta mientras se termina de entrar", () => {
  it("dice Terminando de entrar y ofrece Cancelar. Cancelar para al SDK y la puerta vuelve a como estaba, sin error", async () => {
    const { ui, t } = await cargar();
    const fin = ui.entrar({ soloGoogle: true });
    await terminaEnGoogle();
    await vi.waitFor(() => expect(document.querySelector("#gate p")?.textContent, volcado()).toBe(t("loginTerminando")), esperar);
    expect(document.querySelector("#wallet-box .cuenta-chip")?.textContent, volcado()).toContain(t("loginTerminando"));
    const cancelar = document.querySelector<HTMLButtonElement>("#gate button");
    expect(cancelar?.textContent, volcado()).toBe(t("cancel"));
    expect(h.cancelados).toBe(0);
    cancelar?.click();
    await fin;
    expect(h.cancelados).toBe(1);
    expect(aviso(), volcado()).toBeNull();
    expect(document.getElementById("gate")?.style.display, volcado()).toBe("none");
    expect(document.querySelector("#wallet-box .cuenta-chip")?.getAttribute("data-estado"), volcado()).toBe("fuera");
    expect(ui.currentSession()).toBeNull();
  });

  it("si la cuenta llega mientras tanto, entra sin pedir nada más", async () => {
    const { ui, t } = await cargar();
    const fin = ui.entrar({ soloGoogle: true });
    await terminaEnGoogle();
    await vi.waitFor(() => expect(document.querySelector("#gate p")?.textContent, volcado()).toBe(t("loginTerminando")), esperar);
    h.billetera = { address: DIR };
    h.paso = "authenticated";
    for (const f of [...h.oyentes]) f({ step: "authenticated" });
    await fin;
    await vi.waitFor(() => expect(ui.currentSession()?.address, volcado()).toBe(DIR), esperar);
    expect(h.cancelados).toBe(0);
    // Con la cuenta adentro la puerta no se ve, y con ella Cancelar.
    expect(document.getElementById("gate")?.style.display, volcado()).toBe("none");
    expect(document.querySelector("#wallet-box .cuenta-chip")?.getAttribute("data-estado"), volcado()).toBe("dentro");
  });

  it("retomar la sesión de Google con cuenta deja guardado el tipo de sesión, para las páginas de lectura", async () => {
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    h.billetera = { address: DIR };
    const { ui } = await cargar();
    await vi.waitFor(() => expect(ui.currentSession()?.address, volcado()).toBe(DIR), esperar);
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBe("google");
  });

  it("retomar sin cuenta no lo guarda", async () => {
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    const { ui } = await cargar();
    // La marca de Pollar se olvida cuando el SDK termina sin cuenta: ahí ya terminó de retomar.
    await vi.waitFor(() => expect(localStorage.getItem("tinkazo.pollar.intent.testnet")).toBeNull(), esperar);
    expect(ui.currentSession()).toBeNull();
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBeNull();
  });

  it("los textos nuevos están en los dos idiomas", async () => {
    const { T } = await import("../i18n");
    expect(T.es.loginTerminando).toBe("Terminando de entrar…");
    expect(T.en.loginTerminando).toBe("Finishing signing you in…");
  });
});

/** La ventana de entrar abierta y su botón de Google tocado, con el foco en él (como desde el teclado). */
async function entrarDesdeLaVentana(ui: Awaited<ReturnType<typeof cargar>>["ui"]): Promise<HTMLButtonElement> {
  await ui.entrar();
  const google = document.querySelector<HTMLButtonElement>(".login-google");
  expect(google, volcado()).not.toBeNull();
  google?.focus();
  google?.click();
  return google as HTMLButtonElement;
}
const paso = (): string | undefined => document.querySelector<HTMLElement>(".ent-vt")?.dataset.paso;

describe("en la ventana de entrar", () => {
  it("al cancelar mientras termina de entrar, la ventana vuelve al principio y nada queda diciendo Conectando", async () => {
    const { ui, t } = await cargar();
    await entrarDesdeLaVentana(ui);
    expect(paso()).toBe("entrando");
    await terminaEnGoogle();
    await vi.waitFor(() => expect(document.querySelector("#gate p")?.textContent, volcado()).toBe(t("loginTerminando")), esperar);
    // El foco es de la ventana: Cancelar de la puerta, que está debajo, no se lo lleva.
    expect(document.querySelector(".ent-velo")?.contains(document.activeElement), volcado()).toBe(true);
    document.querySelector<HTMLButtonElement>("#gate button")?.click();
    await vi.waitFor(() => expect(paso(), volcado()).toBe("entrar"), esperar);
    expect(h.cancelados).toBe(1);
    expect(aviso(), volcado()).toBeNull();
    expect(document.getElementById("gate")?.style.display, volcado()).toBe("none");
    expect(document.querySelector("#wallet-box .cuenta-chip")?.getAttribute("data-estado"), volcado()).toBe("fuera");
  });

  it("cerrarla con la de Google todavía abierta la cierra también, y Entrar vuelve a contestar", async () => {
    const { ui } = await cargar();
    const cierra = vi.spyOn(ventana, "close");
    await entrarDesdeLaVentana(ui);
    await vi.waitFor(() => expect(h.miradores.length, volcado()).toBe(1), esperar);
    document.querySelector<HTMLButtonElement>(".ent-x")?.click();
    await vi.waitFor(() => expect(document.querySelector("#wallet-box .cuenta-chip")?.getAttribute("data-estado"), volcado()).toBe("fuera"), esperar);
    expect(cierra).toHaveBeenCalled();
    expect(h.cancelados).toBe(1);
    expect(aviso(), volcado()).toBeNull();
    await ui.openPicker();
    expect(paso(), volcado()).toBe("entrar");
  });

  it("si la cuenta llega, la ventana se cierra y el personaje saluda: una entrada nueva, con cualquier forma", async () => {
    const saluda = vi.fn();
    document.addEventListener("tinkazo:entro", saluda);
    try {
      const { ui } = await cargar();
      await entrarDesdeLaVentana(ui);
      await terminaEnGoogle();
      h.billetera = { address: DIR };
      h.paso = "authenticated";
      for (const f of [...h.oyentes]) f({ step: "authenticated" });
      await vi.waitFor(() => expect(ui.currentSession()?.address, volcado()).toBe(DIR), esperar);
      await vi.waitFor(() => expect(document.querySelector(".ent-velo"), volcado()).toBeNull(), esperar);
      expect(saluda).toHaveBeenCalledTimes(1);
      expect(h.cancelados).toBe(0);
    } finally {
      document.removeEventListener("tinkazo:entro", saluda);
    }
  });
});

describe("Terminando de entrar se anuncia y el foco no se pierde", () => {
  it("se anuncia en la región viva de la cabecera, y sin foco en ningún lado Cancelar de la puerta lo recibe", async () => {
    const { ui, t } = await cargar();
    const fin = ui.entrar({ soloGoogle: true });
    await terminaEnGoogle();
    const vivo = document.getElementById("cuenta-aviso") as HTMLElement;
    await vi.waitFor(() => expect(vivo.textContent, volcado()).toBe(t("loginTerminando")), esperar);
    const cancelar = document.querySelector<HTMLButtonElement>("#gate button");
    expect(document.activeElement, volcado()).toBe(cancelar);
    cancelar?.click();
    await fin;
    // Cancelado, la región viva no queda diciendo algo que ya no pasa.
    expect(vivo.textContent).toBe("");
  });
});

describe("Cancelar es quedar afuera", () => {
  it("si la cuenta llega justo al cancelar, no se toma: se cierra esa sesión y se olvida la marca de Google", async () => {
    const { ui } = await cargar();
    const fin = ui.entrar({ soloGoogle: true });
    await terminaEnGoogle();
    await vi.waitFor(() => expect(document.querySelector("#gate button"), volcado()).not.toBeNull(), esperar);
    expect(localStorage.getItem("tinkazo.pollar.intent.testnet")).toBe("google");
    // El SDK ya guardó la cuenta, pero el aviso no llegó antes del toque.
    h.billetera = { address: DIR };
    document.querySelector<HTMLButtonElement>("#gate button")?.click();
    await fin;
    expect(ui.currentSession(), volcado()).toBeNull();
    expect(aviso(), volcado()).toBeNull();
    expect(document.querySelector("#wallet-box .cuenta-chip")?.getAttribute("data-estado"), volcado()).toBe("fuera");
    await vi.waitFor(() => expect(h.salidas).toBe(1), esperar);
    // La próxima carga no intenta retomarla.
    expect(localStorage.getItem("tinkazo.pollar.intent.testnet")).toBeNull();
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBeNull();
  });
});
