// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Seguir por la cuenta del proveedor desde el ingreso propio (#557), en `wallet-ui.ts` de verdad: Dejá tu cuenta lista, Sellar de
 * otra forma o un aparato sin llave. Cuando el proveedor entra, la sesión propia de 30 días queda guardada (no se pierde), y al
 * recargar se retoma la cuenta del proveedor, como hoy. Si esa ya no está, vuelve la propia. Salir desde la cuenta del proveedor sale
 * de las dos. Lo simulado es el proveedor (`wallet-pollar.ts`), que entra y se retoma con una cuenta, y el ingreso propio mismo.
 */

const MAIN = "Public Global Stellar Network ; September 2015";
const G = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const CLAVE_PROPIA = "tinkazo.ingreso.sesion.mainnet";
const MARCA = "tinkazo.ingreso.por-el-proveedor.mainnet";

const h = vi.hoisted(() => ({
  /** La cuenta del proveedor sigue guardada en este navegador (la retoma la encuentra). */
  guardada: false,
  /** El ingreso con el proveedor: entra o lo cierra la persona. */
  entra: true,
  activa: null as unknown,
  ventanas: [] as string[],
  retomas: 0,
  salidas: 0,
  puente: null as null | import("../ingreso/entrada").PuenteDelSitio,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    anchoringAvailable: true,
    get network() {
      return { ...o.network, name: "mainnet", contractId: "CREAL", networkPassphrase: MAIN };
    },
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({
  ...(await orig<typeof import("../stellar/wallet-lite")>()),
  freighterInstalled: async () => false,
  freighterAllowed: async () => false,
  guestStored: () => false,
  guestAvailable: () => false,
  setActiveWallet: (w: unknown) => void (h.activa = w),
  activeWallet: () => h.activa,
  xlmBalance: async () => 10,
}));
vi.mock("../stellar/wallet-pollar", async (orig) => {
  const o = await orig<typeof import("../stellar/wallet-pollar")>();
  const cuenta = {
    kind: "external",
    label: "Google",
    submitsItself: true,
    networkPassphrase: async () => MAIN,
    profile: () => ({ name: "Ana Flores", avatar: "", mail: "ana@example.org" }),
    hayMarca: () => h.guardada,
    connect: async () => {
      localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
      if (!h.entra) throw new Error(o.ENTRADA_CERRADA);
      h.guardada = true;
      return G;
    },
    restore: async () => (h.guardada ? G : null),
    disconnect: async () => {
      h.guardada = false;
      localStorage.removeItem("tinkazo.pollar.intent.mainnet");
    },
  };
  return { ...o, pollarWallet: cuenta, pollarConfigured: () => true, submitsItself: () => true, precargarSdk: () => undefined };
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
vi.mock("../ingreso/entrada", () => ({
  abrirLaVentana: (p: NonNullable<typeof h.puente>, modo = "entrar") => {
    h.ventanas.push(modo);
    h.puente = p;
  },
  retomar: (p: NonNullable<typeof h.puente>) => {
    h.retomas++;
    h.puente = p;
    const texto = localStorage.getItem(CLAVE_PROPIA);
    if (!texto) return false;
    p.ponerSesion(JSON.parse(texto));
    return true;
  },
  cerrarLaVentanaDeEntrar: () => undefined,
  salir: () => {
    h.salidas++;
    localStorage.removeItem(CLAVE_PROPIA);
  },
}));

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
  h.guardada = false;
  h.entra = true;
  h.activa = null;
  h.ventanas = [];
  h.retomas = 0;
  h.salidas = 0;
  h.puente = null;
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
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

/** El navegador después de seguir por el proveedor: la sesión propia, la marca y la cuenta del proveedor guardadas. */
function despuesDelProveedor(): void {
  localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
  localStorage.setItem(MARCA, "1");
  localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
  localStorage.setItem("tinkazo.session.kind.mainnet", "google");
  h.guardada = true;
}

describe("seguir por la cuenta del proveedor desde el ingreso propio", () => {
  it("cuando el proveedor entra, la sesión propia de 30 días queda guardada y la elección queda anotada", async () => {
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
    const ui = await cargar();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    expect(h.salidas).toBe(0);
    expect(localStorage.getItem(CLAVE_PROPIA)).not.toBeNull();
    expect(localStorage.getItem(MARCA)).toBe("1");
    // Y cuál es esa cuenta: Mis sorteos con ella muestra también lo sellado con la sesión propia.
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.cuenta.mainnet")).toBe(G);
  });

  it("al recargar, se retoma la cuenta del proveedor, como hoy, y no la propia", async () => {
    despuesDelProveedor();
    const ui = await cargar();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    expect(h.retomas).toBe(0);
    expect(localStorage.getItem(CLAVE_PROPIA)).not.toBeNull();
  });

  it("si la cuenta del proveedor ya no está, vuelve la sesión propia y la marca se olvida", async () => {
    despuesDelProveedor();
    h.guardada = false;
    const ui = await cargar();
    await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
    expect(localStorage.getItem(MARCA)).toBeNull();
  });

  it("Salir desde la cuenta del proveedor sale también de la sesión propia guardada", async () => {
    despuesDelProveedor();
    const ui = await cargar();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    localStorage.setItem("tinkazo.ingreso.por-el-proveedor.cuenta.mainnet", G);
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(localStorage.getItem(CLAVE_PROPIA)).toBeNull();
    expect(localStorage.getItem(MARCA)).toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.cuenta.mainnet")).toBeNull();
  });

  it("si la persona cierra la ventana del proveedor, vuelve la sesión propia y no queda nada anotado", async () => {
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
    h.entra = false;
    const ui = await cargar();
    h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(h.retomas).toBe(2), { timeout: 5_000 });
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    expect(localStorage.getItem(MARCA)).toBeNull();
  });

  it("una cuenta que se abre con la sesión propia guardada (las otras formas, o una campaña que pide Google) queda como la elegida", async () => {
    const ui = await cargar();
    expect(ui.currentSession()).toBeNull();
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    expect(localStorage.getItem(MARCA)).toBe("1");
    expect(localStorage.getItem(CLAVE_PROPIA)).not.toBeNull();
  });

  it("ir a la cuenta del proveedor no borra el cupón que llegó en el enlace: se canjea por ese camino", async () => {
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
    sessionStorage.setItem("tinkazo.cupon", "K7M29QXA4HTR");
    const ui = await cargar();
    const { entornoDelCupon } = await import("./cupon-enlace-entorno");
    const { iniciarCuponDelEnlace } = await import("./cupon-enlace");
    const control = iniciarCuponDelEnlace({ ...entornoDelCupon(), activo: true });
    try {
      expect(ui.currentSession()?.label).toBe("Tinkazo");
      h.puente?.entrarConElProveedor();
      await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
      expect(sessionStorage.getItem("tinkazo.cupon")).toBe("K7M29QXA4HTR");
    } finally {
      control.detener();
    }
  });

  it("si la persona cierra la ventana del proveedor, el cupón también queda", async () => {
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
    sessionStorage.setItem("tinkazo.cupon", "K7M29QXA4HTR");
    h.entra = false;
    const ui = await cargar();
    const { entornoDelCupon } = await import("./cupon-enlace-entorno");
    const { iniciarCuponDelEnlace } = await import("./cupon-enlace");
    const control = iniciarCuponDelEnlace({ ...entornoDelCupon(), activo: true });
    try {
      h.puente?.entrarConElProveedor();
      await vi.waitFor(() => expect(h.retomas).toBe(2), { timeout: 5_000 });
      expect(ui.currentSession()?.label).toBe("Tinkazo");
      expect(sessionStorage.getItem("tinkazo.cupon")).toBe("K7M29QXA4HTR");
    } finally {
      control.detener();
    }
  });

  it("sin la marca, la cuenta de Google del proveedor que quedó en el navegador sigue sin usarse para entrar", async () => {
    localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
    localStorage.setItem("tinkazo.session.kind.mainnet", "google");
    h.guardada = true;
    const ui = await cargar();
    expect(ui.currentSession()).toBeNull();
  });
});

describe("pagar un premio con la cuenta del proveedor guardada en el navegador", () => {
  /** La sesión propia adentro, con la cuenta de Google del proveedor guardada sin usarse. */
  async function conLaPropiaYLaGuardada(): Promise<Ui> {
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
    localStorage.setItem("tinkazo.pollar.intent.mainnet", "google");
    h.guardada = true;
    const ui = await cargar();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    return ui;
  }

  it("si es una de sus cuentas de antes, se retoma sin ventana y queda como la de la página: la propia sigue guardada", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(paga.hayLaQuePaga()).toBe(true);
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    expect(ui.currentSession()?.address).toBe(G);
    expect(h.activa).not.toBeNull();
    // Ninguna ventana: ni la de entrar de Tinkazo ni la del proveedor.
    expect(h.ventanas).toEqual([]);
    expect(document.querySelector(".modal-card.login")).toBeNull();
    // Al recargar se retoma esa cuenta, y la sesión propia no se pierde.
    expect(localStorage.getItem(MARCA)).toBe("1");
    expect(localStorage.getItem(CLAVE_PROPIA)).not.toBeNull();
    expect(h.salidas).toBe(0);
  });

  it("si la cuenta guardada no es de quien está adentro (una compu compartida), nada cambia", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga(() => false)).toBeNull();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    expect(h.activa).toBeNull();
    expect(localStorage.getItem(MARCA)).toBeNull();
  });

  it("sin la cuenta del proveedor guardada no hay nada que retomar", async () => {
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
    const ui = await cargar();
    const paga = await import("./cuenta-que-paga");
    expect(paga.hayLaQuePaga()).toBe(false);
    expect(await paga.retomarLaQuePaga(() => true)).toBeNull();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
  });
});
