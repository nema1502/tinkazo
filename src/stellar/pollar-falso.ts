/**
 * Un cliente de Pollar de mentira para las pruebas de la cuenta en modo Oficial (`wallet-pollar-activar.test.ts`,
 * `wallet-pollar-estado.test.ts`, `wallet-pollar-aparato.test.ts`, `wallet-pollar-testigo.test.ts`) y de la carga con
 * bolivianos (`wallet-pollar-carga.test.ts`). Imita lo que esas pruebas necesitan de `PollarClient` de `@pollar/core`
 * 0.12.0: la billetera, la red del cliente, la sesión, las suscripciones, `cosign` con su `recovery` y los métodos de la
 * carga, que fallan si la prueba no dice qué contestan. Cada método anota su nombre en `llamadas` (y sus argumentos en
 * `argumentos`), y hace lo que diga `impl[nombre]` o, si no hay, lo de abajo. `approve` y `cancel` fallan siempre, y
 * `reject` también salvo que la prueba diga qué hace: solo el voto por contenido rechaza, y solo el pedido de su llamada.
 * Como el kit, copia `cosignManual` de la configuración en `_cosignManual`, salvo con `kitTomaElVotoAMano` en falso (un
 * kit que ignora el campo). `getTxStatus` y `submitTx` fallan si la prueba no dice qué contestan. Solo lo usan las
 * pruebas; nada de la página lo importa. No importa `@pollar/core` ni la billetera: se carga dentro de `vi.hoisted`,
 * antes de los `vi.mock`.
 */

type Impl = (...args: any[]) => unknown;

export interface BilleteraFalsa {
  address: string;
  provisioning?: "READY" | "CREATING" | "FAILED" | "NONE";
  existsOnStellar?: boolean;
}

export interface EstadoPollarFalso {
  /** Lo que la billetera lee de `./config` (la prueba lo pone en el `vi.mock`): se cambia la red en cada caso. */
  red: { name: "mainnet" | "testnet"; networkPassphrase: string; contractId: string | null; rpcUrl: string; explorerBase: string; friendbotUrl: string | null; maxWinners: number };
  construidos: number;
  config: Record<string, unknown> | null;
  billetera: BilleteraFalsa | null;
  redDelCliente: "mainnet" | "testnet";
  paso: string;
  /** La sesión ya la revalidó Pollar (`verified` de `getAuthState`), y su token. */
  verificada: boolean;
  token: string;
  llamadas: string[];
  argumentos: Record<string, unknown[][]>;
  impl: Record<string, Impl | undefined>;
  oyentes: {
    billetera: Set<(p: string) => void>;
    cofirma: Set<(s: unknown) => void>;
    transaccion: Set<(s: unknown) => void>;
    sesion: Set<(s: unknown) => void>;
  };
  /** Lo que devuelve `getCosignState()`. */
  cofirma: { pending: unknown[]; lastResolved?: unknown };
  /** El último estado de la máquina de transacciones: se repite al suscribirse, como en el kit. */
  transaccion: unknown;
  /** Quien atiende las confirmaciones de firma (`onConfirmationRequest`): la prueba le entrega pedidos, como el kit. */
  alConfirmar: ((pendientes: unknown[]) => void) | null;
  /** El kit toma `cosignManual` de la configuración, como 0.12.0. En falso, un kit que lo ignora. */
  kitTomaElVotoAMano: boolean;
  /** Los que miran los pedidos y las respuestas del cliente de la API (`_api.use` y `_api.eject`), como en el kit. */
  miradores: Array<{ onRequest?: (...a: any[]) => unknown; onResponse?: (...a: any[]) => unknown }>;
  /** La renovación del token y la retomada de la sesión en vuelo (`_refreshPromise` y `_resumePromise` del kit), o null. */
  renovando: Promise<unknown> | null;
  retomando: Promise<unknown> | null;
  /** Por qué el kit guarda la sesión solo en memoria (lo que avisa `onStorageDegrade`), o null si la guarda bien. */
  almacenDegradado: string | null;
  /** Lo que contesta `_keyManager.ensurePersisted` (si la llave del navegador quedó guardada), o null: un kit sin esa comprobación. */
  llaveGuardada: (() => Promise<boolean>) | null;
  /** Las veces que se borró la llave con que el navegador firma los pedidos (`_keyManager.reset`), como al cerrar sesión. */
  llavesBorradas: number;
  /** La sesión del kit que tienen los clientes (`clientSessionId` de `getAuthState`), o null. Uno armado con su propio almacén lee la suya. */
  idDeSesion: string | null;
  /** La configuración de cada cliente armado, en orden. */
  armados: Array<Record<string, unknown>>;
  /** Lo que se le pidió al proveedor desde un cliente ya soltado (`destroy`): el kit ya no renueva su sesión y, vencida, no lo atiende. */
  desdeSoltados: string[];
  /** La huella (`apiKeyHash`) de cada llave publicable que la prueba quiera distinguir. Las demás, `huella`. */
  huellas: Record<string, string>;
}

export const PASSPHRASE_MAINNET = "Public Global Stellar Network ; September 2015";
export const PASSPHRASE_TESTNET = "Test SDF Network ; September 2015";

export function estadoPollarFalso(): EstadoPollarFalso {
  return {
    red: { name: "mainnet", networkPassphrase: PASSPHRASE_MAINNET, contractId: null, rpcUrl: "https://rpc.invalid", explorerBase: "https://explorador.invalid", friendbotUrl: null, maxWinners: 100 },
    construidos: 0,
    config: null,
    billetera: null,
    redDelCliente: "mainnet",
    paso: "authenticated",
    verificada: false,
    token: "",
    llamadas: [],
    argumentos: {},
    impl: {},
    oyentes: { billetera: new Set(), cofirma: new Set(), transaccion: new Set(), sesion: new Set() },
    cofirma: { pending: [] },
    transaccion: null,
    alConfirmar: null,
    kitTomaElVotoAMano: true,
    miradores: [],
    renovando: null,
    retomando: null,
    almacenDegradado: null,
    llaveGuardada: null,
    llavesBorradas: 0,
    idDeSesion: null,
    armados: [],
    desdeSoltados: [],
    huellas: {},
  };
}

/** Vuelve todo a cero entre pruebas, sin cambiar el objeto (los `vi.mock` lo tienen agarrado). */
export function reiniciar(h: EstadoPollarFalso): void {
  const nuevo = estadoPollarFalso();
  h.red.name = nuevo.red.name;
  h.red.networkPassphrase = nuevo.red.networkPassphrase;
  h.construidos = 0;
  h.config = null;
  h.billetera = null;
  h.redDelCliente = "mainnet";
  h.paso = "authenticated";
  h.verificada = false;
  h.token = "";
  h.llamadas = [];
  h.argumentos = {};
  h.impl = {};
  h.oyentes.billetera.clear();
  h.oyentes.cofirma.clear();
  h.oyentes.transaccion.clear();
  h.oyentes.sesion.clear();
  h.cofirma = { pending: [] };
  h.transaccion = null;
  h.alConfirmar = null;
  h.kitTomaElVotoAMano = true;
  h.miradores.length = 0;
  h.renovando = null;
  h.retomando = null;
  h.almacenDegradado = null;
  h.llaveGuardada = null;
  h.llavesBorradas = 0;
  h.idDeSesion = null;
  h.armados = [];
  h.desdeSoltados = [];
  h.huellas = {};
}

/** Lo que devuelve `getAuthState()`: el paso, si Pollar ya revalidó la sesión, y su token. */
export function estadoDeSesion(h: EstadoPollarFalso, id: string | null = h.idDeSesion): { step: string; verified: boolean; session: { token: { accessToken: string }; clientSessionId?: string } } {
  return { step: h.paso, verified: h.verificada, session: { token: { accessToken: h.token }, ...(id !== null ? { clientSessionId: id } : {}) } };
}

/** Pollar revalida la sesión (o la cierra): cambia el estado y avisa a quien escucha, como `_setAuthState` del kit. */
export function emitirSesion(h: EstadoPollarFalso, cambios: Partial<Pick<EstadoPollarFalso, "paso" | "verificada" | "token">>): void {
  Object.assign(h, cambios);
  for (const cb of [...h.oyentes.sesion]) cb(estadoDeSesion(h));
}

/** Cambia el estado de la máquina de transacciones y avisa, como `_setTransactionState` del kit. */
export function emitirTransaccion(h: EstadoPollarFalso, estado: unknown): void {
  h.transaccion = estado;
  for (const cb of h.oyentes.transaccion) cb(estado);
}

/**
 * Lo que hace el kit con cada pedido que lee (`_noteCosignRequest`): lo guarda en el estado de la co-firma y avisa a
 * todos los oyentes, aunque nada haya cambiado. Así las pruebas ven el mismo eco que el kit de verdad.
 */
export function anotarPedido(h: EstadoPollarFalso, r: unknown): void {
  const p = r as { id?: unknown; status?: unknown } | null;
  if (!p || typeof p !== "object" || typeof p.id !== "string") return;
  const pending = (h.cofirma.pending as Array<{ id?: unknown }>).filter((x) => x?.id !== p.id);
  if (p.status === "PENDING") pending.push(p);
  const lastResolved = p.status !== "PENDING" ? p : h.cofirma.lastResolved;
  h.cofirma = { pending, ...(lastResolved ? { lastResolved } : {}) };
  const foto = { ...h.cofirma, pending: [...h.cofirma.pending] };
  for (const cb of [...h.oyentes.cofirma]) cb(foto);
}

const nuncaSeLlama = (nombre: string) => (): never => {
  throw new Error(`la prueba no admite ${nombre}`);
};

export function clienteFalso(h: EstadoPollarFalso): new (config: Record<string, unknown>) => unknown {
  const llamar = (nombre: string, porDefecto: Impl, args: unknown[]): unknown => {
    h.llamadas.push(nombre);
    (h.argumentos[nombre] ??= []).push(args);
    const f = h.impl[nombre];
    return f ? f(...args) : porDefecto(...args);
  };
  const asincrono =
    (nombre: string, porDefecto: Impl) =>
    async (...args: unknown[]): Promise<unknown> =>
      llamar(nombre, porDefecto, args);
  /** Como `asincrono`, y además pasa lo leído por `anotarPedido`, como el kit con `pending`, `get` y `refresh`. */
  const leePedidos =
    (nombre: string, porDefecto: Impl) =>
    async (...args: unknown[]): Promise<unknown> => {
      const r = await llamar(nombre, porDefecto, args);
      for (const p of Array.isArray(r) ? r : [r]) anotarPedido(h, p);
      return r;
    };

  return class ClienteDePollarFalso {
    apiKeyHash = "huella";
    /** El cliente de la API del kit: solo se puede mirar lo que pasa por él (`use`) y dejar de mirar (`eject`). */
    _api = {
      use: (m: (typeof h.miradores)[number]): void => void h.miradores.push(m),
      eject: (m: (typeof h.miradores)[number]): void => {
        const i = h.miradores.indexOf(m);
        if (i >= 0) h.miradores.splice(i, 1);
      },
    };
    /** Como el kit (`this._cosignManual = config.cosignManual === true`), salvo que la prueba diga que no lo toma. */
    _cosignManual?: boolean;
    /** La renovación y la retomada en vuelo, como las guarda el kit mientras duran. */
    get _refreshPromise(): Promise<unknown> | null {
      return h.renovando;
    }
    get _resumePromise(): Promise<unknown> | null {
      return h.retomando;
    }
    /** La llave del navegador, solo con lo que la prueba diga de si quedó guardada, y que se puede borrar. */
    get _keyManager(): { ensurePersisted?: () => Promise<boolean>; reset: () => Promise<void> } {
      const reset = async (): Promise<void> => void h.llavesBorradas++;
      return h.llaveGuardada ? { ensurePersisted: h.llaveGuardada, reset } : { reset };
    }
    /** Como el kit: quien se suscribe tarde recibe enseguida el aviso que ya hubo. */
    onStorageDegrade(cb: (motivo: string) => void): () => void {
      if (h.almacenDegradado) cb(h.almacenDegradado);
      return () => undefined;
    }
    /** Con un almacén propio en la configuración, como el kit: la sesión que retomó de ahí al armarse, o null. Sin él, la de `h`. */
    #almacen: { get(k: string): Promise<string | null> } | null = null;
    #suya: string | null = null;
    #soltado = false;
    /** Anota lo que se pide desde un cliente ya soltado y sigue como siempre. */
    #desdeAca(nombre: string): void {
      if (this.#soltado) h.desdeSoltados.push(nombre);
    }
    constructor(config: Record<string, unknown>) {
      h.construidos++;
      h.config = config;
      h.armados.push(config);
      this.apiKeyHash = h.huellas[String(config.apiKey)] ?? "huella";
      if (h.kitTomaElVotoAMano) this._cosignManual = config.cosignManual === true;
      this.#almacen = (config.storage as { get(k: string): Promise<string | null> } | undefined) ?? null;
    }
    /** Como el kit: un cliente armado con su propio almacén que no retomó ninguna sesión de ahí no tiene billetera. */
    getWallet(): BilleteraFalsa | null {
      if (this.#almacen && this.#suya === null) return null;
      return h.billetera ? { ...h.billetera } : null;
    }
    getNetwork(): string {
      return h.redDelCliente;
    }
    getAuthState(): { step: string; verified: boolean; session: { token: { accessToken: string }; clientSessionId?: string } } {
      return estadoDeSesion(h, this.#almacen ? this.#suya : h.idDeSesion);
    }
    ready = asincrono("ready", async () => {
      if (!this.#almacen) return;
      try {
        const id = (JSON.parse((await this.#almacen.get(`pollar:${this.apiKeyHash}:session`)) ?? "null") as { clientSessionId?: unknown } | null)?.clientSessionId;
        this.#suya = typeof id === "string" ? id : null;
      } catch {
        this.#suya = null;
      }
    });
    refreshWalletState = asincrono("refreshWalletState", () => h.billetera?.provisioning ?? null);
    onConfirmationRequest(cb?: (pendientes: unknown[]) => void): () => void {
      h.alConfirmar = cb ?? null;
      return () => {
        if (h.alConfirmar === cb) h.alConfirmar = null;
      };
    }
    onAuthStateChange(cb: (s: unknown) => void): () => void {
      h.oyentes.sesion.add(cb);
      return () => h.oyentes.sesion.delete(cb);
    }
    onWalletStateChange(cb: (p: string) => void): () => void {
      h.oyentes.billetera.add(cb);
      if (h.billetera?.provisioning) cb(h.billetera.provisioning);
      return () => h.oyentes.billetera.delete(cb);
    }
    onCosignStateChange(cb: (s: unknown) => void): () => void {
      h.oyentes.cofirma.add(cb);
      cb(h.cofirma);
      return () => h.oyentes.cofirma.delete(cb);
    }
    onTransactionStateChange(cb: (s: unknown) => void): () => void {
      h.oyentes.transaccion.add(cb);
      if (h.transaccion) cb(h.transaccion);
      return () => h.oyentes.transaccion.delete(cb);
    }
    getCosignState(): unknown {
      return llamar("getCosignState", () => h.cofirma, []);
    }
    getUserProfile(): unknown {
      return h.impl.getUserProfile?.() ?? null;
    }
    logout = async (...args: unknown[]): Promise<unknown> => {
      this.#desdeAca("logout");
      return llamar("logout", () => undefined, args);
    };
    /** Suelta el cliente sin cerrar la sesión, como el kit: se anota la llamada, y lo que se pida después queda en `desdeSoltados`. */
    destroy(): void {
      this.#soltado = true;
      h.llamadas.push("destroy");
    }
    signAndSubmitTx = asincrono("signAndSubmitTx", () => ({ status: "success", hash: "deadbeef" }));
    signTx = asincrono("signTx", () => ({ status: "signed", signedXdr: "FIRMADA" }));
    // El desenlace del voto por contenido: cada prueba dice qué contesta la red.
    getTxStatus = asincrono("getTxStatus", nuncaSeLlama("getTxStatus"));
    submitTx = asincrono("submitTx", nuncaSeLlama("submitTx"));
    // La carga con bolivianos (`wallet-pollar-carga.test.ts`): cada prueba dice qué contesta cada una.
    setTrustline = asincrono("setTrustline", nuncaSeLlama("setTrustline"));
    getRampRoutes = asincrono("getRampRoutes", nuncaSeLlama("getRampRoutes"));
    quoteRamp = asincrono("quoteRamp", nuncaSeLlama("quoteRamp"));
    getKycStatus = asincrono("getKycStatus", nuncaSeLlama("getKycStatus"));
    getKycProviders = asincrono("getKycProviders", nuncaSeLlama("getKycProviders"));
    resolveKyc = asincrono("resolveKyc", nuncaSeLlama("resolveKyc"));
    pollKycDecision = asincrono("pollKycDecision", nuncaSeLlama("pollKycDecision"));
    getRequirementForm = asincrono("getRequirementForm", nuncaSeLlama("getRequirementForm"));
    submitRequirementForm = asincrono("submitRequirementForm", nuncaSeLlama("submitRequirementForm"));
    getRegistryCheck = asincrono("getRegistryCheck", nuncaSeLlama("getRegistryCheck"));
    submitRegistryCheck = asincrono("submitRegistryCheck", nuncaSeLlama("submitRegistryCheck"));
    getProviderRegistration = asincrono("getProviderRegistration", nuncaSeLlama("getProviderRegistration"));
    submitProviderRegistration = asincrono("submitProviderRegistration", nuncaSeLlama("submitProviderRegistration"));
    runRampWalletStep = asincrono("runRampWalletStep", nuncaSeLlama("runRampWalletStep"));
    listRampOrders = asincrono("listRampOrders", nuncaSeLlama("listRampOrders"));
    createRampOrder = asincrono("createRampOrder", nuncaSeLlama("createRampOrder"));
    getRampOrder = asincrono("getRampOrder", nuncaSeLlama("getRampOrder"));
    pollRampOrder = asincrono("pollRampOrder", nuncaSeLlama("pollRampOrder"));
    checkRampOrder = asincrono("checkRampOrder", nuncaSeLlama("checkRampOrder"));
    retryRampOrder = asincrono("retryRampOrder", nuncaSeLlama("retryRampOrder"));
    signRampLeg = asincrono("signRampLeg", nuncaSeLlama("signRampLeg"));
    cosign = {
      pending: leePedidos("pending", () => []),
      get: leePedidos("get", () => {
        throw new Error("SDK_COSIGN_REQUEST_NOT_FOUND");
      }),
      refresh: leePedidos("refresh", () => {
        throw new Error("SDK_COSIGN_REQUEST_NOT_FOUND");
      }),
      verify: asincrono("verify", () => ({ ok: false, reason: "sin verify en la prueba" })),
      // La firma de este navegador sobre un cuerpo, como `stamp` del kit: sin red.
      stamp: asincrono("stamp", () => "sello-de-este-navegador"),
      relay: asincrono("relay", () => {
        throw new Error("SDK_COSIGN_UPSTREAM_ERROR");
      }),
      settle: asincrono("settle", (r: unknown) => r),
      approve: asincrono("approve", nuncaSeLlama("approve")),
      reject: asincrono("reject", nuncaSeLlama("reject")),
      cancel: asincrono("cancel", nuncaSeLlama("cancel")),
      publicKeyHex: asincrono("publicKeyHex", () => "02llave-de-este-navegador"),
      devices: async (...args: unknown[]): Promise<unknown> => {
        this.#desdeAca("devices");
        return llamar("devices", () => ({ devices: [] }), args);
      },
      revokeDevice: async (...args: unknown[]): Promise<unknown> => {
        this.#desdeAca("revokeDevice");
        return llamar("revokeDevice", () => ({ devices: [] }), args);
      },
      recovery: {
        status: asincrono("recovery.status", () => ({ required: true, configured: false, subOrgId: null, email: { address: null, verified: false }, passkeys: [], devices: [] })),
        addPasskey: asincrono("recovery.addPasskey", () => ({ required: true, configured: true })),
        startEmail: asincrono("recovery.startEmail", () => undefined),
        confirmEmail: asincrono("recovery.confirmEmail", () => ({ required: true, configured: true })),
        startEmailRecovery: asincrono("recovery.startEmailRecovery", () => undefined),
        recoverWithEmailCode: asincrono("recovery.recoverWithEmailCode", () => ({ required: true, configured: true, devices: [] })),
        recoverWithPasskey: asincrono("recovery.recoverWithPasskey", () => ({ required: true, configured: true, devices: [] })),
      },
    };
  };
}

/** Un `Storage` en memoria, para `sessionStorage` y `localStorage` en las pruebas sin navegador. */
export function almacenEnMemoria(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}
