import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Entrar con Google y retomar la sesión, con el cliente del SDK reemplazado (26 de octubre de 2026).
 *
 * Reporte del 26 de octubre: "Entrar con Google a veces lleva al sorteo sin pasar por Pollar". El diagnóstico encontró tres causas, y
 * estas pruebas cuidan las tres: (1) la marca de una sesión que ya no existe quedaba para siempre y cada carga repetía
 * ocho segundos de "Retomando…", (2) el correo se mostraba como si fuera el nombre, y (3) si el navegador bloqueaba la
 * ventana de Google, la pantalla quedaba "Conectando…" sin decir nada.
 */

interface Config {
  openAuthUrl?: (ctx: { provider: "google"; getUrl: () => Promise<string | null>; redirectUri: string; signal: AbortSignal }) => void | Promise<void>;
}

const h = vi.hoisted(() => ({
  config: null as null | Record<string, unknown>,
  cliente: null as null | Record<string, unknown>,
  /** Cómo contesta `ready()`: ya, o nunca. */
  ready: "ya" as "ya" | "nunca",
  /** Lo que lee `getWallet()` al arrancar. */
  billetera: null as null | { address: string },
  /** Lo que hace `login()` en la prueba. */
  alLogin: null as null | ((c: Record<string, unknown>) => void),
  perfil: null as null | { first_name?: string; last_name?: string; mail: string; avatar: string },
  /** Un SDK sin el cliente de la API a la vista: otra versión. */
  sinApi: false,
  /** Lo que contó el contador anónimo de la ventana de Google. */
  contados: [] as string[],
  /** El contador falla (sin red, sin almacenamiento): la entrada no se entera. */
  contarLanza: false,
  /** Cuántas veces se le pidió al SDK que empiece una entrada. */
  logins: 0,
  /** La cuenta que llega al verificar el código del correo. */
  delCorreo: "",
}));

vi.mock("../contar", async (orig) => ({
  ...(await orig<typeof import("../contar")>()),
  contarVentanaDeGoogle: (what: string) => {
    if (h.contarLanza) throw new Error("sin red");
    h.contados.push(what);
  },
}));

vi.mock("@pollar/core", () => ({
  PollarClient: class {
    apiKeyHash = "huella";
    wallet: { address: string } | null = h.billetera;
    oyentes = new Set<(s: { step: string }) => void>();
    cancelLogin = vi.fn();
    /** El paso del SDK: `authenticating` desde que la ventana va a Google hasta que hay cuenta, como el de verdad. */
    paso = "idle";
    /** Los que miran los pedidos del SDK, como los de su cliente de la API (`use` y `eject`). */
    _api = {
      miradores: [] as Array<{ onRequest: (x: { request: { method: string }; schemaPath: string }) => unknown }>,
      use(m: { onRequest: (x: { request: { method: string }; schemaPath: string }) => unknown }): void {
        this.miradores.push(m);
      },
      eject(m: unknown): void {
        this.miradores = this.miradores.filter((x) => x !== m);
      },
    };
    constructor(config: Record<string, unknown>) {
      h.config = config;
      h.cliente = this as unknown as Record<string, unknown>;
      if (h.sinApi) delete (this as { _api?: unknown })._api;
    }
    ready(): Promise<void> {
      return h.ready === "ya" ? Promise.resolve() : new Promise<void>(() => undefined);
    }
    getWallet(): { address: string } | null {
      return this.wallet;
    }
    getAuthState(): { step: string } {
      return { step: this.paso };
    }
    onAuthStateChange(fn: (s: { step: string }) => void): () => void {
      this.oyentes.add(fn);
      return () => this.oyentes.delete(fn);
    }
    getUserProfile(): unknown {
      return h.perfil;
    }
    login(): void {
      h.logins++;
      h.alLogin?.(this as unknown as Record<string, unknown>);
    }
    /** La entrada con correo, como el SDK: cada paso avisa a quien escucha. */
    #avisar(step: string): void {
      this.paso = step;
      for (const f of this.oyentes) f({ step });
    }
    beginEmailLogin(): void {
      this.#avisar("entering_email");
    }
    sendEmailCode(): void {
      this.#avisar("entering_code");
    }
    verifyEmailCode(): void {
      this.wallet = { address: h.delCorreo };
      this.#avisar("authenticated");
    }
    logout = vi.fn(async (): Promise<void> => undefined);
  },
  // Una sesión del SDK parece buena si trae su identificador: lo único que esta prueba necesita.
  isValidSession: (s: unknown) => typeof s === "object" && s !== null && "clientSessionId" in s,
}));

const DIR = "GDVZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";

/** El `localStorage` de la pestaña. */
function almacen(datos: Record<string, string> = {}): Map<string, string> {
  const m = new Map(Object.entries(datos));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
  return m;
}

async function modulo() {
  vi.resetModules();
  return import("./wallet-pollar");
}

beforeEach(() => {
  h.config = null;
  h.cliente = null;
  h.ready = "ya";
  h.billetera = null;
  h.alLogin = null;
  h.perfil = null;
  h.sinApi = false;
  h.contados = [];
  h.contarLanza = false;
  h.logins = 0;
  h.delCorreo = "";
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY", "pub_testnet_prueba");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("la marca de Pollar, ¿sigue valiendo?", () => {
  it("con una cuenta, siempre", async () => {
    const { marcaViva } = await modulo();
    expect(marcaViva({ listo: true, hayCuenta: true, guardada: null, esValida: () => false })).toBe(true);
  });

  it("sin saber (el SDK no terminó de leer), no se toca", async () => {
    const { marcaViva } = await modulo();
    expect(marcaViva({ listo: false, hayCuenta: false, guardada: null, esValida: () => false })).toBe(true);
  });

  it("con el SDK listo y sin ninguna sesión guardada, la marca es de una sesión que ya no existe", async () => {
    const { marcaViva } = await modulo();
    expect(marcaViva({ listo: true, hayCuenta: false, guardada: null, esValida: () => true })).toBe(false);
  });

  it("con una sesión guardada que parece buena (se está renovando, o no hay red), la marca vale", async () => {
    const { marcaViva } = await modulo();
    expect(marcaViva({ listo: true, hayCuenta: false, guardada: JSON.stringify({ clientSessionId: "x" }), esValida: () => true })).toBe(true);
  });

  it("con una sesión rota o ilegible, no", async () => {
    const { marcaViva } = await modulo();
    expect(marcaViva({ listo: true, hayCuenta: false, guardada: JSON.stringify({}), esValida: () => false })).toBe(false);
    expect(marcaViva({ listo: true, hayCuenta: false, guardada: "{no es json", esValida: () => true })).toBe(false);
  });
});

describe("retomar la sesión al cargar", () => {
  it("sin marca no hay nada que retomar, y ni siquiera se arma el cliente", async () => {
    almacen();
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBeNull();
    expect(h.cliente).toBeNull();
  });

  it("con la marca y la cuenta viva, devuelve la dirección y deja la marca", async () => {
    const datos = almacen({ "tinkazo.pollar.intent": "google" });
    h.billetera = { address: DIR };
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBe(DIR);
    expect(datos.get("tinkazo.pollar.intent")).toBe("google");
    expect(pollarWallet.label).toBe("Google");
  });

  it("la marca del otro modo no se lee ni se borra desde este modo", async () => {
    const datos = almacen({ "tinkazo.pollar.intent.mainnet": "google" });
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBeNull();
    expect(pollarWallet.hayMarca()).toBe(false);
    expect(datos.get("tinkazo.pollar.intent.mainnet")).toBe("google");
  });

  it("con la marca nueva de esta red y la cuenta viva, devuelve la dirección", async () => {
    almacen({ "tinkazo.pollar.intent.testnet": "email" });
    h.billetera = { address: DIR };
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBe(DIR);
    expect(pollarWallet.label).toBe("Email");
  });

  it("una marca de correo se retoma como correo", async () => {
    almacen({ "tinkazo.pollar.intent": "email" });
    h.billetera = { address: DIR };
    const { pollarWallet } = await modulo();
    await pollarWallet.restore();
    expect(pollarWallet.label).toBe("Email");
  });

  it("la marca vieja, de una sesión que ya no existe, se borra y no se esperan ocho segundos", async () => {
    const datos = almacen({ "tinkazo.pollar.intent": "google" });
    const { pollarWallet } = await modulo();
    const t0 = Date.now();
    expect(await pollarWallet.restore()).toBeNull();
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(datos.has("tinkazo.pollar.intent")).toBe(false);
  });

  it("¿queda la marca? Lo mira la herramienta para olvidar también la de \"sesión de Google guardada\"", async () => {
    const datos = almacen({ "tinkazo.pollar.intent": "google" });
    const { pollarWallet } = await modulo();
    expect(pollarWallet.hayMarca()).toBe(true);
    await pollarWallet.restore();
    expect(pollarWallet.hayMarca()).toBe(false);
    expect(datos.has("tinkazo.pollar.intent")).toBe(false);
  });

  it("la marca de antes del correo (un '1') también se borra si no hay sesión", async () => {
    const datos = almacen({ "tinkazo.pollar.intent": "1" });
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBeNull();
    expect(datos.has("tinkazo.pollar.intent")).toBe(false);
  });

  it("una sesión guardada rota también la deja morir", async () => {
    const datos = almacen({ "tinkazo.pollar.intent": "google", "pollar:huella:session": JSON.stringify({ basura: 1 }) });
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBeNull();
    expect(datos.has("tinkazo.pollar.intent")).toBe(false);
  });

  it("una sesión guardada buena que el SDK todavía no muestra (renovándose, sin red) conserva la marca", async () => {
    const datos = almacen({ "tinkazo.pollar.intent": "google", "pollar:huella:session": JSON.stringify({ clientSessionId: "abc" }) });
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBeNull();
    expect(datos.get("tinkazo.pollar.intent")).toBe("google");
  });

  it("si el SDK no termina de leer en la primera mirada, la retoma sigue paciente y la marca queda: solo al fin de la ventana entrega sin cuenta", async () => {
    vi.useFakeTimers();
    const datos = almacen({ "tinkazo.pollar.intent": "google" });
    h.ready = "nunca";
    const { pollarWallet, LISTO_MS, VENTANA_RETOMA_MS } = await modulo();
    const r = pollarWallet.restore();
    // A la primera mirada sin respuesta aún no hay cuenta entregada: la ventana sigue.
    await vi.advanceTimersByTimeAsync(LISTO_MS + 100);
    let resuelto = false;
    void r.then(() => { resuelto = true; });
    await vi.advanceTimersByTimeAsync(10);
    expect(resuelto).toBe(false);
    // Al fin de la ventana paciente entrega sin cuenta, sin borrar la marca.
    await vi.advanceTimersByTimeAsync(VENTANA_RETOMA_MS);
    expect(await r).toBeNull();
    expect(datos.get("tinkazo.pollar.intent")).toBe("google");
  });
});

describe("el perfil: el correo no es un nombre", () => {
  it("con nombre y apellido, el nombre; el correo va aparte", async () => {
    almacen({ "tinkazo.pollar.intent": "google" });
    h.billetera = { address: DIR };
    h.perfil = { first_name: "Lucía", last_name: "Flores", mail: "lucia@gmail.com", avatar: "https://x/a.png" };
    const { pollarWallet } = await modulo();
    await pollarWallet.restore();
    expect(pollarWallet.profile()).toEqual({ name: "Lucía Flores", mail: "lucia@gmail.com", avatar: "https://x/a.png" });
  });

  it("sin nombre (una cuenta de correo), el nombre queda vacío y no es el correo", async () => {
    almacen({ "tinkazo.pollar.intent": "email" });
    h.billetera = { address: DIR };
    h.perfil = { mail: "lucia@gmail.com", avatar: "" };
    const { pollarWallet } = await modulo();
    await pollarWallet.restore();
    expect(pollarWallet.profile()).toEqual({ name: "", mail: "lucia@gmail.com", avatar: "" });
  });

  it("antes de que llegue el perfil (tras recargar llega tarde), no hay perfil", async () => {
    almacen({ "tinkazo.pollar.intent": "google" });
    h.billetera = { address: DIR };
    const { pollarWallet } = await modulo();
    await pollarWallet.restore();
    expect(pollarWallet.profile()).toBeNull();
  });
});

describe("entrar con Google", () => {
  /** El SDK, al hacer `login()`, llama al abridor de ventanas que se le dio, igual que el de verdad. */
  const alLoginAbre = (c: Record<string, unknown>): void => {
    void Promise.resolve(
      (h.config as Config).openAuthUrl?.({ provider: "google", getUrl: async () => "https://pollar.example/auth", redirectUri: "https://tinkazo.app", signal: new AbortController().signal }),
    ).then(() => {
      // Como el SDK (`loginOAuth`): con la ventana ya en Google pasa a autenticar, mientras la persona sigue en Google.
      (c as unknown as { paso: string }).paso = "authenticating";
    });
  };

  /** El SDK manda el pedido de ingreso: el servidor ya dijo que la persona terminó en Google. */
  const saleElPedido = (c: Record<string, unknown>): void => {
    for (const m of (c as unknown as { _api: { miradores: Array<{ onRequest: (x: unknown) => unknown }> } })._api.miradores) {
      m.onRequest({ request: { method: "POST" }, schemaPath: "/auth/login" });
    }
  };

  /** Llega la cuenta, y el SDK lo avisa. */
  const llegaLaCuenta = (c: Record<string, unknown>): void => {
    (c as unknown as { wallet: { address: string }; paso: string }).wallet = { address: DIR };
    (c as unknown as { paso: string }).paso = "authenticated";
    for (const f of (c as unknown as { oyentes: Set<(s: { step: string }) => void> }).oyentes) f({ step: "authenticated" });
  };

  const cancelLogin = (): ReturnType<typeof vi.fn> => (h.cliente as unknown as { cancelLogin: ReturnType<typeof vi.fn> }).cancelLogin;

  /** Los relojes que la entrada arma en `window` (el vigía, el respiro de 6 segundos, el plazo largo, el aviso) y siguen vivos. */
  let vivos = new Set<unknown>();
  const relojes = () => ({
    setInterval: (f: () => void, ms: number) => {
      const id = setInterval(f, ms);
      vivos.add(id);
      return id;
    },
    clearInterval: (id: ReturnType<typeof setInterval>) => {
      vivos.delete(id);
      clearInterval(id);
    },
    setTimeout: (f: () => void, ms: number) => {
      const id: ReturnType<typeof setTimeout> = setTimeout(() => {
        vivos.delete(id);
        f();
      }, ms);
      vivos.add(id);
      return id;
    },
    clearTimeout: (id: ReturnType<typeof setTimeout>) => {
      vivos.delete(id);
      clearTimeout(id);
    },
  });

  /** Una ventana de mentira que el navegador sí deja abrir. */
  function ventanaQueAbre() {
    const ventana = { closed: false, opener: {} as unknown, location: { href: "about:blank" }, close: vi.fn() };
    const open = vi.fn(() => ventana);
    vivos = new Set();
    vi.stubGlobal("window", { open, ...relojes() });
    return { ventana, open };
  }

  /**
   * Al terminar, por donde sea, la entrada no deja nada andando: ni quien mira los pedidos del SDK, ni sus relojes, ni
   * quien escucha al SDK. Lo único que sigue es la espera de dos minutos de `waitForWallet`, que se va sola al vencer.
   */
  async function quedaLimpio(): Promise<void> {
    const c = h.cliente as unknown as { _api?: { miradores: unknown[] }; oyentes: Set<unknown> };
    expect(c._api?.miradores ?? []).toHaveLength(0);
    expect(vivos.size).toBe(0);
    await vi.advanceTimersByTimeAsync(121_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(c.oyentes.size).toBe(0);
  }

  it("abre una ventana en blanco en el mismo toque y después la lleva a la dirección de Pollar", async () => {
    almacen();
    const { ventana, open } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => {
        (c as unknown as { wallet: { address: string } }).wallet = { address: DIR };
        for (const f of (c as unknown as { oyentes: Set<(s: { step: string }) => void> }).oyentes) f({ step: "authenticated" });
      }, 20);
    };
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.connect()).toBe(DIR);
    expect(open).toHaveBeenCalledWith("about:blank", "_blank");
    expect(ventana.location.href).toBe("https://pollar.example/auth");
    expect(ventana.opener).toBeNull();
  });

  it("si el navegador bloquea la ventana, la entrada se corta al instante y dice por qué", async () => {
    almacen();
    vi.stubGlobal("window", { open: vi.fn(() => null), setInterval, clearInterval, setTimeout, clearTimeout });
    h.alLogin = alLoginAbre;
    const { pollarWallet, ENTRADA_BLOQUEADA } = await modulo();
    const t0 = Date.now();
    await expect(pollarWallet.connect()).rejects.toThrow(ENTRADA_BLOQUEADA);
    expect(Date.now() - t0).toBeLessThan(2_000);
    // Y el SDK deja de esperar una ventana que no está.
    expect((h.cliente as unknown as { cancelLogin: ReturnType<typeof vi.fn> }).cancelLogin).toHaveBeenCalledTimes(1);
  });

  it("si Pollar no puede armar la entrada (no hay dirección, o falla pedirla), la ventana en blanco se cierra y se corta ya, con su motivo", async () => {
    for (const getUrl of [async () => null, async () => Promise.reject(new Error("sin red"))] as Array<() => Promise<string | null>>) {
      almacen();
      const { ventana } = ventanaQueAbre();
      h.alLogin = () => void (h.config as Config).openAuthUrl?.({ provider: "google", getUrl, redirectUri: "https://tinkazo.app", signal: new AbortController().signal });
      const { pollarWallet, ENTRADA_SIN_SESION } = await modulo();
      const t0 = Date.now();
      // No se espera a que alguien "cierre" una ventana que se cerró sola: eso diría que la cerró la persona.
      await expect(pollarWallet.connect()).rejects.toThrow(ENTRADA_SIN_SESION);
      expect(Date.now() - t0).toBeLessThan(2_000);
      expect(ventana.close).toHaveBeenCalledTimes(1);
      expect((h.cliente as unknown as { cancelLogin: ReturnType<typeof vi.fn> }).cancelLogin).toHaveBeenCalledTimes(1);
    }
  });

  it("si la persona cierra la ventana sin terminar en Google (no salió el pedido de ingreso), a los 6 segundos se corta como siempre", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = alLoginAbre;
    const { pollarWallet, ENTRADA_CERRADA, GRACIA_CIERRE_MS } = await modulo();
    const r = pollarWallet.connect().then(
      () => "entró",
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(300);
    ventana.closed = true;
    // El SDK está autenticando todo el rato que la persona pasa en Google: el paso solo no dice si terminó.
    expect((h.cliente as unknown as { paso: string }).paso).toBe("authenticating");
    await vi.advanceTimersByTimeAsync(GRACIA_CIERRE_MS - 1_000);
    expect(cancelLogin()).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await r).toBe(ENTRADA_CERRADA);
    // Y el SDK deja de esperar: no queda un intento colgado que cree la cuenta por detrás.
    expect(cancelLogin()).toHaveBeenCalledTimes(1);
    // El contador anónimo suma un aviso de ventana cerrada, sin nada de la persona.
    expect(h.contados).toEqual(["closed"]);
    await quedaLimpio();
  });

  it("con la ventana cerrada y el pedido de ingreso en camino, a los 6 segundos no se corta: la cuenta llega a los 20 y se entra", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      // Una cuenta nueva: el pedido sale y la ventana se cierra, pero crear la cuenta lleva veinte segundos.
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
      setTimeout(() => llegaLaCuenta(c), 20_000);
    };
    const { pollarWallet, GRACIA_CIERRE_MS } = await modulo();
    let fin = "";
    const r = pollarWallet.connect().then(
      (d) => (fin = d),
      (e: Error) => (fin = e.message),
    );
    await vi.advanceTimersByTimeAsync(GRACIA_CIERRE_MS + 2_000);
    expect(fin).toBe("");
    expect(cancelLogin()).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(14_000);
    expect(await r).toBe(DIR);
    expect(cancelLogin()).not.toHaveBeenCalled();
    // Ya no se mira nada del SDK.
    expect((h.cliente as unknown as { _api: { miradores: unknown[] } })._api.miradores).toHaveLength(0);
    // Entró con la ventana cerrada hacía más de 6 segundos: el contador lo suma (antes, esto era un corte).
    expect(h.contados).toEqual(["late"]);
  });

  it("con la ventana cerrada, si a los 3 segundos sale el pedido de ingreso, el corte se desarma", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      // Primero se cierra la ventana y recién después el SDK se entera de que la persona terminó.
      setTimeout(() => (ventana.closed = true), 300);
      setTimeout(() => saleElPedido(c), 3_300);
      setTimeout(() => llegaLaCuenta(c), 15_000);
    };
    const { pollarWallet, GRACIA_CIERRE_MS } = await modulo();
    let fin = "";
    const r = pollarWallet.connect().then(
      (d) => (fin = d),
      (e: Error) => (fin = e.message),
    );
    await vi.advanceTimersByTimeAsync(GRACIA_CIERRE_MS + 4_000);
    expect(fin).toBe("");
    expect(cancelLogin()).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await r).toBe(DIR);
    expect(cancelLogin()).not.toHaveBeenCalled();
  });

  it("el plazo largo se cumple sin cuenta: se corta, se le avisa al SDK y falla con el plazo vencido", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
    };
    const { pollarWallet, ESPERA_INGRESO_MS, ENTRADA_DEMORADA } = await modulo();
    let fin = "";
    const r = pollarWallet.connect().then(
      (d) => (fin = d),
      (e: Error) => (fin = e.message),
    );
    await vi.advanceTimersByTimeAsync(ESPERA_INGRESO_MS - 1_000);
    expect(fin).toBe("");
    expect(cancelLogin()).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await r).toBe(ENTRADA_DEMORADA);
    // El mismo nombre que el plazo vencido de siempre: la pantalla muestra el error con su salida.
    expect(ENTRADA_DEMORADA).toBe("pollar-timeout");
    // El contador suma el plazo largo vencido: dice si 50 segundos no alcanzan.
    expect(h.contados).toEqual(["timeout"]);
    expect(cancelLogin()).toHaveBeenCalledTimes(1);
    await quedaLimpio();
  });

  it("si la espera pasa de 2,5 segundos, avisa que se está terminando de entrar, y Cancelar corta y para al SDK", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
    };
    const { pollarWallet, ENTRADA_CANCELADA, AVISO_TERMINANDO_MS } = await modulo();
    const avisos: Array<() => void> = [];
    const r = pollarWallet.connect({ terminando: (cancelar) => avisos.push(cancelar) }).then(
      (d) => d,
      (e: Error) => e.message,
    );
    // La ventana se cerró a los 500 ms: antes de 2,5 segundos de eso, nada.
    await vi.advanceTimersByTimeAsync(500 + AVISO_TERMINANDO_MS - 100);
    expect(avisos).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1_600);
    // Un solo aviso, aunque el vigía vuelva a mirar cada medio segundo.
    expect(avisos).toHaveLength(1);
    expect(cancelLogin()).not.toHaveBeenCalled();
    avisos[0]?.();
    expect(await r).toBe(ENTRADA_CANCELADA);
    await quedaLimpio();
    expect(cancelLogin()).toHaveBeenCalledTimes(1);
  });

  it("quien entra rápido (la cuenta llega antes de 2,5 segundos del cierre) no ve ningún aviso", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
      setTimeout(() => llegaLaCuenta(c), 2_500);
    };
    const { pollarWallet } = await modulo();
    const terminando = vi.fn();
    const r = pollarWallet.connect({ terminando });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await r).toBe(DIR);
    expect(terminando).not.toHaveBeenCalled();
  });

  it("con la ventana cerrada sin el pedido de ingreso no avisa nada: se corta a los 6 segundos", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => (ventana.closed = true), 300);
    };
    const { pollarWallet, ENTRADA_CERRADA } = await modulo();
    const terminando = vi.fn();
    const r = pollarWallet.connect({ terminando }).then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await r).toBe(ENTRADA_CERRADA);
    expect(terminando).not.toHaveBeenCalled();
  });

  it("Cancelar es quedar afuera: si la cuenta llega justo, no se toma, se cierra esa sesión y se olvida la marca", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
    };
    const { pollarWallet, ENTRADA_CANCELADA } = await modulo();
    const avisos: Array<() => void> = [];
    const r = pollarWallet.connect({ terminando: (cancelar) => avisos.push(cancelar) }).then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(8_000);
    expect(avisos).toHaveLength(1);
    expect(pollarWallet.hayMarca()).toBe(true);
    // El SDK ya guardó la cuenta, pero el aviso no llegó antes del toque.
    (h.cliente as unknown as { wallet: { address: string } }).wallet = { address: DIR };
    avisos[0]?.();
    expect(await r).toBe(ENTRADA_CANCELADA);
    expect(pollarWallet.address).toBeNull();
    expect(cancelLogin()).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect((h.cliente as unknown as { logout: ReturnType<typeof vi.fn> }).logout).toHaveBeenCalledTimes(1);
    // La próxima carga no intenta retomarla, y no cuenta como una entrada tardía.
    expect(pollarWallet.hayMarca()).toBe(false);
    expect(h.contados).toEqual([]);
  });

  it("Cancelar sin la cuenta también olvida la marca, y no hay sesión que cerrar", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
    };
    const { pollarWallet, ENTRADA_CANCELADA } = await modulo();
    const avisos: Array<() => void> = [];
    const r = pollarWallet.connect({ terminando: (cancelar) => avisos.push(cancelar) }).then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(8_000);
    avisos[0]?.();
    expect(await r).toBe(ENTRADA_CANCELADA);
    await vi.advanceTimersByTimeAsync(0);
    expect((h.cliente as unknown as { logout: ReturnType<typeof vi.fn> }).logout).not.toHaveBeenCalled();
    expect(pollarWallet.hayMarca()).toBe(false);
  });

  it("si mientras se espera el SDK termina con un error, se corta enseguida con ese error", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
      setTimeout(() => {
        (c as unknown as { paso: string }).paso = "error";
        for (const f of (c as unknown as { oyentes: Set<(s: { step: string; errorCode?: string }) => void> }).oyentes) f({ step: "error", errorCode: "AUTH_FAILED" });
      }, 9_000);
    };
    const { pollarWallet } = await modulo();
    let fin = "";
    const r = pollarWallet.connect().then(
      (d) => (fin = d),
      (e: Error) => (fin = e.message),
    );
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fin).toBe("AUTH_FAILED");
    await r;
    await quedaLimpio();
  });

  it("si la cuenta llega justo al cortar, se entra igual", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => (ventana.closed = true), 300);
      // El SDK guarda la cuenta, pero el aviso no llega antes del corte.
      setTimeout(() => void ((c as unknown as { wallet: { address: string } }).wallet = { address: DIR }), 6_200);
    };
    const { pollarWallet } = await modulo();
    const r = pollarWallet.connect().then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await r).toBe(DIR);
    expect(pollarWallet.address).toBe(DIR);
    // Entró: no se cuenta como ventana cerrada.
    expect(h.contados).not.toContain("closed");
    await quedaLimpio();
  });

  it("si el SDK no deja mirar sus pedidos (otra versión), queda la regla de siempre: 6 segundos", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => (ventana.closed = true), 300);
    };
    h.sinApi = true;
    const { pollarWallet, ENTRADA_CERRADA, GRACIA_CIERRE_MS } = await modulo();
    const r = pollarWallet.connect().then(
      () => "entró",
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(GRACIA_CIERRE_MS + 1_000);
    expect(await r).toBe(ENTRADA_CERRADA);
    // El contador lo dice: si una versión nueva del SDK deja de mostrar sus pedidos, el arreglo deja de actuar.
    expect(h.contados).toEqual(["no_api", "closed"]);
  });

  it("si la ventana se cierra sola porque la entrada terminó, entra y no se corta nada", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      // La ventana se cierra y un par de segundos después el SDK se entera de que la cuenta está lista.
      setTimeout(() => (ventana.closed = true), 500);
      setTimeout(() => saleElPedido(c), 1_000);
      setTimeout(() => llegaLaCuenta(c), 2_500);
    };
    const { pollarWallet } = await modulo();
    const r = pollarWallet.connect();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await r).toBe(DIR);
    expect(cancelLogin()).not.toHaveBeenCalled();
    // Entró a los 2 segundos del cierre: no cuenta como tardía.
    expect(h.contados).toEqual([]);
    await quedaLimpio();
  });

  it("un segundo toque mientras se entra se suma a la entrada en curso: una sola ventana y un solo pedido al SDK", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana, open } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
      setTimeout(() => llegaLaCuenta(c), 12_000);
    };
    const { pollarWallet } = await modulo();
    const comoTermina = (p: Promise<string>): Promise<string> => p.then(
      (d) => d,
      (e: Error) => e.message,
    );
    const primera = comoTermina(pollarWallet.connect());
    const segunda = comoTermina(pollarWallet.connect());
    await vi.advanceTimersByTimeAsync(8_000);
    // El SDK cortaba la primera entrada al empezar la segunda, y la ventana de la primera ya no se miraba.
    expect(h.logins).toBe(1);
    expect(open).toHaveBeenCalledTimes(1);
    expect(cancelLogin()).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await primera).toBe(DIR);
    expect(await segunda).toBe(DIR);
    expect(cancelLogin()).not.toHaveBeenCalled();
    await quedaLimpio();
    // Terminada, el próximo toque empieza otra.
    void pollarWallet.connect().catch(() => undefined);
    expect(h.logins).toBe(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.logins).toBe(2);
  });

  it("retomar la sesión mientras se entra con Google no borra la marca de esa entrada", async () => {
    vi.useFakeTimers();
    // La marca de una sesión vieja que ya no existe: retomar la olvidaría.
    almacen({ "tinkazo.pollar.intent.testnet": "google" });
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
      setTimeout(() => llegaLaCuenta(c), 3_000);
    };
    const { pollarWallet } = await modulo();
    const retoma = pollarWallet.restore();
    const entra = pollarWallet.connect().then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await retoma).toBeNull();
    expect(await entra).toBe(DIR);
    // Sin la marca, la próxima carga no retomaba la cuenta recién creada y había que entrar de nuevo.
    expect(pollarWallet.hayMarca()).toBe(true);
  });

  it("si la pantalla falla al pintar el aviso, la entrada sigue y entra", async () => {
    vi.useFakeTimers();
    almacen();
    const { ventana } = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (ventana.closed = true), 500);
      setTimeout(() => llegaLaCuenta(c), 20_000);
    };
    const { pollarWallet } = await modulo();
    const terminando = vi.fn(() => {
      throw new Error("sin pantalla");
    });
    const r = pollarWallet.connect({ terminando }).then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(21_000);
    expect(terminando).toHaveBeenCalledTimes(1);
    expect(await r).toBe(DIR);
    expect(cancelLogin()).not.toHaveBeenCalled();
    await quedaLimpio();
  });

  it("si el contador falla, la entrada no se entera: el corte sale con su motivo y la entrada tardía entra", async () => {
    vi.useFakeTimers();
    h.contarLanza = true;
    almacen();
    const cerrada = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => (cerrada.ventana.closed = true), 300);
    };
    const { pollarWallet, ENTRADA_CERRADA } = await modulo();
    const r = pollarWallet.connect().then(
      () => "entró",
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await r).toBe(ENTRADA_CERRADA);
    expect(cancelLogin()).toHaveBeenCalledTimes(1);
    await quedaLimpio();

    const tardia = ventanaQueAbre();
    h.alLogin = (c) => {
      alLoginAbre(c);
      setTimeout(() => saleElPedido(c), 400);
      setTimeout(() => (tardia.ventana.closed = true), 500);
      setTimeout(() => llegaLaCuenta(c), 20_000);
    };
    const r2 = pollarWallet.connect().then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(21_000);
    expect(await r2).toBe(DIR);
    expect(h.contados).toEqual([]);
  });
});

describe("por dónde entró la sesión", () => {
  const MARCA = "tinkazo.pollar.intent.testnet";
  const DIR_CORREO = "GCORREOABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQ";

  it("con una sesión de correo abierta, tocar Entrar con Google no la rotula como de Google, ni al recargar", async () => {
    vi.useFakeTimers();
    const datos = almacen({ [MARCA]: "email" });
    h.billetera = { address: DIR_CORREO };
    vi.stubGlobal("window", { open: vi.fn(() => null), setInterval, clearInterval, setTimeout, clearTimeout });
    const { pollarWallet } = await modulo();
    expect(await pollarWallet.restore()).toBe(DIR_CORREO);
    expect(pollarWallet.label).toBe("Email");
    // El SDK devuelve enseguida la cuenta que ya tiene abierta: es la del correo.
    const r = pollarWallet.connect().then(
      (d) => d,
      (e: Error) => e.message,
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(await r).toBe(DIR_CORREO);
    expect(pollarWallet.label).toBe("Email");
    expect(datos.get(MARCA)).toBe("email");
  });

  it("sin sesión abierta, entrar con Google la deja como de Google", async () => {
    vi.useFakeTimers();
    const datos = almacen();
    vi.stubGlobal("window", { open: vi.fn(), setInterval, clearInterval, setTimeout, clearTimeout });
    h.alLogin = (c) => {
      setTimeout(() => {
        (c as unknown as { wallet: { address: string } }).wallet = { address: DIR };
        for (const f of (c as unknown as { oyentes: Set<(s: { step: string }) => void> }).oyentes) f({ step: "authenticated" });
      }, 20);
    };
    const { pollarWallet } = await modulo();
    const r = pollarWallet.connect();
    await vi.advanceTimersByTimeAsync(100);
    expect(await r).toBe(DIR);
    expect(pollarWallet.label).toBe("Google");
    expect(datos.get(MARCA)).toBe("google");
  });

  it("pedir un código de correo con la sesión de Google abierta y no usarlo la deja como de Google", async () => {
    const datos = almacen({ [MARCA]: "google" });
    h.billetera = { address: DIR };
    const { pollarWallet } = await modulo();
    await pollarWallet.restore();
    await pollarWallet.sendEmailCode("empresa@ejemplo.com");
    expect(pollarWallet.label).toBe("Google");
    expect(datos.get(MARCA)).toBe("google");
  });

  it("con el correo, la marca se pone recién cuando llega la cuenta", async () => {
    const datos = almacen();
    h.delCorreo = DIR_CORREO;
    const { pollarWallet } = await modulo();
    await pollarWallet.sendEmailCode("empresa@ejemplo.com");
    expect(datos.has(MARCA)).toBe(false);
    expect(await pollarWallet.verifyEmailCode("123456")).toBe(DIR_CORREO);
    expect(pollarWallet.label).toBe("Email");
    expect(datos.get(MARCA)).toBe("email");
  });
});

describe("cancelar mientras se comprueba el código del correo", () => {
  const MARCA = "tinkazo.pollar.intent.testnet", DIR_CORREO = "GCORREOABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQ";
  it("la persona queda afuera: el proveedor deja de esperar, y la cuenta que llega tarde no se toma", async () => {
    const datos = almacen();
    const { pollarWallet } = await modulo();
    await pollarWallet.sendEmailCode("ana@example.org");
    const cliente = h.cliente as unknown as { verifyEmailCode: () => void; cancelLogin: ReturnType<typeof vi.fn>; wallet: unknown; oyentes: Set<(s: { step: string }) => void> };
    cliente.verifyEmailCode = vi.fn();
    let cancelar: () => void = () => undefined;
    const entrada = pollarWallet.verifyEmailCode("123456", (f) => void (cancelar = f));
    const fin = expect(entrada).rejects.toThrow("login-cancelled");
    await vi.waitFor(() => expect(cliente.verifyEmailCode).toHaveBeenCalledTimes(1));
    cancelar();
    await fin;
    expect(cliente.cancelLogin).toHaveBeenCalledTimes(1);
    cliente.wallet = { address: DIR_CORREO };
    for (const f of [...cliente.oyentes]) f({ step: "authenticated" });
    await Promise.resolve();
    expect([pollarWallet.address, datos.has(MARCA)]).toEqual([null, false]);
  });

  it("si se cancela antes de pedir nada, el código no se manda a comprobar", async () => {
    almacen();
    const { pollarWallet } = await modulo();
    await pollarWallet.sendEmailCode("ana@example.org");
    const cliente = h.cliente as unknown as { verifyEmailCode: () => void };
    cliente.verifyEmailCode = vi.fn();
    await expect(pollarWallet.verifyEmailCode("123456", (cancelar) => cancelar())).rejects.toThrow("login-cancelled");
    expect(cliente.verifyEmailCode).not.toHaveBeenCalled();
  });
});

describe("bajar el SDK con la página quieta", () => {
  it("con Pollar configurado lo baja, y sin la llave no hace nada", async () => {
    const { precargarSdk } = await modulo();
    expect(() => precargarSdk()).not.toThrow();
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY", "");
    const sin = await modulo();
    expect(() => sin.precargarSdk()).not.toThrow();
  });
});

describe("en Oficial, con la llave y la marca de Oficial", () => {
  const MARCA_VIEJA = "tinkazo.pollar.intent";
  const MARCA_OFICIAL = "tinkazo.pollar.intent.mainnet";

  /** El módulo con la red de esta pestaña en Oficial: la llave y `stellarNetwork` salen de la misma red. */
  async function moduloEnOficial() {
    vi.resetModules();
    vi.doMock("./config", async (orig) => {
      const o = await orig<typeof import("./config")>();
      return { ...o, network: { ...o.network, name: "mainnet", networkPassphrase: "Public Global Stellar Network ; September 2015" } };
    });
    return import("./wallet-pollar");
  }

  beforeEach(() => {
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_mainnet_prueba");
  });
  afterEach(() => {
    vi.doUnmock("./config");
  });

  it("el cliente se arma con la llave de Oficial y la red real, nunca con la de Prueba", async () => {
    almacen({ [MARCA_OFICIAL]: "google" });
    h.billetera = { address: DIR };
    const { pollarWallet } = await moduloEnOficial();
    expect(await pollarWallet.restore()).toBe(DIR);
    expect(h.config?.apiKey).toBe("pub_mainnet_prueba");
    expect(h.config?.stellarNetwork).toBe("mainnet");
  });

  it("la marca vieja, sin red, no se lee ni se borra desde Oficial: es de la cuenta de Prueba", async () => {
    const datos = almacen({ [MARCA_VIEJA]: "google", "tinkazo.pollar.intent.testnet": "google" });
    const { pollarWallet } = await moduloEnOficial();
    expect(pollarWallet.hayMarca()).toBe(false);
    expect(await pollarWallet.restore()).toBeNull();
    // Ni se armó un cliente (que habría sido con alguna llave) ni se tocó lo de la otra red.
    expect(h.cliente).toBeNull();
    expect(datos.get(MARCA_VIEJA)).toBe("google");
    expect(datos.get("tinkazo.pollar.intent.testnet")).toBe("google");
  });

  it("sin llave de Oficial no se ofrece entrar, aunque haya llave de Prueba", async () => {
    vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "");
    almacen();
    const { pollarConfigured } = await moduloEnOficial();
    expect(pollarConfigured()).toBe(false);
    vi.doUnmock("./config");
    const { pollarConfigured: enPrueba } = await modulo();
    expect(enPrueba()).toBe(true);
  });

  it("entrar deja la marca de Oficial y no escribe la vieja", async () => {
    const datos = almacen();
    vi.stubGlobal("window", { open: vi.fn(), setInterval, clearInterval, setTimeout, clearTimeout });
    h.alLogin = (c) => {
      setTimeout(() => {
        (c as unknown as { wallet: { address: string } }).wallet = { address: DIR };
        for (const f of (c as unknown as { oyentes: Set<(s: { step: string }) => void> }).oyentes) f({ step: "authenticated" });
      }, 20);
    };
    const { pollarWallet } = await moduloEnOficial();
    expect(await pollarWallet.connect()).toBe(DIR);
    expect(datos.get(MARCA_OFICIAL)).toBe("google");
    expect(datos.has(MARCA_VIEJA)).toBe(false);
  });

  it("salir de Oficial olvida solo la marca de Oficial: la de Prueba y la vieja quedan", async () => {
    const datos = almacen({ [MARCA_OFICIAL]: "email", [MARCA_VIEJA]: "google", "tinkazo.pollar.intent.testnet": "google" });
    const { pollarWallet } = await moduloEnOficial();
    await pollarWallet.disconnect();
    expect(datos.has(MARCA_OFICIAL)).toBe(false);
    expect(datos.get(MARCA_VIEJA)).toBe("google");
    expect(datos.get("tinkazo.pollar.intent.testnet")).toBe("google");
  });
});

/**
 * Usar otra cuenta en el registro de equipos (issue 854), con la billetera de verdad y el kit reemplazado: con la sesión abierta, entrar
 * devuelve la misma cuenta. Cerrada como lo hace esa página (`salirParaCambiar`), la persona elige.
 */
describe("entrar con otra cuenta desde el registro de equipos", () => {
  const OTRA = "GAAZABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRS5ZLE";
  type Falso = { wallet: { address: string } | null; oyentes: Set<(s: { step: string }) => void>; logout: ReturnType<typeof vi.fn> };
  /** Un navegador con la sesión de Google de `DIR` guardada: el kit la muestra hasta que alguien la cierra. */
  async function conSesionGuardada() {
    vi.stubGlobal("window", globalThis);
    almacen({ "tinkazo.pollar.intent.testnet": "google" });
    h.billetera = { address: DIR };
    h.alLogin = (c) => {
      const k = c as unknown as Falso;
      k.wallet ??= { address: OTRA };
      for (const f of k.oyentes) f({ step: "authenticated" });
    };
    const { pollarWallet } = await modulo();
    const { salirParaCambiar } = await import("../equipos/sesion");
    const salir = (): Promise<boolean> =>
      salirParaCambiar({
        ocupada: () => false,
        retomar: async () => {
          const c = await pollarWallet.restore();
          // El kit borra la sesión guardada al cerrar.
          (h.cliente as unknown as Falso).logout.mockImplementation(async () => void (h.billetera = null));
          return c;
        },
        cerrar: () => pollarWallet.disconnect(),
        olvidar: () => undefined,
        hayGesto: () => true,
      });
    return { pollarWallet, salir };
  }

  it("sin cerrarla, Google devuelve la misma cuenta", async () => {
    const { pollarWallet } = await conSesionGuardada();
    expect(await pollarWallet.connect()).toBe(DIR);
  });

  it("cerrada, la cuenta es la que elige la persona, también si esta página todavía no la había retomado", async () => {
    const { pollarWallet, salir } = await conSesionGuardada();
    expect(await salir()).toBe(true);
    expect(await pollarWallet.connect()).toBe(OTRA);
  });
});
