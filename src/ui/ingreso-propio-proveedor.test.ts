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
  /** Lo que pidió la última retoma de la sesión propia. */
  retomaCon: undefined as undefined | { sinOfrecer?: boolean },
  salidas: 0,
  puente: null as null | import("../ingreso/entrada").PuenteDelSitio,
  /** El perfil de la cuenta del proveedor: null mientras no llegó. */
  perfil: { name: "Ana Flores", avatar: "", mail: "ana@example.org" } as null | { name: string; avatar: string; mail: string },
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
    profile: () => h.perfil,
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
  retomar: (p: NonNullable<typeof h.puente>, opciones?: { sinOfrecer?: boolean }) => {
    h.retomas++;
    h.retomaCon = opciones;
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
  h.retomaCon = undefined;
  h.salidas = 0;
  h.puente = null;
  h.perfil = { name: "Ana Flores", avatar: "", mail: "ana@example.org" };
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
    // Es solo para pagar: no queda anotado que se siguió por el proveedor, y la sesión propia no se pierde.
    expect(localStorage.getItem(MARCA)).toBeNull();
    expect(localStorage.getItem(CLAVE_PROPIA)).not.toBeNull();
    expect(h.salidas).toBe(0);
  });

  it("si la página se recarga con el pago abierto, entra la sesión propia y no la cuenta del proveedor (#647)", async () => {
    await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    // Recargar: los módulos de nuevo, con lo que quedó en el navegador.
    vi.resetModules();
    const otra = await cargar();
    await vi.waitFor(() => expect(otra.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
    expect(localStorage.getItem(CLAVE_PROPIA)).not.toBeNull();
  });

  it("la cuenta que llega cuando ya ninguna fila la espera no se pone en la página (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga((g) => g === G, { sigue: () => false, esElResultado: () => true })).toBeNull();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    expect(h.activa).toBeNull();
  });

  it("con otro sorteo en marcha, la cuenta que paga no se pone en la página (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    const tecla = await import("../ingreso/tecla");
    tecla.anotarSelloEnCurso(true);
    try {
      expect(await paga.retomarLaQuePaga((g) => g === G, { sigue: () => true, esElResultado: () => false })).toBeNull();
      expect(ui.currentSession()?.label).toBe("Tinkazo");
      expect(h.activa).toBeNull();
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
  });

  it("con un sello en curso, la vuelta espera a que la página quede quieta (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    const tecla = await import("../ingreso/tecla");
    // El sorteo del panel que pagó ya no está en la página.
    expect(await paga.retomarLaQuePaga((g) => g === G, { sigue: () => true, esElResultado: () => false })).toBe(G);
    tecla.anotarSelloEnCurso(true);
    paga.volverALaPropia();
    await calma();
    // Durante el sello la cuenta no cambia.
    expect(ui.currentSession()?.address).toBe(G);
    expect(h.activa).not.toBeNull();
    // Con la página quieta, vuelve.
    tecla.anotarSelloEnCurso(false);
    await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
    expect(h.activa).toBeNull();
  });

  it("si un sello empieza mientras baja la entrada, la vuelta no cambia la cuenta y espera a la página quieta (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    const tecla = await import("../ingreso/tecla");
    expect(await paga.retomarLaQuePaga((g) => g === G, { sigue: () => true, esElResultado: () => false })).toBe(G);
    const retomas = h.retomas;
    // La vuelta mira con la página quieta y baja la entrada. En ese hueco la persona sella otra lista.
    paga.volverALaPropia();
    tecla.anotarSelloEnCurso(true);
    try {
      await calma();
      expect(ui.currentSession()?.address).toBe(G);
      expect(h.activa).not.toBeNull();
      expect(h.retomas).toBe(retomas);
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
    // Con la página quieta, vuelve igual.
    await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
    expect(h.activa).toBeNull();
  });

  it("si un sello empieza mientras baja la entrada, la cuenta de quien pagó no sale de la página (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    const tecla = await import("../ingreso/tecla");
    expect(await paga.retomarLaQuePaga((g) => g === G, { sigue: () => true, esElResultado: () => false })).toBe(G);
    paga.volverALaPropia();
    // Ya bajando: en otra pestaña entró otra persona, y acá empezó un sello.
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify({ ...SESION, sujeto: "b".repeat(64), nombre: "Bea", correo: "bea@example.org" }));
    tecla.anotarSelloEnCurso(true);
    try {
      await calma();
      expect(ui.currentSession()?.address).toBe(G);
      expect(h.activa).not.toBeNull();
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull(), { timeout: 5_000 });
    expect(h.activa).toBeNull();
  });

  it("la vuelta no pone la sesión propia de otra persona: queda la entrada (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    const retomas = h.retomas;
    // En otra pestaña salió quien pagó y entró otra persona.
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify({ ...SESION, sujeto: "b".repeat(64), nombre: "Bea", correo: "bea@example.org" }));
    paga.volverALaPropia();
    await calma();
    expect(ui.currentSession()).toBeNull();
    expect(h.activa).toBeNull();
    expect(h.retomas).toBe(retomas);
    // La sesión de la otra persona queda guardada, sin tocar.
    expect(localStorage.getItem(CLAVE_PROPIA)).toContain("b".repeat(64));
  });

  it("si a la sesión propia de quien pagó ya no le queda tiempo, la página sigue con la cuenta que paga y no queda sin nadie (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    // Mientras pagaba, a su sesión propia le quedó menos del margen para usarla.
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify({ ...SESION, vence: Date.now() + 30_000 }));
    const retomas = h.retomas;
    paga.volverALaPropia();
    await calma();
    expect(ui.currentSession()?.address).toBe(G);
    expect(h.activa).not.toBeNull();
    expect(h.retomas).toBe(retomas);
    // Ya no vuelve sola: quedó como la cuenta de la página, igual que antes del cambio.
    paga.volverALaPropia();
    await calma();
    expect(ui.currentSession()?.address).toBe(G);
  });

  it("el perfil de la cuenta del proveedor que llega tarde no se le pone a la sesión propia (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      h.perfil = null;
      const paga = await import("./cuenta-que-paga");
      expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
      paga.volverALaPropia();
      await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"));
      h.perfil = { name: "Cuenta de Google", avatar: "", mail: "otra@example.org" };
      await vi.advanceTimersByTimeAsync(2_000);
      expect(ui.currentSession()?.name).toBe("Ana Flores");
      expect(ui.currentSession()?.mail).toBe("ana@example.org");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Salir con la cuenta retomada para pagar sale también de la sesión propia guardada (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(localStorage.getItem(CLAVE_PROPIA)).toBeNull();
  });

  it("si la cuenta guardada no es de quien está adentro (una compu compartida), nada cambia", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga(() => false)).toBeNull();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    expect(h.activa).toBeNull();
    expect(localStorage.getItem(MARCA)).toBeNull();
  });

  it("terminado el pago, vuelve sola a la sesión propia, sin ventana: la cuenta del proveedor queda guardada y al recargar entra la propia (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    // El panel de pagos sabe que es la retomada para pagar, y no una que eligió la persona.
    expect(paga.esLaRetomadaParaPagar(G)).toBe(true);
    const sesiones: (string | null)[] = [];
    const oir = (e: Event): void => void sesiones.push((e as CustomEvent<string | null>).detail);
    document.addEventListener("tinkazo:sesion", oir);
    paga.volverALaPropia();
    await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
    document.removeEventListener("tinkazo:sesion", oir);
    // De una cuenta a la otra sin quedar vacía: la pantalla no cambia.
    expect(sesiones).not.toContain(null);
    expect(h.activa).toBeNull();
    expect(localStorage.getItem(MARCA)).toBeNull();
    expect(localStorage.getItem(CLAVE_PROPIA)).not.toBeNull();
    expect(h.salidas).toBe(0);
    expect(h.guardada).toBe(true);
    expect(h.ventanas).toEqual([]);
    // Lo que se ofrece al abrir la herramienta no se repite entre un premio y otro.
    expect(h.retomaCon).toEqual({ sinOfrecer: true });
    // Y el próximo pago la vuelve a retomar.
    expect(paga.hayLaQuePaga()).toBe(true);
    expect(paga.esLaRetomadaParaPagar(G)).toBe(false);
  });

  it("mientras la cuenta retomada para pagar está en la página, Mis sorteos y Borrar siguen viendo lo de la sesión propia (#663)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const propia = ui.currentSession()?.address ?? "";
    const hist = await import("./history");
    const fila = { count: 2, numWinners: 1, round: 100, prize: "", names: ["Ana", "Beto"], winners: ["Ana"], sealedAt: 1_000 };
    hist.remember({ ...fila, organizer: propia, listHash: "aa", id: "7" });
    hist.remember({ ...fila, organizer: `tk:${"b".repeat(64)}`, listHash: "bb", id: "8" });
    const paga = await import("./cuenta-que-paga");
    // Sin retomarla, la cuenta del proveedor no ve nada de la sesión propia.
    expect(hist.historyOf(G)).toEqual([]);
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    expect(hist.historyOf(G).map((e) => e.id)).toEqual(["7"]);
    // En otra pestaña entró otra persona: con la cuenta que paga no se ve lo suyo.
    const guardada = localStorage.getItem(CLAVE_PROPIA) ?? "";
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify({ ...JSON.parse(guardada), sujeto: "b".repeat(64) }));
    expect(hist.historyOf(G)).toEqual([]);
    localStorage.setItem(CLAVE_PROPIA, guardada);
    hist.forget(G);
    expect(hist.historyOf(propia)).toEqual([]);
    expect(hist.historyOf(`tk:${"b".repeat(64)}`).map((e) => e.id)).toEqual(["8"]);
  });

  it("una cuenta del proveedor que eligió la persona no vuelve sola a la sesión propia (#647)", async () => {
    despuesDelProveedor();
    const ui = await cargar();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    expect((await import("./cuenta-que-paga")).esLaRetomadaParaPagar(G)).toBe(false);
    (await import("./cuenta-que-paga")).volverALaPropia();
    await calma();
    expect(ui.currentSession()?.address).toBe(G);
    expect(localStorage.getItem(MARCA)).toBe("1");
  });

  it("con la cuenta retomada para pagar en la página, abrir la cuenta del proveedor no le quita la vuelta a la sesión propia (#647)", async () => {
    const ui = await conLaPropiaYLaGuardada();
    const paga = await import("./cuenta-que-paga");
    expect(await paga.retomarLaQuePaga((g) => g === G)).toBe(G);
    // Elegir mi cuenta de Google, con esa cuenta ya en la página: no hay nada que abrir, y no se abre ninguna ventana.
    h.puente?.entrarConElProveedor();
    await calma();
    expect(ui.currentSession()?.address).toBe(G);
    expect(h.ventanas).toEqual([]);
    expect(localStorage.getItem(MARCA)).toBeNull();
    // Terminado el pago, la página vuelve igual a la sesión propia: el sorteo siguiente no se sella con la cuenta que paga.
    paga.volverALaPropia();
    await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
    expect(h.activa).toBeNull();
  });

  describe("de visita, para ver o cargar los dólares (#725)", () => {
    const VISITA = { yaAbierta: G, sigue: () => true, esElResultado: () => true };

    it("la cuenta que ya se abrió aparte se pone sin preguntar nada, también si es de correo, y vuelve sola", async () => {
      vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
      localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
      localStorage.setItem("tinkazo.pollar.intent.mainnet", "email");
      const ui = await cargar();
      const paga = await import("./cuenta-que-paga");
      expect(await paga.retomarLaQuePaga((g) => g === G, VISITA)).toBe(G);
      expect(ui.currentSession()?.address).toBe(G);
      expect(paga.deVisitaEnLosDolares()).toBe(true);
      // Es ir y volver: al recargar en el medio entra la propia.
      expect(localStorage.getItem(MARCA)).toBeNull();
      paga.volverALaPropia();
      await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
      expect(paga.deVisitaEnLosDolares()).toBe(false);
      expect(h.retomaCon).toEqual({ sinOfrecer: true });
    });

    it("con un sorteo terminado y su resultado cerrado también vuelve en el acto", async () => {
      vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
      localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
      const ui = await cargar();
      const paga = await import("./cuenta-que-paga");
      const { mirarLaListaCon } = await import("../ingreso/tecla");
      mirarLaListaCon(() => true);
      try {
        expect(await paga.retomarLaQuePaga((g) => g === G, VISITA)).toBe(G);
        paga.volverALaPropia();
        await vi.waitFor(() => expect(ui.currentSession()?.label).toBe("Tinkazo"), { timeout: 5_000 });
      } finally {
        mirarLaListaCon(() => false);
      }
    });

    it("con el panel de ganadores en pantalla se abren igual: el panel no se pinta de nuevo ni devuelve la página antes", async () => {
      for (const [k, v] of Object.entries({ VITE_COMPRA_CON_DOLARES: "1", VITE_RAMPA: "premios", VITE_PAGOS: "1" })) vi.stubEnv(k, v);
      const montados: { pagar?: unknown }[] = [];
      const saldos: unknown[] = [];
      vi.doMock("./panel-ganadores", () => ({ hayCuentas: () => true, montarGanadores: (caja: HTMLElement, o: { pagar?: unknown }) => { montados.push(o); caja.replaceChildren(document.createElement("ul")); } }));
      vi.doMock("./pagar-premio", () => ({ pagarPremioEn: () => () => undefined }));
      vi.doMock("./saldo", () => ({
        // Lo mira y lo cierra.
        abrirSaldo: (o: unknown, _deps: unknown, op: { alCerrar: (sigueEnOtra: boolean) => void }) => {
          saldos.push(o);
          setTimeout(() => op.alCerrar(false));
        },
      }));
      vi.doMock("./mandar-usdc", () => ({}));
      try {
        const ui = await conLaPropiaYLaGuardada();
        localStorage.setItem("pollar:abc:session", "{}");
        const persona = ui.currentSession()?.address ?? "";
        (await import("../ingreso/las-de-antes")).ponerLoDeAntes(persona, { cuentas: [G], marcas: [] });
        const { app } = await import("../state");
        app.frozen = { names: [G], listHash: "ab".repeat(32), ts: 1_793_000_000, at: "", prize: "50", round: 100, raffleId: 777n } as NonNullable<typeof app.frozen>;
        app.drawn = { beacon: { round: 100, randomness: "cd".repeat(32), signature: "ef".repeat(48) }, winners: [0] };
        document.body.insertAdjacentHTML("beforeend", '<section class="pagos" id="pagos-box"></section>');
        (await import("./pagos-resultado")).mostrarPagosDelResultado();
        expect(montados).toHaveLength(1);
        const alVolver = vi.fn();
        await (await import("../ingreso/plata")).irAMisDolares({ alVolver }, () => new Promise((r) => setTimeout(r)));
        expect(saldos).toEqual([{ address: G }]);
        expect(ui.currentSession()?.address).toBe(persona);
        expect(alVolver).toHaveBeenCalledTimes(1);
        expect(montados).toHaveLength(1);
      } finally {
        for (const m of ["./panel-ganadores", "./pagar-premio", "./saldo", "./mandar-usdc"]) vi.doUnmock(m);
      }
    });

    it("si ya nadie la espera no se pone, y con la compra apagada tampoco", async () => {
      localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
      const apagada = await cargar();
      expect(await (await import("./cuenta-que-paga")).retomarLaQuePaga((g) => g === G, VISITA)).toBeNull();
      expect(apagada.currentSession()?.label).toBe("Tinkazo");
      vi.resetModules();
      vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
      const ui = await cargar();
      const paga = await import("./cuenta-que-paga");
      expect(await paga.retomarLaQuePaga((g) => g === G, { ...VISITA, sigue: () => false })).toBeNull();
      expect(ui.currentSession()?.label).toBe("Tinkazo");
    });

    it("la que usa otra pestaña no se cierra ni queda anotada para cerrarse. Con nada guardado no hay nada que esperar", async () => {
      vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
      localStorage.setItem(CLAVE_PROPIA, JSON.stringify(SESION));
      await cargar();
      const paga = await import("./cuenta-que-paga");
      const { MARCA_OCUPADA } = await import("../stellar/pollar-ocupada");
      localStorage.setItem(`${MARCA_OCUPADA}otra`, String(Date.now()));
      expect(paga.soltarLaGuardadaSiEstaLibre()).toBe(true);
      const fila = JSON.stringify({ sessionId: "s1", accessToken: "x" });
      localStorage.setItem("pollar:abc:session", fila);
      expect(paga.soltarLaGuardadaSiEstaLibre()).toBe(false);
      expect(localStorage.getItem("pollar:abc:session")).toBe(fila);
      expect(localStorage.getItem("tinkazo.pollar.salir-pendiente")).toBeNull();
      localStorage.removeItem(`${MARCA_OCUPADA}otra`);
      expect(paga.soltarLaGuardadaSiEstaLibre()).toBe(true);
      expect(localStorage.getItem("pollar:abc:session")).toBeNull();
    });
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
