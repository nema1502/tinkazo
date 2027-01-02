// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El ingreso propio en `wallet-ui.ts` de verdad (#557), con la bandera `VITE_INGRESO_PROPIO`: en la red de la llave, entrar abre la
 * ventana de Tinkazo y no la del proveedor de cuentas, la sesión guardada se retoma sin preguntarle nada al proveedor, Salir la
 * olvida, y Más formas sigue abriendo la ventana de siempre. Con la bandera apagada, todo como hoy. Lo simulado es el proveedor
 * (`@pollar/core`), Varial y el ingreso propio mismo (`src/ingreso/entrada.ts`), del que solo se mira qué se le pide.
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
  /** Lo que hizo el ingreso propio (de mentira). */
  ventanas: [] as string[],
  retomas: 0,
  salidas: 0,
  puente: null as null | import("../ingreso/entrada").PuenteDelSitio,
  pedido: undefined as unknown,
  /** La retoma del ingreso propio no encuentra una sesión que sirva. */
  retomarFalla: false,
  /** El saldo de una billetera propia. */
  saldo: 10,
  /** Cierra la ventana de entrar de la prueba, como la de verdad. */
  cerrar: () => undefined as void,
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
  xlmBalance: async () => h.saldo,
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
      emitir({ step: "error", errorCode: "EMAIL_CODE_INVALID" });
    }
    login(): void {
      const getUrl = async (): Promise<string | null> => (h.google === "sin-sesion" ? null : "https://pollar.invalid/entrar");
      void Promise.resolve(h.config?.openAuthUrl?.({ getUrl }));
    }
    cancelLogin(): void {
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

/** El ingreso propio de mentira. Una prueba lo cambia por uno que no baja y lo vuelve a poner. */
const fabricaDeEntrada = vi.hoisted(() => () => ({
  abrirLaVentana: (p: NonNullable<typeof h.puente>, modo = "entrar", _aTiempo?: unknown, pedido?: unknown) => {
    h.pedido = pedido;
    h.ventanas.push(modo);
    h.puente = p;
  },
  retomar: (p: NonNullable<typeof h.puente>) => {
    h.retomas++;
    h.puente = p;
    const texto = localStorage.getItem("tinkazo.ingreso.sesion.mainnet");
    if (!texto || h.retomarFalla) return false;
    p.ponerSesion(JSON.parse(texto));
    return true;
  },
  cerrarLaVentanaDeEntrar: () => h.cerrar(),
  // Como la de verdad: sin `soloEstaPagina`, olvida la sesión guardada.
  salir: (soloEstaPagina = false) => {
    h.salidas++;
    if (!soloEstaPagina) localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
  },
}));
vi.mock("../ingreso/entrada", fabricaDeEntrada);

type Ui = typeof import("./wallet-ui");

const SESION = {
  sesion: "tk1.Y2FyZ2E.bWFj",
  vence: Date.now() + 20 * 86_400_000,
  sujeto: "a".repeat(64),
  google: Date.now(),
  acepto: Date.now(),
  nombre: "Ana Flores",
  foto: "",
  correo: "ana@example.org",
};

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  h.red = "mainnet";
  h.google = "ok";
  h.paso = "idle";
  h.oyentes.clear();
  h.config = null;
  h.activa = null;
  h.freighter = false;
  h.permiso = false;
  h.guardada = false;
  h.ventanas = [];
  h.retomas = 0;
  h.salidas = 0;
  h.puente = null;
  h.pedido = undefined;
  h.retomarFalla = false;
  h.saldo = 10;
  h.cerrar = () => undefined;
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  vi.stubGlobal("open", () => ({ closed: false, close: () => undefined, location: { href: "" }, opener: null }));
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div>' +
    '<button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const calma = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

async function cargar(): Promise<Ui> {
  const ui = await import("./wallet-ui");
  ui.initWalletUI();
  await calma();
  return ui;
}

/**
 * Carga la página y devuelve el oyente del almacén que puso esta carga: las cargas de las pruebas anteriores dejan sus oyentes en la
 * misma ventana, y un aviso a todas haría salir a sesiones de otras pruebas sobre el mismo almacén.
 */
async function cargarOyendo(): Promise<{ ui: Ui; oir: (ev: StorageEvent) => void }> {
  const oyentes: EventListener[] = [];
  const poner = globalThis.addEventListener.bind(globalThis);
  const espia = vi.spyOn(globalThis, "addEventListener").mockImplementation(((tipo: string, f: EventListener, o?: unknown) => {
    if (tipo === "storage") oyentes.push(f);
    poner(tipo, f, o as AddEventListenerOptions);
  }) as typeof globalThis.addEventListener);
  try {
    const ui = await cargar();
    return { ui, oir: (ev) => oyentes.forEach((f) => f(ev)) };
  } finally {
    espia.mockRestore();
  }
}

describe("con el ingreso propio en Oficial", () => {
  it("entrar abre la ventana de Tinkazo, no la del proveedor", async () => {
    const ui = await cargar();
    await ui.entrar();
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
    expect(h.config).toBeNull();
    expect(document.querySelector(".ent-velo.in-ventana")).toBeNull();
  });

  it("la cabecera y Sellar sin cuenta también, con lo que pidieron: el motivo, el paso y a dónde vuelve el foco", async () => {
    const ui = await cargar(), volverA = document.body;
    await ui.openPicker({ motivo: "Para sellar", paso: "correo", volverA });
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
    expect(h.pedido).toEqual({ motivo: "Para sellar", paso: "correo", volverA });
  });

  it("la franja de quien siguió sin cuenta lleva a la ventana de Tinkazo", async () => {
    // Seguir sin cuenta existe solo en la red de prueba, con su plan B: el armado de la llave de prueba.
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_INGRESO_PLAN_B", "1");
    h.red = "testnet";
    sessionStorage.setItem("tinkazo.sin-cuenta", "1");
    await cargar();
    const boton = document.querySelector<HTMLButtonElement>("#sin-cuenta-franja button");
    expect(boton).not.toBeNull();
    boton?.click();
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
    expect(document.querySelector(".ent-velo.in-ventana")).toBeNull();
  });

  it("la sesión guardada se retoma sola y cuenta como adentro para sellar, sin preguntarle nada al proveedor", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    expect(h.retomas).toBe(1);
    expect(h.config).toBeNull();
    const s = ui.currentSession();
    expect(s?.label).toBe("Tinkazo");
    expect(s?.address).toBe(`tk:${"a".repeat(64)}`);
    expect(s?.name).toBe("Ana Flores");
    expect(ui.canAnchor()).toBe(true);
    expect(ui.claveDeSellar()).toBe("freeze");
    // La cabecera la muestra como la cuenta de Google, con su nombre, y nunca la clave.
    const chip = document.querySelector<HTMLElement>("#wallet-box .cuenta-chip");
    expect(chip?.textContent).toContain("Ana");
    expect(chip?.title ?? "").not.toContain("tk:");
  });

  it("Salir olvida la sesión propia y la cabecera vuelve a Entrar", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    await ui.cerrarSesion();
    expect(h.salidas).toBe(1);
    expect(ui.currentSession()).toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).toBeNull();
  });

  it("Salir de la sesión propia cierra también la sesión del proveedor que quedó en este navegador, y al recargar no la retoma", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const { saveSessionKind, loadSessionKind } = await import("../stellar/session-store");
    const ui = await cargar();
    saveSessionKind("google", "mainnet");
    localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
    await ui.cerrarSesion();
    expect(h.salidas).toBe(1);
    await vi.waitFor(() => expect(loadSessionKind("mainnet")).toBeNull());
    expect(localStorage.getItem("tinkazo.pollar.intent.mainnet")).toBeNull();
  });

  it("la puerta del proveedor (un aparato que no guarda la llave) entra como hoy, sin olvidar la sesión propia mientras tanto", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    h.puente?.entrarConElProveedor();
    await calma();
    expect(ui.currentSession()?.label).not.toBe("Tinkazo");
    // Fue al proveedor, como hoy: su ingreso con Google arrancó.
    expect(h.config).not.toBeNull();
    expect(h.ventanas).toEqual([]);
    // Hasta que el proveedor entre, la sesión propia sigue guardada.
    expect(h.salidas).toBe(0);
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).not.toBeNull();
  });

  it("con la sesión vencida, Entrar del panel de una empresa abre la ventana de Tinkazo otra vez y nunca la del proveedor", async () => {
    vi.stubEnv("VITE_EMPRESA_PROPIA", "1");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    await ui.openPicker({ cuenta: "tinkazo" });
    await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]));
    expect(h.config).toBeNull();
    expect(ui.currentSession()).toBeNull();
    // La ventana pide con qué se entra para ese pedido: nada del proveedor ni billeteras, queda el Google de Tinkazo.
    const pedido = h.pedido as Parameters<NonNullable<typeof h.puente>["formas"]>[0];
    expect(h.puente?.formas(pedido)).toEqual({});
    expect(Object.keys(h.puente?.formas({}) ?? {})).toEqual(expect.arrayContaining(["correo", "billeteras"]));
  });

  it("si la persona no termina de entrar con el proveedor, vuelve la sesión propia", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    h.google = "sin-sesion";
    const ui = await cargar();
    expect(h.retomas).toBe(1);
    h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(h.retomas).toBe(2), { timeout: 5_000 });
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    expect(h.salidas).toBe(0);
  });

  it("Salir en otra pestaña saca también a esta", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
    dispatchEvent(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: JSON.stringify(SESION), newValue: null }));
    expect(ui.currentSession()).toBeNull();
  });

  it("solo Salir avisa que la persona se fue: una sesión que se venció no", async () => {
    const guardada = "tinkazo.ingreso.sesion.mainnet";
    const seFue: unknown[] = [], salio: unknown[] = [];
    const irse = (e: Event): void => void seFue.push((e as CustomEvent).detail), salir = (e: Event): void => void salio.push((e as CustomEvent).detail);
    addEventListener("tinkazo:se-fue", irse);
    addEventListener("tinkazo:salio", salir);
    document.addEventListener("tinkazo:se-fue", irse);
    document.addEventListener("tinkazo:salio", salir);
    try {
      localStorage.setItem(guardada, JSON.stringify(SESION));
      const ui = await cargar();
      // Otra pestaña la leyó vencida y la borró.
      const vencida = JSON.stringify({ ...SESION, vence: Date.now() - 1_000 });
      localStorage.removeItem(guardada);
      dispatchEvent(new StorageEvent("storage", { key: guardada, oldValue: vencida, newValue: null }));
      expect(ui.currentSession()).toBeNull();
      expect(salio.length).toBeGreaterThan(0);
      expect(seFue).toEqual([]);
      await calma();
      localStorage.setItem(guardada, JSON.stringify(SESION));
      dispatchEvent(new StorageEvent("storage", { key: guardada, oldValue: null, newValue: JSON.stringify(SESION) }));
      await calma();
      const era = ui.currentSession()?.address;
      expect(era).toBeTruthy();
      await ui.cerrarSesion();
      expect(new Set(seFue)).toEqual(new Set([era]));
    } finally {
      removeEventListener("tinkazo:se-fue", irse);
      removeEventListener("tinkazo:salio", salir);
      document.removeEventListener("tinkazo:se-fue", irse);
      document.removeEventListener("tinkazo:salio", salir);
    }
  });

  it("Entrar en otra pestaña lo retoma esta", async () => {
    const ui = await cargar();
    expect(ui.currentSession()).toBeNull();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    dispatchEvent(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: null, newValue: JSON.stringify(SESION) }));
    await calma();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
  });

  it("quien tiene su sesión guardada no ve la ventana de entrar si toca Entrar mientras se retoma", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await import("./wallet-ui");
    ui.initWalletUI();
    ui.pedirEntrar();
    void ui.entrar();
    void ui.openPicker();
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(ui.currentSession()?.label).toBe("Tinkazo");
  });

  // La página abre la herramienta sola cuando llega la sesión, si quien tocó Entrar lo dejó anotado (`tinkazo:sesion`, en main.ts).
  it("y al volver su sesión va a la herramienta, que es a donde iba", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const alLlegar: (string | null)[] = [];
    const oir = (e: Event): void => void ((e as CustomEvent<string | null>).detail && alLlegar.push(sessionStorage.getItem("tinkazo.abrir")));
    document.addEventListener("tinkazo:sesion", oir);
    const ui = await import("./wallet-ui");
    ui.initWalletUI();
    void ui.entrar({ conTerminos: true });
    await calma();
    document.removeEventListener("tinkazo:sesion", oir);
    expect(h.ventanas).toEqual([]);
    expect(alLlegar[0]).toBe("app");
  });

  it("retomar una sesión guardada no es entrar: la cabecera no late como recién entrada", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    await cargar();
    expect(document.querySelector("#wallet-box .cuenta-chip")?.classList.contains("recien")).toBe(false);
    // Entrar sí.
    h.puente?.ponerSesion(SESION as never, true);
    expect(document.querySelector("#wallet-box .cuenta-chip")?.classList.contains("recien")).toBe(true);
  });

  it("una sesión propia vencida no frena lo de siempre: no se retoma y sigue la retoma de las otras cuentas", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify({ ...SESION, vence: Date.now() + 30_000 }));
    localStorage.setItem("tinkazo.session.kind.mainnet", "guest");
    await cargar();
    expect(h.retomas).toBe(0);
    // La retoma de siempre miró la cuenta guardada (una de prueba, que en Oficial no se retoma).
    expect(localStorage.getItem("tinkazo.session.kind.mainnet")).toBeNull();
  });

  it("si la sesión propia no se puede retomar, sigue la retoma de las otras cuentas", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    localStorage.setItem("tinkazo.session.kind.mainnet", "guest");
    h.retomarFalla = true;
    await cargar();
    expect(h.retomas).toBe(1);
    expect(localStorage.getItem("tinkazo.session.kind.mainnet")).toBeNull();
  });

  it("Salir en otra pestaña durante un sello espera a la lista siguiente", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    const tecla = await import("../ingreso/tecla");
    tecla.anotarSelloEnCurso(true);
    localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
    dispatchEvent(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: JSON.stringify(SESION), newValue: null }));
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    tecla.anotarSelloEnCurso(false);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    expect(ui.currentSession()).toBeNull();
  });

  it("Salir en otra pestaña durante un sello, y entrar otra persona mientras tanto: a la lista siguiente esta pestaña es de la que entró", async () => {
    const OTRA = { ...SESION, sujeto: "b".repeat(64), nombre: "Nora", correo: "nora@example.org" };
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    const tecla = await import("../ingreso/tecla");
    tecla.anotarSelloEnCurso(true);
    localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
    dispatchEvent(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: JSON.stringify(SESION), newValue: null }));
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(OTRA));
    dispatchEvent(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: null, newValue: JSON.stringify(OTRA) }));
    await calma();
    // En medio del sorteo nada cambia.
    expect(ui.currentSession()?.address).toBe(`tk:${"a".repeat(64)}`);
    tecla.anotarSelloEnCurso(false);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    // Ya no es la que salió, y la sesión de la que entró sigue guardada.
    expect(ui.currentSession()?.address).toBe(`tk:${"b".repeat(64)}`);
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).toBe(JSON.stringify(OTRA));
  });

  it("Salir en otra pestaña durante un sello que no sale: no espera una lista que no se arma", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    const tecla = await import("../ingreso/tecla");
    tecla.anotarSelloEnCurso(true);
    localStorage.removeItem("tinkazo.ingreso.sesion.mainnet");
    dispatchEvent(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: JSON.stringify(SESION), newValue: null }));
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    // El sello no salió: la página queda quieta sin otra lista.
    tecla.anotarSelloEnCurso(false);
    expect(ui.currentSession()).toBeNull();
  });

  it("una sesión de Google del proveedor que quedó en el navegador no se usa para entrar: queda guardada, y se entra con Google", async () => {
    localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
    localStorage.setItem("tinkazo.session.kind.mainnet", "google");
    const ui = await cargar();
    // No se le pregunta nada al proveedor, y la cabecera no dice que retoma.
    expect(h.config).toBeNull();
    expect(ui.estadoDeLaCuenta().estado).not.toBe("retomando");
    expect(ui.currentSession()).toBeNull();
    // Nada se borra: la marca sigue para cuando haga falta la plata.
    expect(localStorage.getItem("tinkazo.pollar.intent.mainnet")).toBe("google");
    expect(localStorage.getItem("tinkazo.session.kind.mainnet")).toBe("google");
    await ui.entrar();
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
  });

  it("una sesión del proveedor con correo, la de Más formas, se sigue retomando como hoy", async () => {
    localStorage.setItem("tinkazo.pollar.intent.mainnet", "email");
    localStorage.setItem("tinkazo.session.kind.mainnet", "google");
    await cargar();
    // La retoma baja el kit del proveedor de fondo: se espera, con tope.
    await vi.waitFor(() => expect(h.config).not.toBeNull(), { timeout: 5_000 });
  });

  it("la puerta de la herramienta no repite la línea de los términos: la única es la de junto al botón de Google", async () => {
    const ui = await cargar();
    ui.pedirEntrar();
    await calma();
    expect(document.querySelector("#gate .login-terminos")).toBeNull();
  });

  it("un pedido de ir al proveedor que no pudo arrancar no deja la próxima entrada yendo al proveedor", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    h.google = "sin-sesion";
    const ui = await cargar();
    // Mientras la primera sigue abriendo la cuenta del proveedor, un segundo pedido no tiene nada que abrir.
    let segundo = false;
    document.addEventListener("tinkazo:cuenta", () => {
      if (segundo || ui.estadoDeLaCuenta().estado !== "conectando") return;
      segundo = true;
      h.puente?.entrarConElProveedor();
    });
    h.puente?.entrarConElProveedor();
    // La primera no termina (el proveedor no arma la entrada), y vuelve la sesión propia.
    await vi.waitFor(() => expect(h.retomas).toBe(2), { timeout: 5_000 });
    expect(segundo).toBe(true);
    await calma();
    await ui.cerrarSesion();
    h.ventanas = [];
    await ui.entrar();
    await calma();
    expect(h.ventanas).toEqual(["entrar"]);
  });

  it("sin el Google del proveedor en este armado, Elegir tu cuenta para sellar abre sus otras formas y no la ventana de entrar de Tinkazo", async () => {
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(document.querySelector(".ent-velo.in-ventana")).not.toBeNull(), { timeout: 5_000 });
    expect(h.ventanas).toEqual([]);
    // Mientras elige, la sesión propia sigue en la página.
    expect(ui.currentSession()?.label).toBe("Tinkazo");
  });

  it("si la ventana de entrar no baja, el toque en Entrar lo dice, con la vuelta que guarda la lista y recarga", async () => {
    // El módulo del ingreso propio no baja (sin red, o una versión nueva publicada con la pestaña abierta).
    vi.doMock("../ingreso/entrada", () => {
      throw new Error("no bajó");
    });
    try {
      const ui = await cargar();
      await ui.entrar();
      await vi.waitFor(() => expect(document.querySelector(".wallet-notice.bad")).not.toBeNull(), { timeout: 3_000 });
    } finally {
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
    const { t } = await import("../i18n");
    const aviso = document.querySelector<HTMLElement>(".wallet-notice.bad");
    expect(aviso?.getAttribute("role")).toBe("alert");
    expect(aviso?.textContent).toContain(t("loginAbrirFallo"));
    // Su vuelta (recargar) y cerrar: nunca un toque mudo.
    const botones = [...(aviso?.querySelectorAll("button") ?? [])].map((b) => b.textContent);
    expect(botones).toEqual([t("loginRecargar"), t("loginClose")]);
    expect(h.ventanas).toEqual([]);
  });

  it("si el ingreso no baja, lo que esperaba a que ofreciera lo suyo (los pasos de Luma) sigue sin él", async () => {
    vi.doMock("../ingreso/entrada", () => {
      throw new Error("no bajó");
    });
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    try {
      await cargar();
      expect(await (await import("./oferta-de-entrada")).cuandoTermineLaOferta()).toBe(true);
    } finally {
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("sin internet, el primer toque en Entrar lo dice con qué hacer. Con internet otra vez, el toque siguiente vuelve solo a la ventana (#793)", async () => {
    vi.doMock("../ingreso/entrada", () => {
      throw new Error("no bajó");
    });
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    document.body.dataset.vista = "portada";
    let contesta = false;
    const pedidos: string[] = [];
    vi.stubGlobal("fetch", async (que: string, o?: RequestInit) => {
      pedidos.push(`${o?.method} ${que}`);
      if (!contesta) throw new TypeError("Failed to fetch");
      return new Response(null);
    });
    try {
      const ui = await cargar();
      const { t } = await import("../i18n");
      const { MARCA_INGRESAR } = await import("./cuenta-estado");
      const avisos = (): (string | null | undefined)[] => [...document.querySelectorAll(".wallet-notice.bad")].map((a) => a.querySelector("p")?.textContent);
      const boton = (): HTMLButtonElement | null => document.querySelector(".wallet-notice.bad button");
      await ui.entrar();
      await vi.waitFor(() => expect(avisos()).toEqual([t("loginSinInternet")]), { timeout: 5_000 });
      expect(document.querySelector(".wallet-notice.bad")?.getAttribute("role")).toBe("alert");
      expect(boton()?.textContent).toBe(t("clProbarDeNuevo"));
      // Todavía sin internet: contesta en el acto y no recarga (quedaría en la página de error del navegador). Lo vuelve a decir, con el
      // foco en su botón. También si el navegador cree que hay internet y no hay.
      pedidos.length = 0;
      enLinea.mockReturnValue(true);
      boton()?.click();
      expect(avisos()).toEqual([t("loginMirandoInternet")]);
      await vi.waitFor(() => expect(avisos()).toEqual([t("loginSinInternet")]), { timeout: 5_000 });
      expect(pedidos).toEqual([`HEAD ${location.pathname}`]);
      expect(document.activeElement).toBe(boton());
      expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
      // Volvió, aunque el navegador todavía no lo sepa: el toque en Entrar deja pedida la ventana y recarga, y la página nueva la abre
      // en la herramienta.
      enLinea.mockReturnValue(false);
      contesta = true;
      await ui.entrar();
      await vi.waitFor(() => expect(sessionStorage.getItem(MARCA_INGRESAR)).toBe("1"), { timeout: 5_000 });
      expect(location.hash).toBe("#sortear");
    } finally {
      enLinea.mockRestore();
      delete document.body.dataset.vista;
      history.replaceState(null, "", location.pathname);
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  /**
   * La página con la ventana de entrar que no baja, y lo que hace falta para mirar si recargó. Lo que la frena se arma antes de pedirla: en una
   * máquina cargada se la puede soltar antes de que la página la pida, y quedaba colgada para siempre.
   */
  const sinLaVentana = async (que: () => unknown, red: typeof fetch) => {
    vi.doMock("../ingreso/entrada", que as never);
    const pedidos: string[] = [];
    vi.stubGlobal("fetch", (async (a: string, o?: RequestInit) => {
      if (o?.method === "HEAD") pedidos.push(a);
      return red(a, o);
    }) as typeof fetch);
    const ui = await cargar();
    const { t } = await import("../i18n");
    const { app } = await import("../state");
    const { MARCA_INGRESAR } = await import("./cuenta-estado");
    return {
      ui, t, app, pedidos,
      avisos: () => [...document.querySelectorAll(".wallet-notice")].map((a) => a.querySelector("p")?.textContent),
      botones: () => [...document.querySelectorAll<HTMLButtonElement>(".wallet-notice button")],
      recargo: () => sessionStorage.getItem(MARCA_INGRESAR) === "1",
    };
  };
  const noBaja = (): never => {
    throw new Error("no bajó");
  };
  const contesta = (async () => new Response(null)) as typeof fetch;

  it("si la ventana no baja lo dice en el acto, aunque nadie conteste si hay otra versión, y no lo cambia después", async () => {
    document.head.insertAdjacentHTML("beforeend", '<script type="module" src="/assets/index-VIEJA.js"></script>');
    try {
      let cortar: () => void = () => undefined;
      const p = await sinLaVentana(noBaja, (() => new Promise((_, no) => (cortar = () => no(new TypeError("Failed to fetch"))))) as typeof fetch);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]), { timeout: 5_000 });
      cortar();
      await new Promise((r) => setTimeout(r, 20));
      expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]);
      expect(document.getElementById("version-nueva")).toBeNull();
    } finally {
      document.head.querySelector('script[src*="VIEJA"]')?.remove();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("el Recargar de esa cinta vuelve con la ventana de entrar solo mientras sea lo que falta: con un sorteo sin terminar recarga y nada más", async () => {
    document.head.insertAdjacentHTML("beforeend", '<script type="module" src="/assets/index-VIEJA.js"></script>');
    try {
      const p = await sinLaVentana(noBaja, (async () => new Response('<!doctype html><script type="module" src="/assets/index-NUEVA.js"></script>', { headers: { "content-type": "text/html" } })) as typeof fetch);
      await p.ui.entrar();
      await vi.waitFor(() => expect(document.getElementById("version-nueva")).not.toBeNull(), { timeout: 5_000 });
      const recargar = document.querySelector<HTMLButtonElement>("#version-nueva button");
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      p.pedidos.length = 0;
      recargar?.click();
      await new Promise((r) => setTimeout(r, 30));
      // No le habla de entrar: mira que haya internet, y recarga.
      expect([p.avisos(), p.pedidos.length, p.recargo()]).toEqual([[], 1, false]);
      p.app.frozen = null;
      recargar?.click();
      await vi.waitFor(() => expect(p.recargo()).toBe(true), { timeout: 5_000 });
    } finally {
      document.head.querySelector('script[src*="VIEJA"]')?.remove();
      document.getElementById("version-nueva")?.remove();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si una parte de la página se cortó al bajar lo dice con Recargar y seguir, nunca en un sorteo ni encima de otro aviso", async () => {
    const p = await sinLaVentana(noBaja, contesta);
    p.app.frozen = { names: ["Ana", "Beto"] } as never;
    expect([p.ui.avisarQueFaltaUnaParte(), p.avisos()]).toEqual([false, []]);
    p.app.frozen = null;
    expect(p.ui.avisarQueFaltaUnaParte()).toBe(true);
    expect(p.avisos()).toEqual(["Falta una parte de la página."]);
    expect(p.botones()[0]?.textContent).toBe("Recargar y seguir");
    expect(p.ui.avisarQueFaltaUnaParte()).toBe(false);
    // En un sorteo se guarda (`styles.css`), y vuelve cuando termina.
    expect(document.querySelector(".wallet-notice")?.matches(".falta-una-parte")).toBe(true);
    vi.doMock("../ingreso/entrada", fabricaDeEntrada);
  });

  it("con un enlace en vivo, que se cura solo, o con el aviso de la carga a la vista, no suma otro aviso", async () => {
    const p = await sinLaVentana(noBaja, contesta), antes = location.href, aviso = document.createElement("div");
    aviso.id = "aviso-carga";
    try {
      for (const enlace of ["espectador", "participante", "juntos"]) {
        history.replaceState(null, "", `/#${enlace}=x`);
        expect([p.ui.avisarQueFaltaUnaParte(), p.avisos()], enlace).toEqual([false, []]);
      }
      history.replaceState(null, "", antes);
      document.documentElement.append(aviso);
      expect([p.ui.avisarQueFaltaUnaParte(), p.avisos()]).toEqual([false, []]);
      aviso.remove();
      expect(p.ui.avisarQueFaltaUnaParte()).toBe(true);
    } finally {
      history.replaceState(null, "", antes);
      aviso.remove();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("con el resultado a la vista no manda a recargar antes de sortear: eso ya pasó", async () => {
    const p = await sinLaVentana(noBaja, contesta);
    p.app.frozen = { names: ["Ana", "Beto"] } as never;
    p.app.drawn = { winners: [0] } as never;
    expect([p.ui.avisarQueFaltaUnaParte(), p.avisos()]).toEqual([false, []]);
    p.app.frozen = p.app.drawn = null;
    expect(p.ui.avisarQueFaltaUnaParte()).toBe(true);
    vi.doMock("../ingreso/entrada", fabricaDeEntrada);
  });

  it("Recargar con internet lento: si mientras mira empieza un sorteo no lo corta, y queda para la lista que sigue", async () => {
    let llega: () => void = () => undefined;
    const p = await sinLaVentana(noBaja, (() => new Promise((r) => (llega = () => r(new Response(null))))) as typeof fetch), { cuandoSeVa } = await import("../se-va");
    const seFue = vi.fn(), otraVez = vi.fn();
    cuandoSeVa(seFue);
    p.ui.avisarQueFaltaUnaParte(otraVez);
    p.botones()[0]?.click();
    await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginMirandoInternet")]), { timeout: 5_000 });
    p.app.frozen = { names: ["Ana", "Beto"] } as never;
    llega();
    await vi.waitFor(() => expect(otraVez).toHaveBeenCalledTimes(1), { timeout: 5_000 });
    expect([p.avisos(), seFue.mock.calls.length]).toEqual([[], 0]);
    p.app.frozen = null;
    vi.doMock("../ingreso/entrada", fabricaDeEntrada);
  });

  it("Recargar y seguir sin internet no recarga: lo dice, con el mismo botón a mano", async () => {
    const enLinea = vi.spyOn(navigator, "onLine", "get");
    try {
      let hay = true;
      const p = await sinLaVentana(noBaja, (async () => (hay ? new Response(null) : Promise.reject(new TypeError("Failed to fetch")))) as typeof fetch), { cuandoSeVa } = await import("../se-va");
      const seFue = vi.fn();
      cuandoSeVa(seFue);
      p.ui.avisarQueFaltaUnaParte();
      enLinea.mockReturnValue(hay = false);
      p.botones()[0]?.click();
      await vi.waitFor(() => expect(p.avisos()).toEqual(["No tenés internet. Cuando vuelva, tocá Recargar y seguir otra vez."]), { timeout: 5_000 });
      expect(seFue).not.toHaveBeenCalled();
      expect(p.botones()[0]?.textContent).toBe("Recargar y seguir");
      // Volvió: deja de decir que no hay, y vuelve a decir por qué está.
      enLinea.mockReturnValue(hay = true);
      dispatchEvent(new Event("online"));
      await vi.waitFor(() => expect(p.avisos()).toEqual(["Falta una parte de la página."]), { timeout: 5_000 });
      p.botones()[0]?.click();
      await vi.waitFor(() => expect(seFue).toHaveBeenCalledTimes(1), { timeout: 5_000 });
    } finally {
      enLinea.mockRestore();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("la cinta de versión nueva que dijo que no hay internet vuelve a decir lo suyo cuando internet vuelve", async () => {
    let hay = false;
    const p = await sinLaVentana(noBaja, (async () => (hay ? new Response(null) : Promise.reject(new TypeError("Failed to fetch")))) as typeof fetch);
    const cinta = document.body.appendChild(document.createElement("div")), dice = cinta.appendChild(document.createElement("span"));
    cinta.id = "version-nueva";
    try {
      p.ui.recargarEnSuLugar();
      await vi.waitFor(() => expect(dice.textContent).toBe("No tenés internet. Cuando vuelva, tocá Recargar otra vez."), { timeout: 5_000 });
      hay = true;
      dispatchEvent(new Event("online"));
      await vi.waitFor(() => expect(dice.textContent).toBe(p.t("nuevaVersionAviso")), { timeout: 5_000 });
      expect(p.avisos()).toEqual([]);
    } finally {
      cinta.remove();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si no bajó porque se publicó otra versión, el aviso le deja su lugar a la cinta: se dice una sola vez", async () => {
    document.head.insertAdjacentHTML("beforeend", '<script type="module" src="/assets/index-VIEJA.js"></script>');
    try {
      const p = await sinLaVentana(noBaja, (async () => new Response('<!doctype html><script type="module" src="/assets/index-NUEVA.js"></script>', { headers: { "content-type": "text/html" } })) as typeof fetch);
      await p.ui.entrar();
      await vi.waitFor(() => expect(document.getElementById("version-nueva")).not.toBeNull(), { timeout: 5_000 });
      expect(p.avisos()).toEqual([]);
    } finally {
      document.head.querySelector('script[src*="VIEJA"]')?.remove();
      document.getElementById("version-nueva")?.remove();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("cuando vuelve internet el aviso lo dice y deja su botón, con el foco donde estaba", async () => {
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const p = await sinLaVentana(noBaja, contesta);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginSinInternet")]), { timeout: 5_000 });
      p.botones()[0]?.focus();
      enLinea.mockReturnValue(true);
      dispatchEvent(new Event("online"));
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginVolvioInternet")]), { timeout: 5_000 });
      expect(p.botones()[0]?.textContent).toBe(p.t("clProbarDeNuevo"));
      expect(document.activeElement).toBe(p.botones()[0]);
    } finally {
      enLinea.mockRestore();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("con un sorteo en marcha nada recarga la página: ni otro toque en Entrar ni el botón del aviso. El aviso vuelve con el resultado cerrado (#793)", async () => {
    try {
      const p = await sinLaVentana(noBaja, contesta);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]), { timeout: 5_000 });
      vi.useFakeTimers();
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      p.botones()[0]?.click();
      expect(p.avisos()).toEqual([p.t("loginTrasElSorteo")]);
      expect(p.botones().map((b) => b.textContent)).toEqual([p.t("loginClose")]);
      p.botones()[0]?.click();
      await p.ui.entrar();
      await vi.advanceTimersByTimeAsync(0);
      expect(p.avisos()).toEqual([p.t("loginTrasElSorteo")]);
      p.botones()[0]?.click();
      // El show: nada nuevo, tampoco con el resultado puesto y sin cerrar.
      document.body.toggleAttribute("data-show", true);
      p.app.drawn = {} as never;
      await vi.advanceTimersByTimeAsync(20_000);
      expect(p.avisos()).toEqual([]);
      document.body.removeAttribute("data-show");
      // Un instante sin nada encima, y se abre el resultado en grande: el aviso espera a que se cierre.
      await vi.advanceTimersByTimeAsync(500);
      const grande = document.createElement("div");
      grande.className = "sala pantalla";
      document.body.append(grande);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(p.avisos()).toEqual([]);
      grande.remove();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]);
      expect(p.pedidos).toEqual([]);
      expect(p.recargo()).toBe(false);
      p.botones()[0]?.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(p.recargo()).toBe(true);
    } finally {
      vi.useRealTimers();
      document.body.removeAttribute("data-show");
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("la línea que lleva a quien ganó a su código no deja esperando para siempre el aviso del final (issue 848)", async () => {
    try {
      const p = await sinLaVentana(noBaja, contesta);
      const linea = Object.assign(document.createElement("div"), { className: "wallet-notice" });
      linea.dataset.cobro = "oferta";
      document.body.prepend(linea);
      const aviso = (): string | null | undefined => document.querySelector(".wallet-notice.bad p")?.textContent;
      await p.ui.entrar();
      await vi.waitFor(() => expect(aviso()).toBe(p.t("loginAbrirFallo")), { timeout: 5_000 });
      vi.useFakeTimers();
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      document.querySelector<HTMLButtonElement>(".wallet-notice.bad button")?.click();
      expect(aviso()).toBe(p.t("loginTrasElSorteo"));
      p.app.drawn = {} as never;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(aviso()).toBe(p.t("loginAbrirFallo"));
      expect(linea.isConnected).toBe(true);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("con el resultado en grande abierto nada recarga ni avisa, y lo que se contestó con la lista sellada no queda encima del show (#793)", async () => {
    try {
      const p = await sinLaVentana(noBaja, contesta);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]), { timeout: 5_000 });
      vi.useFakeTimers();
      const boton = p.botones()[0];
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      p.app.drawn = {} as never;
      const grande = document.createElement("div");
      grande.className = "sala pantalla";
      document.body.append(grande);
      boton?.click();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(p.avisos()).toEqual([]);
      expect(p.recargo()).toBe(false);
      grande.remove();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]);
      // El premio siguiente: se le contesta con la lista sellada, y con el show esa línea se va sola.
      p.app.drawn = null;
      p.botones()[0]?.click();
      expect(p.avisos()).toEqual([p.t("loginTrasElSorteo")]);
      document.body.toggleAttribute("data-show", true);
      await vi.advanceTimersByTimeAsync(500);
      expect(p.avisos()).toEqual([]);
    } finally {
      vi.useRealTimers();
      document.body.removeAttribute("data-show");
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("con los premios de a uno, entre un premio y el siguiente el sorteo sigue: el aviso y la recarga esperan al último", async () => {
    try {
      const p = await sinLaVentana(noBaja, contesta);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]), { timeout: 5_000 });
      vi.useFakeTimers();
      p.app.frozen = { names: ["Ana", "Beto", "Nora"] } as never;
      p.app.drawn = { winners: [2, 0], revelados: 1 } as never;
      p.botones()[0]?.click();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(p.avisos()).toEqual([p.t("loginTrasElSorteo")]);
      expect(p.recargo()).toBe(false);
      // El show del que sigue, con el resultado en grande: nada encima de quien gana.
      document.body.toggleAttribute("data-show", true);
      (p.app.drawn as unknown as { revelados: number }).revelados = 2;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(p.avisos()).toEqual([]);
      document.body.removeAttribute("data-show");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]);
      // Con el resultado en duda, los lugares que faltan no se muestran nunca: no se los espera.
      p.app.drawn = { winners: [2, 0], revelados: 1, noCoincide: true } as never;
      p.botones()[0]?.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(p.recargo()).toBe(true);
    } finally {
      vi.useRealTimers();
      document.body.removeAttribute("data-show");
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  /** La ventana de entrar baja recién cuando la prueba lo dice, y el aviso de que internet está lento ya está a la vista. */
  const lenta = async (): Promise<Awaited<ReturnType<typeof sinLaVentana>> & { bajar(): Promise<void> }> => {
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    const p = await sinLaVentana(async () => {
      await llega;
      return fabricaDeEntrada();
    }, contesta);
    vi.useFakeTimers();
    void p.ui.entrar();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(p.avisos()).toEqual([p.t("loginLento")]);
    return {
      ...p,
      bajar: async () => {
        bajar();
        // Que llegó, dicho por el mismo módulo: su pedido y el de la página son uno solo. El reloj de mentira sigue puesto, con lo que espera.
        await import("../ingreso/entrada");
        await vi.advanceTimersByTimeAsync(0);
      },
    };
  };

  it("quien tocó el botón de internet lento con un sorteo en marcha no lee después que falló: la ventana llegó, y se le ofrece entrar", async () => {
    try {
      const p = await lenta();
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      p.botones()[0]?.click();
      expect(p.avisos()).toEqual([p.t("loginTrasElSorteo")]);
      document.body.toggleAttribute("data-show", true);
      await vi.advanceTimersByTimeAsync(1_000);
      await p.bajar();
      expect(h.ventanas).toEqual([]);
      p.app.drawn = {} as never;
      document.body.removeAttribute("data-show");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(p.avisos()).toEqual([p.t("loginYaSePuede")]);
      expect(p.recargo()).toBe(false);
      vi.useRealTimers();
      p.botones()[0]?.click();
      await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: 5_000 });
      expect(p.avisos()).toEqual([]);
    } finally {
      vi.useRealTimers();
      document.body.removeAttribute("data-show");
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si al terminar el sorteo la ventana todavía baja, dice que internet está lento y no que falló", async () => {
    try {
      const p = await lenta();
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      p.botones()[0]?.click();
      document.body.toggleAttribute("data-show", true);
      await vi.advanceTimersByTimeAsync(1_000);
      p.app.drawn = {} as never;
      document.body.removeAttribute("data-show");
      await vi.advanceTimersByTimeAsync(2_000);
      expect(p.avisos()).toEqual([p.t("loginLento")]);
      await p.bajar();
      vi.useRealTimers();
      await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: 5_000 });
      expect(p.avisos()).toEqual([]);
    } finally {
      vi.useRealTimers();
      document.body.removeAttribute("data-show");
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si a los siete segundos no se podía decir nada, el toque que sigue al sorteo se contesta igual: no queda mudo", async () => {
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, contesta);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(1_000);
      document.body.toggleAttribute("data-show", true);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(p.avisos()).toEqual([]);
      document.body.removeAttribute("data-show");
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(0);
      expect(p.avisos()).toEqual([p.t("loginLento")]);
    } finally {
      vi.useRealTimers();
      bajar();
      document.body.removeAttribute("data-show");
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("la ventana que llega en pleno sorteo no se abre, y al final se ofrece entrar sin que la persona vuelva a tocar. Es una buena noticia, no un error", async () => {
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, contesta);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(1_000);
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      bajar();
      await import("../ingreso/entrada");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(h.ventanas).toEqual([]);
      expect(p.avisos()).toEqual([]);
      p.app.drawn = {} as never;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(p.avisos()).toEqual([p.t("loginYaSePuede")]);
      const aviso = document.querySelector(".wallet-notice");
      expect(aviso?.getAttribute("role")).toBe("status");
      expect(aviso?.classList.contains("bad")).toBe(false);
      expect([...(aviso?.querySelectorAll("button") ?? [])].map((b) => b.textContent)).toEqual([p.t("cuentaEntrar"), p.t("loginClose")]);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("quien tocó Volver a cargar justo cuando empezaba un sorteo recibe su respuesta al final, aunque la ventana haya llegado", async () => {
    let contestar: (r: Response) => void = () => undefined;
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, (() => new Promise<Response>((r) => (contestar = r))) as typeof fetch);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(7_000);
      p.botones()[0]?.click();
      expect(p.avisos()).toEqual([p.t("loginMirandoInternet")]);
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      contestar(new Response(null));
      bajar();
      await import("../ingreso/entrada");
      await vi.advanceTimersByTimeAsync(5_000);
      expect(p.avisos()).toEqual([]);
      expect(p.recargo()).toBe(false);
      p.app.drawn = {} as never;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(p.avisos()).toEqual([p.t("loginYaSePuede")]);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si al terminar el sorteo la persona ya abrió la ventana de entrar, no le sale ningún aviso encima", async () => {
    try {
      const p = await lenta();
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      p.botones()[0]?.click();
      expect(p.avisos()).toEqual([p.t("loginTrasElSorteo")]);
      await p.bajar();
      p.app.drawn = {} as never;
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(0);
      expect(h.ventanas).toEqual(["entrar"]);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(p.avisos()).toEqual([]);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("que la del proveedor no haya bajado antes no hace decir que falló Entrar: la ventana de Tinkazo llegó", async () => {
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, contesta);
      vi.doMock("../ingreso/escena/ventana", () => {
        throw new Error("no bajó");
      });
      await p.ui.openPicker({ cuenta: "proveedor" });
      expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]);
      vi.doUnmock("../ingreso/escena/ventana");
      p.botones().at(-1)?.click();
      expect(p.avisos()).toEqual([]);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(1_000);
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      bajar();
      await import("../ingreso/entrada");
      await vi.advanceTimersByTimeAsync(0);
      p.app.drawn = {} as never;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(p.avisos()).toEqual([p.t("loginYaSePuede")]);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it.each([[true, false], [false, true]])("la ventana de entrar vuelve a pedir los estilos caídos con la página libre, y no con la lista sellada (sellada: %j)", async (sellada, pide) => {
    const p = await sinLaVentana(fabricaDeEntrada, contesta);
    const hoja = document.createElement("link");
    hoja.rel = "stylesheet";
    hoja.href = "/caida.css";
    document.head.append(hoja);
    try {
      hoja.dispatchEvent(new Event("error"));
      if (sellada) p.app.frozen = { names: ["Ana", "Beto"] } as never;
      void p.ui.entrar();
      await vi.waitFor(() => expect(h.ventanas.length > 0 || !hoja.isConnected).toBe(true), { timeout: 5_000 });
      expect(!hoja.isConnected).toBe(pide);
      document.querySelector('link[href="/caida.css"]')?.dispatchEvent(new Event("load"));
      await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: 5_000 });
    } finally {
      document.querySelector('link[href="/caida.css"]')?.remove();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  // El toque de Sellar, el que espera para seguir solo y el de Sortear. Con el ingreso propio prendido o apagado: no depende de él.
  it.each(["1", ""])("desde el toque de Sellar o de Sortear, un toque en Entrar no dice nada nuevo y no recarga. Queda para el final (ingreso propio: %j)", async (prendido) => {
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    const { marcarToqueQueEspera } = await import("./toque-que-espera");
    const { marcarEnMarcha, soltarLaMarcha } = await import("./sorteo-en-marcha");
    const sello = {};
    try {
      const p = await sinLaVentana(noBaja, contesta);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]), { timeout: 5_000 });
      vi.stubEnv("VITE_INGRESO_PROPIO", prendido);
      vi.useFakeTimers();
      const tramos: [() => void, () => void][] = [
        [() => marcarTocoSellar(true), () => marcarTocoSellar(false)],
        [() => marcarToqueQueEspera(Date.now() + 60_000), () => marcarToqueQueEspera(null)],
        [() => marcarEnMarcha(sello), () => soltarLaMarcha(sello)],
      ];
      for (const [empieza, termina] of tramos) {
        empieza();
        p.botones()[0]?.click();
        await vi.advanceTimersByTimeAsync(10_000);
        expect(p.avisos()).toEqual([]);
        expect(p.recargo()).toBe(false);
        termina();
        await vi.advanceTimersByTimeAsync(1_000);
        expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]);
      }
      expect(p.pedidos).toEqual([]);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("quien toca Entrar mientras se sella no ve el aviso de que tarda. Si la ventana llega en ese rato se abre: la pidió", async () => {
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, contesta);
      marcarTocoSellar(true);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(p.avisos()).toEqual([]);
      vi.useRealTimers();
      bajar();
      await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: 5_000 });
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si el sorteo empieza mientras mira si hay internet, no recarga ni dice nada en el medio", async () => {
    let contestar: (r: Response) => void = () => undefined;
    try {
      const p = await sinLaVentana(noBaja, (() => new Promise<Response>((r) => (contestar = r))) as typeof fetch);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]), { timeout: 5_000 });
      vi.useFakeTimers();
      p.botones()[0]?.click();
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      contestar(new Response(null));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(p.avisos()).toEqual([]);
      expect(p.recargo()).toBe(false);
      p.app.frozen = null;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("con internet lento no dice que no hay: lo dice como es, y el botón recarga sin volver a mirar", async () => {
    const colgado = ((_: string, o?: RequestInit) =>
      new Promise((_r, no) => o?.signal?.addEventListener("abort", () => no(new DOMException("cortado", "AbortError"))))) as unknown as typeof fetch;
    try {
      const p = await sinLaVentana(noBaja, colgado);
      await p.ui.entrar();
      await vi.waitFor(() => expect(p.avisos()).toEqual([p.t("loginAbrirFallo")]), { timeout: 5_000 });
      vi.useFakeTimers();
      p.botones()[0]?.click();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(p.avisos()).toEqual([p.t("loginLento")]);
      expect(document.activeElement).toBe(p.botones()[0]);
      expect(p.recargo()).toBe(false);
      p.botones()[0]?.click();
      expect(p.recargo()).toBe(true);
      expect(p.pedidos).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si la ventana de entrar tarda en bajar, a los siete segundos lo dice. Si llega, el aviso se va y se abre una sola", async () => {
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, contesta);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(6_000);
      expect(p.avisos()).toEqual([]);
      // Otro toque mientras tanto no pide otra ventana.
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(p.avisos()).toEqual([p.t("loginLento")]);
      // Cerró el aviso y volvió a tocar: se le contesta otra vez.
      p.botones().at(-1)?.click();
      expect(p.avisos()).toEqual([]);
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(0);
      expect(p.avisos()).toEqual([p.t("loginLento")]);
      vi.useRealTimers();
      bajar();
      await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: 5_000 });
      expect(p.avisos()).toEqual([]);
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("cerrar el aviso de que internet está lento no frena la ventana: cuando llega, se abre (#793)", async () => {
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, contesta);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(7_000);
      p.botones().at(-1)?.click();
      expect(p.avisos()).toEqual([]);
      vi.useRealTimers();
      bajar();
      await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: 5_000 });
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("si mientras baja empieza un sorteo, la ventana de entrar no se abre encima ni sale el aviso de que tarda", async () => {
    let bajar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (bajar = r));
    try {
      const p = await sinLaVentana(async () => {
        await llega;
        return fabricaDeEntrada();
      }, contesta);
      vi.useFakeTimers();
      void p.ui.entrar();
      await vi.advanceTimersByTimeAsync(1_000);
      p.app.frozen = { names: ["Ana", "Beto"] } as never;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(p.avisos()).toEqual([]);
      vi.useRealTimers();
      bajar();
      await calma();
      await calma();
      expect(h.ventanas).toEqual([]);
      // Terminado, el toque siguiente la abre.
      p.app.frozen = null;
      await p.ui.entrar();
      await vi.waitFor(() => expect(h.ventanas).toEqual(["entrar"]), { timeout: 5_000 });
    } finally {
      vi.useRealTimers();
      vi.doMock("../ingreso/entrada", fabricaDeEntrada);
    }
  });

  it("con la sesión propia adentro, la ventana de siempre (la sala de equipos) sigue por la cuenta del proveedor y no abre el selector", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    void ui.openPicker({ volverA: document.body });
    await calma();
    expect(document.querySelector(".ent-velo.in-ventana")).toBeNull();
    expect(h.ventanas).toEqual([]);
    // Fue al proveedor, como Elegir tu cuenta para sellar, con la sesión propia guardada.
    expect(h.config).not.toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).not.toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.mainnet")).toBe("1");
  });

  it("la ventana de entrar recibe el correo de este armado, y las billeteras probadas en la compu: en el celular todavía no hay ninguna", async () => {
    const ui = await cargar();
    await ui.entrar();
    await calma();
    expect(await h.puente?.formas().billeteras?.()).toEqual([]);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("hover: hover"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    const formas = h.puente?.formas();
    expect(Object.keys(formas ?? {})).toEqual(["correo", "billeteras", "yaInstale"]);
    // Albedo todavía no hizo su sello oficial: en Oficial no se ofrece.
    expect((await formas?.billeteras?.())?.map((b) => b.nombre)).toEqual(["Varial"]);
    expect(formas?.correo?.tambienGoogle).toBe(false);
    // Google es el de Tinkazo: el del proveedor no va.
    expect(formas?.google).toBeUndefined();
  });

  it("para la sala de equipos, en Oficial y sin nadie adentro, la ventana ofrece solo cuentas con dirección, y la que entra vuelve al recargar", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("hover: hover"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    h.freighter = true;
    const ui = await cargar();
    await ui.openPicker({ motivo: "Entrá para abrir el registro", conDireccion: true });
    // No es la de Tinkazo: su Google deja una sesión sin dirección, y con ella el registro no se abre.
    expect(h.ventanas).toEqual([]);
    const ve = (q: string): boolean => document.querySelector(`.ent-velo ${q}`)?.closest("[hidden]") === null;
    expect(document.querySelector("#ent-titulo")?.textContent).toBe("Entrá para abrir el registro");
    expect([ve(".login-google"), ve('[data-ir="correo"]'), ve('[data-ir="billetera"]')]).toEqual([true, true, true]);
    const { freighterWallet } = await import("../stellar/wallet-lite");
    vi.spyOn(freighterWallet, "connect").mockResolvedValue("GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY");
    vi.spyOn(freighterWallet, "networkPassphrase").mockResolvedValue(MAIN);
    document.querySelector<HTMLElement>('[data-ir="billetera"]')?.click();
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Varial"]')).not.toBeNull());
    document.querySelector<HTMLElement>('[data-billetera="Varial"]')?.click();
    await vi.waitFor(() => expect(ui.currentSession()?.label).toBe(freighterWallet.label), { timeout: 5000 });
    await vi.waitFor(() => expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.mainnet")).toBe("1"), { timeout: 5000 });
  });

  it("quien entra con una billetera sin fondos desde la ventana de Tinkazo ve el paso para cargarla", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("hover: hover"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    h.freighter = true;
    h.saldo = 0.5;
    const ui = await cargar();
    await ui.entrar();
    await calma();
    const { abrirEntrada } = await import("../ingreso/escena/ventana"), { freighterWallet } = await import("../stellar/wallet-lite");
    vi.spyOn(freighterWallet, "connect").mockResolvedValue("GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY");
    vi.spyOn(freighterWallet, "networkPassphrase").mockResolvedValue(MAIN);
    const v = abrirEntrada({ modo: "entrar", paso: "billetera", formas: h.puente?.formas() ?? {} });
    h.cerrar = () => v.cerrar(true);
    await vi.waitFor(() => expect(document.querySelector('[data-billetera="Varial"]')).not.toBeNull());
    document.querySelector<HTMLElement>('[data-billetera="Varial"]')?.click();
    await vi.waitFor(() => expect(document.querySelector(".modal-back .fund")).not.toBeNull(), { timeout: 5000 });
    expect(document.querySelector(".ent-velo")).toBeNull();
    expect(ui.currentSession()?.label).toBe(freighterWallet.label);
  });

  it("donde la cuenta tiene que ser la del proveedor: su Google, el correo y la línea de los términos, sin billetera, también con la sesión propia adentro", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    await ui.openPicker({ cuenta: "proveedor" });
    const ventana = document.querySelector(".ent-velo.in-ventana");
    expect(ventana?.querySelector(".login-google")).not.toBeNull();
    expect(ventana?.querySelector<HTMLElement>('[data-ir="correo"]')?.hidden).toBe(false);
    expect(ventana?.querySelector<HTMLElement>('[data-ir="billetera"]')?.hidden).toBe(true);
    expect(ventana?.querySelector<HTMLElement>(".ent-legal")?.hidden).toBe(false);
    ventana?.querySelector<HTMLButtonElement>(".ent-x")?.click();
  });

  it("Usar otra cuenta, con la sesión propia adentro, abre la ventana con su motivo y sus formas: no salta a Google", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    await ui.openPicker({ motivo: "Entrá para sellar tu lista", detalle: "Tu saldo sigue en la cuenta que dejás." });
    const ventana = document.querySelector(".ent-velo.in-ventana");
    expect(ventana?.querySelector("#ent-titulo")?.textContent).toBe("Entrá para sellar tu lista");
    expect(ventana?.querySelector("#ent-linea")?.textContent).toBe("Tu saldo sigue en la cuenta que dejás.");
    expect(ventana?.querySelector<HTMLElement>('[data-ir="correo"]')?.hidden).toBe(false);
    expect(ventana?.querySelector(".login-google")).not.toBeNull();
    // Al proveedor no se le pidió nada, y la sesión propia sigue.
    expect(h.config).toBeNull();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    ventana?.querySelector<HTMLButtonElement>(".ent-x")?.click();
  });

  it("la franja del cupón de un enlace le dice a la ventana de Tinkazo que es por el cupón", async () => {
    const ui = await cargar();
    await ui.entrar({ conTerminos: true, cupon: true });
    await calma();
    expect(h.pedido).toMatchObject({ cupon: true });
  });

  it("con la sesión propia adentro, entrar con Google del panel de una campaña va a la cuenta del proveedor y no queda mudo", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    void ui.entrar({ soloGoogle: true });
    await calma();
    expect(h.config).not.toBeNull();
    expect(h.ventanas).toEqual([]);
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).not.toBeNull();
  });

  it("quien llega a cobrar un premio entra por la cuenta del proveedor, que es la que recibe el premio, y al recargar se retoma esa", async () => {
    sessionStorage.setItem("tinkazo.campana.premio", String(Date.now() + 60_000));
    const ui = await cargar();
    await ui.entrar();
    expect(h.ventanas).toEqual([]);
    const google = document.querySelector<HTMLButtonElement>(".ent-velo.in-ventana .login-google");
    expect(google).not.toBeNull();
    google?.click();
    await calma();
    expect(h.config).not.toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.mainnet")).toBe("1");
  });

  it("quien llega a cobrar un premio y toca Entrar en la cabecera ve el Google del proveedor, no el de Tinkazo", async () => {
    sessionStorage.setItem("tinkazo.campana.premio", String(Date.now() + 60_000));
    const ui = await cargar();
    await ui.openPicker();
    await calma();
    expect(h.ventanas).toEqual([]);
    expect(document.querySelector(".ent-velo.in-ventana")).not.toBeNull();
  });

  it("Entrar en otra pestaña durante el sorteo no cambia esta pestaña: la retoma espera a la lista siguiente", async () => {
    const { ui, oir } = await cargarOyendo();
    expect(ui.currentSession()).toBeNull();
    const tecla = await import("../ingreso/tecla");
    tecla.anotarSelloEnCurso(true);
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    oir(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: null, newValue: JSON.stringify(SESION) }));
    await calma();
    expect(ui.currentSession()).toBeNull();
    tecla.anotarSelloEnCurso(false);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
  });

  it("lo que llega de otra pestaña durante el sorteo no borra nada guardado: se mira sin tocar, y se borra recién al salir", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const { ui, oir } = await cargarOyendo();
    const tecla = await import("../ingreso/tecla");
    tecla.anotarSelloEnCurso(true);
    // Otra pestaña deja una sesión que ya no sirve (vence dentro del margen).
    const porVencer = JSON.stringify({ ...SESION, sujeto: "b".repeat(64), vence: Date.now() + 30_000 });
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", porVencer);
    oir(new StorageEvent("storage", { key: "tinkazo.ingreso.sesion.mainnet", oldValue: JSON.stringify(SESION), newValue: porVencer }));
    await calma();
    expect(localStorage.getItem("tinkazo.ingreso.sesion.mainnet")).toBe(porVencer);
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    tecla.anotarSelloEnCurso(false);
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 1 } }));
    await calma();
    expect(ui.currentSession()).toBeNull();
  });

  it("mientras la ventana del proveedor está abierta, otro toque en Entrar no abre la de Tinkazo encima", async () => {
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    h.puente?.entrarConElProveedor();
    await calma();
    expect(ui.currentSession()).toBeNull();
    await ui.openPicker();
    await calma();
    expect(h.ventanas).toEqual([]);
  });

  it("en Prueba, la misma ventana con el Google del proveedor", async () => {
    h.red = "testnet";
    const ui = await cargar();
    await ui.entrar();
    expect(h.ventanas).toEqual([]);
    expect(h.config).toBeNull();
    document.querySelector<HTMLButtonElement>(".ent-velo.in-ventana .login-google")?.click();
    await calma();
    expect(h.config).not.toBeNull();
  });
});

describe("con la bandera apagada, como hoy", () => {
  it("entrar va al proveedor y una sesión propia guardada no se usa", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const ui = await cargar();
    expect(h.retomas).toBe(0);
    expect(ui.currentSession()).toBeNull();
    await ui.entrar();
    expect(h.ventanas).toEqual([]);
    document.querySelector<HTMLButtonElement>(".ent-velo.in-ventana .login-google")?.click();
    await calma();
    expect(h.config).not.toBeNull();
  });

  it("con piloto y sin la marca, tampoco", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    const ui = await cargar();
    void ui.entrar();
    await calma();
    expect(h.ventanas).toEqual([]);
  });
});
