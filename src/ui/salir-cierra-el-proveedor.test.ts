// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Salir de la sesión propia cierra también la cuenta del proveedor que quedó guardada en este navegador (#655), en `wallet-ui.ts` de
 * verdad. En una compu compartida, quien viene después y toca Elegir mi cuenta de Google tiene que entrar de nuevo: no encuentra la
 * cuenta de otra persona abierta. La marca de un pago en duda queda. Salir con la cuenta del proveedor, y con la bandera apagada,
 * sigue como siempre. Lo simulado es el proveedor (`wallet-pollar.ts`): como el kit, entra sin ventana mientras su sesión siga
 * guardada en el navegador (`pollar:<huella>:session`), y suelta la cuenta que tiene abierta con lo que registra en
 * `pollar-guardado.ts`, como la de verdad. El cierre de verdad del proveedor se prueba en `src/stellar/wallet-pollar-soltar.test.ts`.
 */

const MAIN = "Public Global Stellar Network ; September 2015";
const G = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const CLAVE_PROPIA = "tinkazo.ingreso.sesion.mainnet";
const INTENCION = "tinkazo.pollar.intent.mainnet";
const PAGO_EN_DUDA = "tinkazo.pago-retiro";
/** La fila donde el kit guarda su sesión: mientras está, entrar con el proveedor no abre ninguna ventana. */
const FILA_DEL_KIT = "pollar:huella:session";
/** El aviso a las otras pestañas de que Salir cerró la cuenta del proveedor de este navegador. */
const SE_CERRO = "tinkazo.pollar.salio";
/** Donde las vueltas anteriores copiaban las sesiones borradas: ya no se escribe. */
const POR_CERRAR = "tinkazo.pollar.por-cerrar";

const h = vi.hoisted(() => ({
  activa: null as unknown,
  /** La página tiene la cuenta del proveedor abierta en memoria. */
  abierta: false,
  /** Las ventanas del proveedor que se abrieron para entrar. */
  ventanas: 0,
  /** Las veces que se cerró la cuenta abierta en esta página por Salir de la sesión propia, con aviso al proveedor. */
  cierresDeLaGuardada: 0,
  /** Las veces que se cerró la billetera activa, como siempre. */
  cierres: 0,
  /** Lo que contesta el cierre por detrás: si este navegador quedó en la cuenta. La prueba puede dejarlo colgado. */
  alCerrar: (async () => false) as () => Promise<boolean>,
  /** El último cierre por detrás. */
  cerrando: null as Promise<boolean> | null,
  salidas: 0,
  puente: null as null | import("../ingreso/entrada").PuenteDelSitio,
  /** La página está en el momento del sorteo (lista sellada, sello en curso o un toque que espera). */
  momento: false,
  /** Las veces que esta pestaña soltó la cuenta del proveedor que tenía en memoria porque se salió en otra, sin red. */
  soltadas: 0,
  /** Las veces que la página le pidió a la billetera soltar la cuenta porque se salió en otra pestaña. */
  pedidosDeSoltar: 0,
  /** La sesión del kit de la cuenta que la página tiene en memoria, o null si no se sabe (el kit ya la soltó). */
  sesion: null as string | null,
  /** Las veces que Salir, sin la cuenta abierta en la página, le pidió a la billetera avisarle al proveedor de las sesiones borradas. */
  terminados: 0,
  /** La billetera está pagando, activando o sumando este navegador: no suelta nada hasta que termine. */
  ocupada: null as Promise<void> | null,
  /** Entrar con el proveedor no termina hasta que la prueba lo suelta. */
  entrando: null as Promise<void> | null,
  /** La red de la página. */
  red: "mainnet" as "mainnet" | "testnet",
  /**
   * Lo que la billetera del proveedor registra en `pollar-guardado.ts`, como la de verdad: suelta en el acto la cuenta abierta en
   * memoria y, con las sesiones borradas (la pestaña de Salir), la cierra por detrás. Sin cuenta abierta, nada. Sin ellas (otra
   * pestaña), no suelta una sesión que no se cerró, y si está ocupada dice cuándo termina.
   */
  soltar: (sesiones: readonly string[] = [], borradas: readonly unknown[] | null = null, como: { soloSiEsUna?: boolean } = {}): { cuenta: string | null; cierre: Promise<boolean> } | { termina: Promise<void> } | null => {
    const avisar = borradas !== null;
    if (!avisar) h.pedidosDeSoltar++;
    if (!h.abierta) return null;
    if ((!avisar || como.soloSiEsUna) && h.sesion !== null && !sesiones.includes(h.sesion)) return null;
    if (!avisar && h.ocupada) return { termina: h.ocupada };
    h.abierta = false;
    if (!avisar) {
      h.soltadas++;
      return { cuenta: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7", cierre: Promise.resolve(false) };
    }
    h.cierresDeLaGuardada++;
    h.cerrando = h.alCerrar();
    return { cuenta: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7", cierre: h.cerrando };
  },
  /** Si la página tiene abierta una de esas sesiones, con la misma regla que `soltar`: sin la sesión del kit a la vista, la que abrió. */
  tieneAbierta: (sesiones: readonly string[]): boolean => h.abierta && (h.sesion === null || sesiones.includes(h.sesion)),
}));

vi.mock("../ingreso/tecla", async (orig) => ({ ...(await orig<typeof import("../ingreso/tecla")>()), enElMomento: () => h.momento }));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    anchoringAvailable: true,
    get network() {
      return { ...o.network, name: h.red, contractId: "CREAL", networkPassphrase: MAIN };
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
  let sesiones = 0;
  const cuenta = {
    kind: "external",
    label: "Google",
    submitsItself: true,
    networkPassphrase: async () => MAIN,
    profile: () => ({ name: "Ana Flores", avatar: "", mail: "ana@example.org" }),
    hayMarca: () => localStorage.getItem(INTENCION) !== null,
    connect: async () => {
      // Como el kit: con su sesión guardada en el navegador, entrar la devuelve sin abrir la ventana de Google.
      if (localStorage.getItem(FILA_DEL_KIT) === null) h.ventanas++;
      if (h.entrando) {
        // El cliente ya está armado mientras la persona termina en Google.
        h.abierta = true;
        await h.entrando;
      }
      h.sesion = `s${++sesiones}`;
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: h.sesion }));
      localStorage.setItem(INTENCION, "google");
      h.abierta = true;
      return G;
    },
    restore: async () => {
      const fila = localStorage.getItem(FILA_DEL_KIT);
      if (fila === null || localStorage.getItem(INTENCION) === null) return null;
      h.abierta = true;
      h.sesion = (JSON.parse(fila) as { clientSessionId?: string }).clientSessionId ?? null;
      return G;
    },
    disconnect: async () => {
      h.cierres++;
      h.abierta = false;
      localStorage.removeItem(FILA_DEL_KIT);
      localStorage.removeItem(INTENCION);
    },
  };
  return {
    ...o,
    pollarWallet: cuenta,
    pollarConfigured: () => true,
    submitsItself: () => true,
    precargarSdk: () => undefined,
    cerrarSesionesBorradas: async () => {
      h.terminados++;
    },
  };
});
// Solo la billetera simulada se registra para soltar la cuenta y para decir si la tiene abierta: la de verdad, que se carga debajo de la
// simulada, no.
vi.mock("../stellar/pollar-guardado", async (orig) => {
  const o = await orig<typeof import("../stellar/pollar-guardado")>();
  return {
    ...o,
    alSoltarLaCuenta: (f: Parameters<typeof o.alSoltarLaCuenta>[0]) => (f === h.soltar ? o.alSoltarLaCuenta(f) : undefined),
    alMirarLaCuentaAbierta: (f: Parameters<typeof o.alMirarLaCuentaAbierta>[0]) => (f === h.tieneAbierta ? o.alMirarLaCuentaAbierta(f) : undefined),
  };
});
// Lo de `pollar-guardado.ts` viene sin recargar desde la primera prueba, y sus marcas también: así la página y él miran las mismas, como
// en el sitio, y la marca de esta pestaña no parece la de otra.
vi.mock("../stellar/pollar-ocupada", async (orig) => ({ ...(await orig<typeof import("../stellar/pollar-ocupada")>()) }));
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
  abrirLaVentana: (p: NonNullable<typeof h.puente>) => {
    h.puente = p;
  },
  retomar: (p: NonNullable<typeof h.puente>) => {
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

const sesionDe = (nombre: string, letra: string) => ({
  sesion: "tk1.Y2FyZ2E.bWFj",
  vence: Date.now() + 20 * 86_400_000,
  sujeto: letra.repeat(64),
  google: Date.now(),
  acepto: Date.now(),
  nombre,
  foto: "",
  correo: `${nombre.toLowerCase()}@example.org`,
});

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_TESTNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  h.activa = null;
  h.abierta = false;
  h.ventanas = 0;
  h.cierresDeLaGuardada = 0;
  h.cierres = 0;
  h.alCerrar = async () => false;
  h.cerrando = null;
  h.salidas = 0;
  h.puente = null;
  h.momento = false;
  h.soltadas = 0;
  h.pedidosDeSoltar = 0;
  h.sesion = null;
  h.terminados = 0;
  h.ocupada = null;
  h.entrando = null;
  h.red = "mainnet";
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div>' +
    '<button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
});

/** Lo que cada página de prueba deja oyendo en la ventana: se saca al terminar, así una página vieja no oye lo de la siguiente. */
const oyentes: Array<[string, EventListenerOrEventListenerObject]> = [];
/** Y en el documento: los avisos de página quieta de una página vieja harían que esa página cumpla lo de la siguiente. */
const oyentesDelDocumento: Array<[string, EventListenerOrEventListenerObject]> = [];
const agregarDeSiempre = EventTarget.prototype.addEventListener;
beforeEach(() => {
  const agregar = globalThis.addEventListener.bind(globalThis);
  vi.spyOn(globalThis, "addEventListener").mockImplementation(((tipo: string, oyente: EventListenerOrEventListenerObject, opciones?: boolean | AddEventListenerOptions) => {
    oyentes.push([tipo, oyente]);
    agregar(tipo, oyente, opciones);
  }) as typeof globalThis.addEventListener);
  // Desde el prototipo y sin espía, así una prueba que espía el documento por su cuenta sigue andando.
  EventTarget.prototype.addEventListener = function (this: EventTarget, tipo: string, oyente: EventListenerOrEventListenerObject | null, opciones?: boolean | AddEventListenerOptions) {
    if (this === document && oyente) oyentesDelDocumento.push([tipo, oyente]);
    agregarDeSiempre.call(this, tipo, oyente, opciones);
  };
});

afterEach(() => {
  for (const [tipo, oyente] of oyentes.splice(0)) globalThis.removeEventListener(tipo, oyente);
  for (const [tipo, oyente] of oyentesDelDocumento.splice(0)) document.removeEventListener(tipo, oyente);
  EventTarget.prototype.addEventListener = agregarDeSiempre;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const calma = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

async function cargar(): Promise<Ui> {
  const ui = await import("./wallet-ui");
  // La billetera simulada del proveedor ya bajada y registrada, como la de verdad. Bajarla antes también evita que la primera
  // importación desde la página, si corre sola esta prueba, traiga la de verdad.
  await import("../stellar/wallet-pollar");
  (await import("../stellar/pollar-guardado")).alSoltarLaCuenta(h.soltar);
  // Y dice si tiene abierta una de las sesiones de un Salir anotado, como la de verdad.
  const guardado = await import("../stellar/pollar-guardado");
  guardado.alMirarLaCuentaAbierta(h.tieneAbierta);
  ui.initWalletUI();
  await calma();
  return ui;
}

/**
 * Ana adentro con la sesión propia, y en el navegador la cuenta de Google del proveedor guardada, también abierta en la memoria de la
 * página (por ejemplo, la retomó para pagar un premio), y un pago en duda.
 */
async function conLasDos(): Promise<Ui> {
  localStorage.setItem(CLAVE_PROPIA, JSON.stringify(sesionDe("Ana", "a")));
  localStorage.setItem(INTENCION, "google");
  localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana" }));
  localStorage.setItem(PAGO_EN_DUDA, String(Math.floor(Date.now() / 1000) + 600));
  const ui = await cargar();
  expect(ui.currentSession()?.label).toBe("Tinkazo");
  // La billetera del proveedor de la página tiene la cuenta abierta.
  h.abierta = true;
  return ui;
}

/**
 * Lo que guarda la otra pestaña cuando se toca Salir de la sesión propia: borra lo del proveedor y la sesión propia, y anota qué
 * sesiones del kit se cerraron.
 */
function guardarQueSeSalio(): void {
  const fila = localStorage.getItem(FILA_DEL_KIT);
  const sesiones = fila === null ? [] : [(JSON.parse(fila) as { clientSessionId: string }).clientSessionId];
  for (const clave of [INTENCION, FILA_DEL_KIT, CLAVE_PROPIA]) localStorage.removeItem(clave);
  localStorage.setItem(SE_CERRO, JSON.stringify({ en: Date.now(), sesiones }));
}

/**
 * Lo que oye esta pestaña cuando en otra se toca Salir de la sesión propia: lo guardado del proveedor que se borra, la sesión propia
 * que se va y la hora del cierre.
 */
function seSalioEnOtraPestana(): void {
  guardarQueSeSalio();
  for (const clave of [INTENCION, FILA_DEL_KIT, CLAVE_PROPIA]) window.dispatchEvent(new StorageEvent("storage", { key: clave, newValue: null }));
  window.dispatchEvent(new StorageEvent("storage", { key: SE_CERRO, newValue: localStorage.getItem(SE_CERRO) }));
}

describe("Salir de la sesión propia cierra también la cuenta del proveedor guardada en el navegador", () => {
  it("con las dos guardadas, Salir deja las dos cerradas", async () => {
    const ui = await conLasDos();
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(h.salidas).toBe(1);
    expect(localStorage.getItem(CLAVE_PROPIA)).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(localStorage.getItem(INTENCION)).toBeNull();
    expect(h.abierta).toBe(false);
    expect(h.cierresDeLaGuardada).toBe(1);
  });

  it("quien toca Elegir mi cuenta de Google justo después tiene que entrar de nuevo, y la ventana se abre sin esperar el cierre de antes", async () => {
    const ui = await conLasDos();
    // El aviso al proveedor de la cuenta de Ana no termina nunca: entrar no lo espera.
    h.alCerrar = () => new Promise<boolean>(() => undefined);
    await ui.cerrarSesion();
    // Beto entra con su Google en la misma compu y toca Elegir mi cuenta de Google (la puerta de la tecla, `abrir-proveedor`).
    const beto = sesionDe("Beto", "b");
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(beto));
    h.puente?.ponerSesion(beto, true);
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(h.ventanas).toBe(1), { timeout: 1_000 });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 2_000 });
  });

  it("Salir borra lo guardado del proveedor en el acto, en las dos redes, sin esperar nada", async () => {
    const ui = await conLasDos();
    h.alCerrar = () => new Promise<boolean>(() => undefined);
    localStorage.setItem("pollar:huella:walletType", "internal");
    localStorage.setItem("pollar:otrared:session", "{}");
    localStorage.setItem("tinkazo.pollar.intent.testnet", "email");
    localStorage.setItem("tinkazo.session.kind.mainnet", "google");
    localStorage.setItem("tinkazo.session.kind.testnet", "google");
    await ui.cerrarSesion();
    expect(localStorage.getItem(INTENCION)).toBeNull();
    expect(localStorage.getItem("tinkazo.pollar.intent.testnet")).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(localStorage.getItem("pollar:huella:walletType")).toBeNull();
    expect(localStorage.getItem("pollar:otrared:session")).toBeNull();
    // Y la página no ofrece después una cuenta del proveedor que ya no está, en ninguna de las dos redes.
    expect(localStorage.getItem("tinkazo.session.kind.mainnet")).toBeNull();
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBeNull();
    expect(localStorage.getItem(PAGO_EN_DUDA)).not.toBeNull();
    // Ninguna marca queda esperando a que el cierre termine.
    expect(localStorage.getItem("tinkazo.pollar.cerrar")).toBeNull();
  });

  it("aunque este navegador se haya sumado a la cuenta en esta pestaña, la sesión guardada se borra en el acto", async () => {
    const ui = await conLasDos();
    h.alCerrar = () => new Promise<boolean>(() => undefined);
    sessionStorage.setItem("tinkazo.cl.inscrito", "1");
    await ui.cerrarSesion();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(localStorage.getItem(INTENCION)).toBeNull();
  });

  it("con setItem que falla y getItem que anda, Salir cierra igual la cuenta abierta en la página", async () => {
    const ui = await conLasDos();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("lleno", "QuotaExceededError");
    });
    await ui.cerrarSesion();
    expect(h.cierresDeLaGuardada).toBe(1);
    expect(h.abierta).toBe(false);
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(ui.currentSession()).toBeNull();
  });

  it("el tipo de sesión de otra billetera en la otra red no se toca", async () => {
    const ui = await conLasDos();
    localStorage.setItem("tinkazo.session.kind.testnet", "freighter");
    await ui.cerrarSesion();
    expect(h.cierresDeLaGuardada).toBe(1);
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBe("freighter");
  });

  it("si el aviso de que quedó el navegador llega en el momento del sorteo, espera a que la página quede quieta", async () => {
    const { t } = await import("../i18n");
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const ui = await conLasDos();
    let soltar: (dejo: boolean) => void = () => undefined;
    h.alCerrar = () => new Promise<boolean>((r) => (soltar = r));
    await ui.cerrarSesion();
    expect(h.cierresDeLaGuardada).toBe(1);
    // Mientras tanto se armó una lista y se selló, en el modo libre: empieza el momento del sorteo.
    h.momento = true;
    const oidos: string[] = [];
    const agregar = document.addEventListener.bind(document);
    const espia = vi.spyOn(document, "addEventListener").mockImplementation(((tipo: string, oyente: EventListenerOrEventListenerObject, opciones?: boolean | AddEventListenerOptions) => {
      oidos.push(tipo);
      agregar(tipo, oyente, opciones);
    }) as typeof document.addEventListener);
    try {
      soltar(true);
      // El aviso decidió esperar (se anotó para cuando la página quede quieta): recién ahí se mira que no salió.
      await vi.waitFor(() => expect(oidos).toContain(AVISO_QUIETA));
    } finally {
      espia.mockRestore();
    }
    expect(document.querySelector(".wallet-notice.bad")).toBeNull();
    h.momento = false;
    document.dispatchEvent(new Event(AVISO_QUIETA));
    await vi.waitFor(() => expect(document.querySelector(".wallet-notice.bad")?.textContent ?? "").toContain(t("clNoSeSacoCompu")));
  });

  it("la marca de un pago en duda sigue en el navegador", async () => {
    const ui = await conLasDos();
    const antes = localStorage.getItem(PAGO_EN_DUDA);
    await ui.cerrarSesion();
    expect(h.cierresDeLaGuardada).toBe(1);
    expect(localStorage.getItem(PAGO_EN_DUDA)).toBe(antes);
  });

  it("Salir no espera al proveedor: la página sale enseguida aunque el proveedor no conteste", async () => {
    const ui = await conLasDos();
    h.alCerrar = () => new Promise<boolean>(() => undefined);
    const salio = await Promise.race([ui.cerrarSesion().then(() => "salió"), new Promise((r) => setTimeout(() => r("colgada"), 1_000))]);
    expect(salio).toBe("salió");
    expect(ui.currentSession()).toBeNull();
    expect(h.cierresDeLaGuardada).toBe(1);
  });

  it("si el cierre no pudo sacar este navegador de la cuenta del proveedor, lo avisa", async () => {
    const { t } = await import("../i18n");
    const ui = await conLasDos();
    h.alCerrar = async () => true;
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(document.querySelector(".wallet-notice.bad")?.textContent ?? "").toContain(t("clNoSeSacoCompu")));
  });

  it("si alguien entró antes de que termine el cierre, el aviso no le aparece a esa persona", async () => {
    const ui = await conLasDos();
    let soltar: (dejo: boolean) => void = () => undefined;
    h.alCerrar = () => new Promise<boolean>((r) => (soltar = r));
    await ui.cerrarSesion();
    expect(h.cierresDeLaGuardada).toBe(1);
    const beto = sesionDe("Beto", "b");
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(beto));
    h.puente?.ponerSesion(beto, true);
    soltar(true);
    // Del cierre al aviso todo son promesas, sin temporizadores: terminado el cierre, un turno basta para que el aviso decida.
    await h.cerrando;
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelector(".wallet-notice.bad")).toBeNull();
  });

  it("después de Salir y recargar, la página no intenta retomar la cuenta del proveedor", async () => {
    const { saveSessionKind, loadSessionKind } = await import("../stellar/session-store");
    const ui = await conLasDos();
    saveSessionKind("google", "mainnet");
    await ui.cerrarSesion();
    // Salir lo borra en el acto.
    expect(loadSessionKind("mainnet")).toBeNull();
    vi.resetModules();
    const otra = await cargar();
    expect(otra.currentSession()).toBeNull();
    expect(h.ventanas).toBe(0);
    expect(h.abierta).toBe(false);
  });

  it("Salir con la cuenta del proveedor, sin la sesión propia, también la cierra en las dos redes y lo dice a las otras pestañas", async () => {
    // Entró por Más formas con la cuenta del proveedor, sin la sesión propia.
    const ui = await cargar();
    expect(ui.currentSession()).toBeNull();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    localStorage.setItem("pollar:otrared:session", "{}");
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(h.cierresDeLaGuardada).toBe(1);
    // La cuenta ya la soltó el cierre: no se cierra otra vez, que armaría un cliente sin sesión.
    expect(h.cierres).toBe(0);
    expect(h.soltadas).toBe(0);
    expect(localStorage.getItem("tinkazo.pollar.intent.testnet")).toBeNull();
    expect(localStorage.getItem("pollar:otrared:session")).toBeNull();
    expect(localStorage.getItem(SE_CERRO)).not.toBeNull();
  });

  it("desde la cuenta del proveedor retomada para pagar un premio, Salir la cierra en las dos redes y lo dice a las otras pestañas", async () => {
    const q = await import("./cuenta-que-paga");
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(sesionDe("Ana", "a")));
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana" }));
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    localStorage.setItem("pollar:otrared:session", "{}");
    const ui = await cargar();
    expect(await q.retomarLaQuePaga(() => true)).toBe(G);
    expect(ui.currentSession()?.address).toBe(G);
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(h.cierresDeLaGuardada).toBe(1);
    expect(h.cierres).toBe(0);
    expect(localStorage.getItem(CLAVE_PROPIA)).toBeNull();
    expect(localStorage.getItem("tinkazo.pollar.intent.testnet")).toBeNull();
    expect(localStorage.getItem("pollar:otrared:session")).toBeNull();
    expect(localStorage.getItem(SE_CERRO)).not.toBeNull();
  });

  it("Salir borra la marca del premio de esta pestaña y la de haber seguido por el proveedor, en las dos redes", async () => {
    const { marcarPremio, leerPremio } = await import("../campana/invitada");
    const ui = await conLasDos();
    marcarPremio(sessionStorage, Date.now(), G);
    localStorage.setItem("tinkazo.ingreso.por-el-proveedor.mainnet", "1");
    localStorage.setItem("tinkazo.ingreso.por-el-proveedor.testnet", "1");
    localStorage.setItem("tinkazo.ingreso.por-el-proveedor.cuenta.testnet", G);
    await ui.cerrarSesion();
    expect(leerPremio(sessionStorage, Date.now())).toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.mainnet")).toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.testnet")).toBeNull();
    expect(localStorage.getItem("tinkazo.ingreso.por-el-proveedor.cuenta.testnet")).toBeNull();
  });

  it("con la bandera apagada, Salir hace lo mismo que antes", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, "{}");
    localStorage.setItem("tinkazo.session.kind.mainnet", "google");
    localStorage.setItem("tinkazo.session.kind.testnet", "google");
    localStorage.setItem(PAGO_EN_DUDA, "9999999999");
    const ui = await cargar();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(h.cierres).toBe(1);
    expect(h.cierresDeLaGuardada).toBe(0);
    expect(h.salidas).toBe(0);
    expect(localStorage.getItem(PAGO_EN_DUDA)).toBe("9999999999");
    // Lo de la otra red queda como estaba.
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBe("google");
  });

  it("con la bandera en piloto y un navegador sin la marca del piloto, Salir hace lo mismo que antes", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, "{}");
    localStorage.setItem("tinkazo.session.kind.mainnet", "google");
    localStorage.setItem("tinkazo.session.kind.testnet", "google");
    const ui = await cargar();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(h.cierres).toBe(1);
    expect(h.cierresDeLaGuardada).toBe(0);
    expect(localStorage.getItem(SE_CERRO)).toBeNull();
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBe("google");
  });

  it("si otra pestaña está sorteando o pagando con la cuenta del proveedor, esta sale en el acto y lo guardado se cierra cuando termina", async () => {
    const { t } = await import("../i18n");
    const ui = await conLasDos();
    const OCUPADA = "tinkazo.pollar.ocupada.otra";
    localStorage.setItem(OCUPADA, String(Date.now()));
    await ui.cerrarSesion();
    // Esta pestaña ya salió: no queda ninguna cuenta con la que sellar o pagar.
    expect(ui.currentSession()).toBeNull();
    expect(h.salidas).toBe(1);
    expect(h.abierta).toBe(false);
    expect(h.cierres).toBe(0);
    // Lo guardado del proveedor queda mientras la otra pestaña lo usa, anotado para cerrar.
    expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
    expect(localStorage.getItem(SE_CERRO)).toBeNull();
    expect(JSON.parse(localStorage.getItem("tinkazo.pollar.salir-pendiente") ?? "{}").sesiones).toEqual(["de-ana"]);
    expect(document.querySelector(".wallet-notice")?.textContent).toBe(t("salirEsperaOtraPestana"));
    // La otra pestaña termina y borra su marca.
    localStorage.removeItem(OCUPADA);
    window.dispatchEvent(new StorageEvent("storage", { key: OCUPADA, newValue: null }));
    await vi.waitFor(() => expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull());
    expect(JSON.parse(localStorage.getItem(SE_CERRO) ?? "{}").sesiones).toEqual(["de-ana"]);
    expect(localStorage.getItem("tinkazo.pollar.salir-pendiente")).toBeNull();
    await vi.waitFor(() => expect(h.terminados).toBe(1));
    expect(document.querySelector(".wallet-notice")?.textContent ?? "").not.toBe(t("salirEsperaOtraPestana"));
  });

  it("si la pestaña de Salir se cierra mientras espera, la página que se abre después lo cumple", async () => {
    const ui = await conLasDos();
    const OCUPADA = "tinkazo.pollar.ocupada.otra";
    localStorage.setItem(OCUPADA, String(Date.now()));
    await ui.cerrarSesion();
    expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
    // Se cierra la pestaña de Salir, y la otra termina sin que nadie la oiga.
    for (const [tipo, oyente] of oyentes.splice(0)) globalThis.removeEventListener(tipo, oyente);
    for (const [tipo, oyente] of oyentesDelDocumento.splice(0)) document.removeEventListener(tipo, oyente);
    localStorage.removeItem(OCUPADA);
    vi.resetModules();
    h.abierta = false;
    document.body.innerHTML =
      '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div>' +
      '<button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
    const otra = await cargar();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(JSON.parse(localStorage.getItem(SE_CERRO) ?? "{}").sesiones).toEqual(["de-ana"]);
    expect(otra.currentSession()).toBeNull();
    expect(h.ventanas).toBe(0);
  });

  it("la marca de ocupada cubre el momento del sorteo de verdad: desde el toque de Sellar hasta que se sorteó", async () => {
    const { anotarSelloEnCurso, AVISO_QUIETA } = await import("../ingreso/tecla");
    const { app } = await import("../state");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    const marcas = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith("tinkazo.pollar.ocupada."));
    expect(marcas()).toEqual([]);
    try {
      // El toque de Sellar avisa el momento por su cuenta (`tecla.ts`).
      anotarSelloEnCurso(true);
      expect(marcas().length).toBeGreaterThan(0);
      app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
      anotarSelloEnCurso(false);
      // Sellada y todavía sin sortear: el sorteo va a usar la cuenta.
      document.dispatchEvent(new Event(AVISO_QUIETA));
      expect(marcas().length).toBeGreaterThan(0);
      // Con el resultado puesto, la lista sellada que queda en pantalla (la del proyector) ya no ocupa la pestaña.
      app.drawn = { winners: [0] } as unknown as typeof app.drawn;
      document.dispatchEvent(new Event(AVISO_QUIETA));
      expect(marcas()).toEqual([]);
    } finally {
      app.frozen = null;
      app.drawn = null;
    }
  });

  it("en Prueba, Salir cierra también la cuenta del proveedor de la red principal guardada en el navegador", async () => {
    h.red = "testnet";
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana-en-prueba" }));
    localStorage.setItem("pollar:principal:session", JSON.stringify({ clientSessionId: "de-ana" }));
    localStorage.setItem(INTENCION, "google");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(localStorage.getItem("pollar:principal:session")).toBeNull();
    expect(localStorage.getItem(INTENCION)).toBeNull();
    expect(JSON.parse(localStorage.getItem(SE_CERRO) ?? "{}").sesiones).toContain("de-ana");
  });

  it("si el aviso de que quedó el navegador llega con la lista sellada en pantalla, espera a la lista siguiente", async () => {
    const { t } = await import("../i18n");
    const { app } = await import("../state");
    const ui = await conLasDos();
    let soltar: (dejo: boolean) => void = () => undefined;
    h.alCerrar = () => new Promise<boolean>((r) => (soltar = r));
    await ui.cerrarSesion();
    // Reloj falso desde acá: la página mira cada medio segundo, y la prueba avanza varias de esas vueltas sin esperar de verdad.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      // La lista se selló sin que el ingreso propio se haya bajado: el momento no lo dice por sí solo, la lista sellada sí.
      app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
      soltar(true);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(document.querySelector(".wallet-notice.bad")).toBeNull();
      app.frozen = null;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(document.querySelector(".wallet-notice.bad")?.textContent ?? "").toContain(t("clNoSeSacoCompu"));
    } finally {
      app.frozen = null;
      vi.useRealTimers();
    }
  });

  it("si la cuenta del proveedor ya la soltó el cierre, una marca vieja de la billetera no muestra el aviso", async () => {
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    // Un Salir anterior de esta misma página no pudo sacar este navegador y la marca quedó prendida.
    const { pollarWallet } = await import("../stellar/wallet-pollar");
    (pollarWallet as unknown as { ultimoCierreDejoNavegador: boolean }).ultimoCierreDejoNavegador = true;
    await ui.cerrarSesion();
    await h.cerrando;
    await calma();
    expect(h.cierresDeLaGuardada).toBe(1);
    expect(document.querySelector(".wallet-notice.bad")).toBeNull();
  });

  it("sin la cuenta del proveedor abierta en la página, Salir le avisa igual al proveedor por detrás de las sesiones que borró", async () => {
    await conLasDos();
    h.abierta = false;
    const ui = await import("./wallet-ui");
    await ui.cerrarSesion();
    expect(h.cierresDeLaGuardada).toBe(0);
    await vi.waitFor(() => expect(h.terminados).toBe(1));
  });

  it("sin nada guardado del proveedor no baja nada", async () => {
    const ui = await cargar();
    await ui.cerrarSesion();
    await calma();
    expect(h.terminados).toBe(0);
  });

  it("Salir no copia la sesión borrada a ningún otro lugar del navegador", async () => {
    const ui = await conLasDos();
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana", token: { accessToken: "token-de-ana" } }));
    h.alCerrar = () => new Promise<boolean>(() => undefined);
    await ui.cerrarSesion();
    const todo = Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i) ?? "") ?? "").join("\n");
    expect(todo).not.toContain("token-de-ana");
    expect(localStorage.getItem(POR_CERRAR)).toBeNull();
  });
});

describe("entrar con otra cuenta no es Salir", () => {
  it("cierra solo la cuenta que está adentro: lo demás del proveedor, la marca del premio y las otras pestañas quedan", async () => {
    const { marcarPremio, leerPremio } = await import("../campana/invitada");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    marcarPremio(sessionStorage, Date.now());
    localStorage.setItem("tinkazo.pollar.intent.testnet", "google");
    localStorage.setItem("pollar:otrared:session", JSON.stringify({ clientSessionId: "de-ana-en-prueba" }));
    localStorage.setItem("tinkazo.session.kind.testnet", "google");
    await ui.cerrarSesion({ paraCambiar: true });
    expect(ui.currentSession()).toBeNull();
    expect(h.cierres).toBe(1);
    expect(h.cierresDeLaGuardada).toBe(0);
    expect(leerPremio(sessionStorage, Date.now())).not.toBeNull();
    expect(localStorage.getItem("tinkazo.pollar.intent.testnet")).toBe("google");
    expect(localStorage.getItem("pollar:otrared:session")).not.toBeNull();
    expect(localStorage.getItem("tinkazo.session.kind.testnet")).toBe("google");
    expect(localStorage.getItem(SE_CERRO)).toBeNull();
  });
});

describe("Salir en otra pestaña", () => {
  it("con la sesión propia en esta: suelta también la cuenta del proveedor que tenía abierta en memoria, sin red", async () => {
    const ui = await conLasDos();
    seSalioEnOtraPestana();
    await vi.waitFor(() => expect(h.soltadas).toBe(1));
    expect(h.cierresDeLaGuardada).toBe(0);
    expect(ui.currentSession()).toBeNull();
  });

  it("con la cuenta del proveedor en esta, sin la sesión propia: la suelta y se pinta sin cuenta", async () => {
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    seSalioEnOtraPestana();
    await vi.waitFor(() => expect(h.soltadas).toBe(1));
    expect(h.cierresDeLaGuardada).toBe(0);
    expect(ui.currentSession()).toBeNull();
    expect(document.querySelector(".cuenta-chip")?.textContent ?? "").not.toContain("Ana");
  });

  it("en el momento del sorteo, espera a que la página quede quieta para soltarla", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    h.momento = true;
    seSalioEnOtraPestana();
    await calma();
    expect(h.soltadas).toBe(0);
    expect(ui.currentSession()?.address).toBe(G);
    h.momento = false;
    document.dispatchEvent(new Event(AVISO_QUIETA));
    await vi.waitFor(() => expect(h.soltadas).toBe(1));
    expect(ui.currentSession()).toBeNull();
  });

  it("con la cuenta retomada para pagar un premio: la suelta y deja de contarla como retomada", async () => {
    const q = await import("./cuenta-que-paga");
    localStorage.setItem(CLAVE_PROPIA, JSON.stringify(sesionDe("Ana", "a")));
    localStorage.setItem(INTENCION, "google");
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana" }));
    const ui = await cargar();
    expect(await q.retomarLaQuePaga(() => true)).toBe(G);
    expect(ui.currentSession()?.address).toBe(G);
    expect(q.esLaRetomadaParaPagar(G)).toBe(true);
    seSalioEnOtraPestana();
    await vi.waitFor(() => expect(h.soltadas).toBe(1));
    expect(ui.currentSession()).toBeNull();
    expect(q.esLaRetomadaParaPagar(G)).toBe(false);
  });

  it("si esta pestaña está pagando, activando o sumando el navegador, espera a que termine para soltarla", async () => {
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    let terminar: () => void = () => undefined;
    h.ocupada = new Promise<void>((r) => (terminar = r));
    seSalioEnOtraPestana();
    await calma();
    expect(h.soltadas).toBe(0);
    expect(ui.currentSession()?.address).toBe(G);
    h.ocupada = null;
    terminar();
    await vi.waitFor(() => expect(h.soltadas).toBe(1));
    expect(ui.currentSession()).toBeNull();
  });

  it("si esta pestaña está entrando, no le suelta el cliente en medio, y la cuenta que entra queda", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const ui = await cargar();
    let terminar: () => void = () => undefined;
    h.entrando = new Promise<void>((r) => (terminar = r));
    const entrada = ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(h.abierta).toBe(true));
    // El kit ya tiene una sesión guardada, la que se cierra en la otra pestaña.
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana" }));
    h.sesion = "de-ana";
    seSalioEnOtraPestana();
    await calma();
    expect(h.pedidosDeSoltar).toBe(0);
    expect(h.abierta).toBe(true);
    terminar();
    await entrada;
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    document.dispatchEvent(new Event(AVISO_QUIETA));
    await calma();
    expect(h.soltadas).toBe(0);
    expect(ui.currentSession()?.address).toBe(G);
  });

  it("si esta pestaña estaba entrando y la entrada termina sin aviso de página quieta, vuelve a mirar y suelta la cuenta", async () => {
    const ui = await cargar();
    let cortar: (e: Error) => void = () => undefined;
    h.entrando = new Promise<void>((_, r) => (cortar = r));
    const entrada = ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(h.abierta).toBe(true));
    // El kit ya tiene una sesión guardada, la que se cierra en la otra pestaña.
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana" }));
    h.sesion = "de-ana";
    seSalioEnOtraPestana();
    await calma();
    expect(h.pedidosDeSoltar).toBe(0);
    // La entrada se corta (Cancelar): deja de estar entrando, sin ningún aviso de la página.
    cortar(new Error("account-wait-cancelled"));
    await entrada;
    await vi.waitFor(() => expect(h.soltadas).toBe(1), { timeout: 3_000 });
  });

  it("una pestaña que vuelve después de estar congelada mira si se salió mientras tanto, y suelta la cuenta", async () => {
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    // Mientras estaba congelada (Atrás desde otra página) se tocó Salir en otra pestaña: no oyó nada.
    guardarQueSeSalio();
    window.dispatchEvent(new Event("pageshow"));
    await vi.waitFor(() => expect(h.soltadas).toBe(1));
    expect(ui.currentSession()).toBeNull();
  });

  it("y lo mismo al volver a la pestaña", async () => {
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    guardarQueSeSalio();
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    try {
      // Como el navegador: el aviso sale del documento y sube a la ventana.
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
      await vi.waitFor(() => expect(h.soltadas).toBe(1));
      expect(ui.currentSession()).toBeNull();
    } finally {
      Reflect.deleteProperty(document, "visibilityState");
    }
  });

  it("si la sesión que abrió no es una de las que se cerraron, volver a la pestaña no cambia nada", async () => {
    localStorage.setItem(SE_CERRO, JSON.stringify({ en: Date.now() - 60_000, sesiones: ["vieja"] }));
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    window.dispatchEvent(new Event("pageshow"));
    await calma();
    expect(h.soltadas).toBe(0);
    expect(ui.currentSession()?.address).toBe(G);
  });

  it("si en esta pestaña no hay ninguna cuenta del proveedor abierta, no cambia nada", async () => {
    const ui = await cargar();
    seSalioEnOtraPestana();
    await calma();
    expect(h.soltadas).toBe(0);
    expect(ui.currentSession()).toBeNull();
  });

  it("sin ninguna cuenta del proveedor abierta y con una lista sellada, no queda nada esperando a la lista siguiente", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { app } = await import("../state");
    await cargar();
    try {
      // En el navegador había una sesión del kit, que esta página nunca abrió.
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-ana" }));
      app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
      seSalioEnOtraPestana();
      await calma();
      app.frozen = null;
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await calma();
      // No había nada que soltar: no se esperó ni se le pidió nada a la billetera.
      expect(h.pedidosDeSoltar).toBe(0);
    } finally {
      app.frozen = null;
    }
  });

  it("con el resultado ya cerrado en pantalla, suelta la cuenta enseguida, sin esperar a la lista siguiente", async () => {
    const { app } = await import("../state");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    try {
      // La lista sellada sigue en pantalla con su resultado, y el ingreso cuenta eso como el momento del sorteo.
      app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
      app.drawn = { winners: [0] } as unknown as typeof app.drawn;
      h.momento = true;
      seSalioEnOtraPestana();
      await vi.waitFor(() => expect(h.soltadas).toBe(1));
      expect(ui.currentSession()).toBeNull();
    } finally {
      app.frozen = null;
      app.drawn = null;
    }
  });

  it("al volver con Atrás, si la sesión propia se cerró en otra pestaña sin que esta lo oyera, sale también", async () => {
    const ui = await conLasDos();
    // Mientras estaba guardada por el navegador, en otra pestaña se tocó Salir: no oyó nada.
    localStorage.removeItem(CLAVE_PROPIA);
    const vuelta = new Event("pageshow");
    Object.defineProperty(vuelta, "persisted", { value: true });
    window.dispatchEvent(vuelta);
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
    await vi.waitFor(() => expect(h.salidas).toBe(1));
  });

  it("y al volver a la pestaña", async () => {
    const ui = await conLasDos();
    localStorage.removeItem(CLAVE_PROPIA);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    try {
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
      await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
      await vi.waitFor(() => expect(h.salidas).toBe(1));
    } finally {
      Reflect.deleteProperty(document, "visibilityState");
    }
  });

  it("al volver con Atrás, con la sesión propia todavía guardada, no cambia nada", async () => {
    const ui = await conLasDos();
    const vuelta = new Event("pageshow");
    Object.defineProperty(vuelta, "persisted", { value: true });
    window.dispatchEvent(vuelta);
    await calma();
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    expect(h.salidas).toBe(0);
  });
});

describe("Salir con otra pestaña ocupada mientras esta también usa la cuenta", () => {
  it("si esta pestaña está pagando con esa cuenta, la suelta cuando termina el pago", async () => {
    const ui = await conLasDos();
    localStorage.setItem("tinkazo.pollar.ocupada.otra", String(Date.now()));
    let terminar: () => void = () => undefined;
    h.ocupada = new Promise<void>((r) => (terminar = r));
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    // El pago de esta pestaña sigue con la cuenta.
    expect(h.abierta).toBe(true);
    h.ocupada = null;
    terminar();
    await vi.waitFor(() => expect(h.abierta).toBe(false));
    expect(h.soltadas).toBe(1);
    // La otra pestaña sigue ocupada: lo guardado queda anotado, y se cierra cuando termina.
    expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
    localStorage.removeItem("tinkazo.pollar.ocupada.otra");
    window.dispatchEvent(new StorageEvent("storage", { key: "tinkazo.pollar.ocupada.otra", newValue: null }));
    await vi.waitFor(() => expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull());
    expect(localStorage.getItem("tinkazo.pollar.salir-pendiente")).toBeNull();
  });
});

describe("la marca de la pestaña que sortea", () => {
  it("con la lista sellada solo espera, y cuando arranca el sorteo dice en el acto que está usando la cuenta", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { marcarEnMarcha, soltarLaMarcha } = await import("./sorteo-en-marcha");
    const { app } = await import("../state");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    const valores = (): Array<string | null> => Object.keys(localStorage).filter((k) => k.startsWith("tinkazo.pollar.ocupada.")).map((k) => localStorage.getItem(k));
    const sello = {};
    try {
      app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
      document.dispatchEvent(new Event(AVISO_QUIETA));
      expect(valores()).toHaveLength(1);
      expect(valores()[0]?.startsWith("reposo:")).toBe(true);
      marcarEnMarcha(sello);
      expect(valores()).toHaveLength(1);
      expect(valores()[0]?.startsWith("reposo:")).toBe(false);
    } finally {
      soltarLaMarcha(sello);
      app.frozen = null;
      document.dispatchEvent(new Event(AVISO_QUIETA));
    }
  });
});

describe("un Salir anotado que se cumple en esta pestaña", () => {
  const PENDIENTE = "tinkazo.pollar.salir-pendiente";

  it("con el show del resultado en pantalla y la cuenta abierta en esta página, espera a que se cierre el show para cerrarla", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { app } = await import("../state");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    try {
      // El sorteo de esta pestaña ya tiene resultado y su show sigue en pantalla, y en otra se tocó Salir mientras corría.
      app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
      app.drawn = { winners: [0] } as unknown as typeof app.drawn;
      document.body.setAttribute("data-show", "");
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await calma();
      // Nada cambia mientras corre el show: ni la cuenta de la página ni lo guardado.
      expect(h.abierta).toBe(true);
      expect(h.cierresDeLaGuardada).toBe(0);
      expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
      expect(ui.currentSession()?.address).toBe(G);
      // El show se cierra y queda el resultado: la página está quieta, y ahí se cierra todo junto.
      document.body.removeAttribute("data-show");
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await vi.waitFor(() => expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull());
      expect(h.cierresDeLaGuardada).toBe(1);
      await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
      expect(localStorage.getItem(PENDIENTE)).toBeNull();
    } finally {
      app.frozen = null;
      app.drawn = null;
      document.body.removeAttribute("data-show");
    }
  });

  it("con una tercera pestaña ocupada, esta suelta la cuenta y se pinta sin ella, y lo guardado queda para la ocupada", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const OCUPADA = "tinkazo.pollar.ocupada.otra";
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    localStorage.setItem(OCUPADA, String(Date.now()));
    localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
    // Lo que oye del almacén se prueba en `pollar-salir-pendiente.test.ts`: acá ese oyente es el de la primera prueba, que ya se sacó.
    document.dispatchEvent(new Event(AVISO_QUIETA));
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
    expect(h.abierta).toBe(false);
    expect(h.soltadas).toBe(1);
    expect(h.cierres + h.cierresDeLaGuardada).toBe(0);
    expect(document.querySelector(".cuenta-chip")?.textContent ?? "").not.toContain("Ana");
    expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
    // La ocupada termina: se cumple, y no queda nada esperando.
    localStorage.removeItem(OCUPADA);
    window.dispatchEvent(new StorageEvent("storage", { key: OCUPADA, newValue: null }));
    await vi.waitFor(() => expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull());
    expect(localStorage.getItem(PENDIENTE)).toBeNull();
  });

  /** Ana selló una lista con la cuenta del proveedor en esta pestaña y nadie la sortea. Adelanta el reloj con `pasan`. */
  async function conUnaListaSellada(): Promise<{ ui: Ui; pasan: (ms: number) => void; soltarla: () => void }> {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { app } = await import("../state");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    h.momento = true;
    document.dispatchEvent(new Event(AVISO_QUIETA));
    const deVerdad = Date.now.bind(Date);
    let corrido = 0;
    vi.spyOn(Date, "now").mockImplementation(() => deVerdad() + corrido);
    return {
      ui,
      pasan: (ms) => {
        corrido += ms;
        document.dispatchEvent(new Event(AVISO_QUIETA));
      },
      soltarla: () => {
        app.frozen = null;
        h.momento = false;
        document.dispatchEvent(new Event(AVISO_QUIETA));
      },
    };
  }

  it("con una lista sellada que nadie sortea, a los 15 minutos suelta la cuenta, la página se pinta sin ella y la lista sigue sellada", async () => {
    const { app } = await import("../state");
    const { ui, pasan, soltarla } = await conUnaListaSellada();
    try {
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      pasan(14 * 60_000);
      await calma();
      expect(ui.currentSession()?.address).toBe(G);
      expect(h.abierta).toBe(true);
      expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
      const avisos = (): string[] => [...document.querySelectorAll(".wallet-notice")].map((n) => n.textContent ?? "");
      const deAntes = avisos();
      const { cumplirElSalirCuandoSePueda } = await import("../stellar/pollar-guardado");
      pasan(60_000);
      void cumplirElSalirCuandoSePueda();
      await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
      expect(h.abierta).toBe(false);
      expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
      expect(localStorage.getItem(PENDIENTE)).toBeNull();
      expect(document.querySelector(".cuenta-chip")?.textContent ?? "").not.toContain("Ana");
      // Nada más cambia: la lista sigue sellada, sin avisos nuevos ni ventanas (el de haber entrado puede seguir a la vista).
      expect(app.frozen?.names).toEqual(["Ana", "Beto"]);
      expect(avisos().filter((a) => !deAntes.includes(a))).toEqual([]);
      expect(h.ventanas).toBe(1);
    } finally {
      soltarla();
    }
  });

  it("y si otra pestaña ya cerró esa sesión, tampoco la deja a la vista más de 15 minutos", async () => {
    const { ui, pasan, soltarla } = await conUnaListaSellada();
    try {
      seSalioEnOtraPestana();
      await calma();
      // La lista recién sellada: nada cambia en la pantalla.
      expect(ui.currentSession()?.address).toBe(G);
      pasan(15 * 60_000);
      await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
      expect(h.soltadas).toBe(1);
    } finally {
      soltarla();
    }
  });

  it("entrar con el proveedor mientras espera lo dice, con una frase y sin ventana", async () => {
    const { t } = await import("../i18n");
    const ui = await cargar();
    const { pollarWallet } = await import("../stellar/wallet-pollar");
    const cuenta = pollarWallet as unknown as { connect: () => Promise<string> };
    const antes = cuenta.connect;
    cuenta.connect = async () => {
      throw new Error("salir-pendiente");
    };
    try {
      await ui.entrar({ soloGoogle: true });
      await vi.waitFor(() => expect(document.querySelector(".wallet-notice")?.textContent ?? "").toContain(t("entrarEsperaUnSalir")));
      expect(ui.currentSession()).toBeNull();
      expect(h.ventanas).toBe(0);
    } finally {
      cuenta.connect = antes;
    }
  });
});
