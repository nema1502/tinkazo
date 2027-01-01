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
  // Un aviso que se va solo a los cuatro segundos no queda esperando después de la última prueba.
  document.querySelectorAll(".wallet-notice").forEach((e) => e.remove());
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
  // La página baja Mis sorteos por su cuenta, sin que nadie la espere: si la última prueba termina antes, la corrida falla al cerrarse.
  await import("./history");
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

  it("lo que quedó a medio escribir se va al salir, y para entrar con otra cuenta se queda", async () => {
    const ui = await conLasDos();
    const campo = document.createElement("input");
    campo.id = "mundo-nombre";
    document.body.append(campo);
    const dejar = (): void => {
      campo.value = "Ana Var";
      sessionStorage.setItem("tinkazo.mundo-nombre", "Ana Var");
      sessionStorage.setItem("tinkazo.mundo-premio-nombre", "Un ter");
    };
    const queda = (): (string | null)[] => [campo.value, sessionStorage.getItem("tinkazo.mundo-nombre"), sessionStorage.getItem("tinkazo.mundo-premio-nombre")];
    dejar();
    await ui.cerrarSesion({ paraCambiar: true });
    expect(queda()).toEqual(["Ana Var", "Ana Var", "Un ter"]);
    const oido = vi.fn();
    campo.addEventListener("input", oido);
    const saliendo = ui.cerrarSesion();
    // En el acto: lo demás de salir puede esperar a la red.
    expect(queda()).toEqual(["", null, null]);
    expect(oido).toHaveBeenCalledTimes(1);
    await saliendo;
    campo.remove();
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

  it("si la otra lo cumple y conserva la cuenta para su sorteo sellado, la línea de esta pestaña sigue hasta que la suelta", async () => {
    const { t } = await import("../i18n");
    const { APARTE, EN_REPOSO, LATIDO_MS } = await import("../stellar/pollar-ocupada");
    const { SALIR_PENDIENTE } = await import("../stellar/pollar-guardado");
    const ui = await conLasDos();
    const OCUPADA = "tinkazo.pollar.ocupada.otra";
    const linea = (): string => document.querySelector(".wallet-notice")?.textContent ?? "";
    localStorage.setItem(OCUPADA, EN_REPOSO + String(Date.now()));
    await ui.cerrarSesion();
    expect(linea()).toBe(t("salirEsperaOtraPestana"));
    // El latido de la línea se corre a mano: lo demás sigue con su reloj.
    const latidos: Array<() => void> = [];
    const deSiempre = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void, ms?: number) => {
      if (ms !== LATIDO_MS) return deSiempre(f, ms);
      latidos.push(f);
      return 0;
    }) as unknown as typeof setTimeout);
    // A los 15 minutos la otra aparta la cuenta, borra lo guardado y el Salir queda cumplido.
    localStorage.setItem(OCUPADA, `${APARTE}${Date.now()}:de-ana`);
    localStorage.removeItem(FILA_DEL_KIT);
    localStorage.removeItem(SALIR_PENDIENTE);
    window.dispatchEvent(new StorageEvent("storage", { key: SALIR_PENDIENTE, newValue: null }));
    await vi.waitFor(() => expect(latidos).toHaveLength(1));
    expect(linea()).toBe(t("salirEsperaOtraPestana"));
    latidos.splice(0)[0]?.();
    expect(linea()).toBe(t("salirEsperaOtraPestana"));
    // Termina su sorteo y la suelta.
    localStorage.removeItem(OCUPADA);
    latidos.splice(0)[0]?.();
    expect(linea()).toBe("");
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

  it("si se sale mientras baja lo que mira los fondos, no se pregunta por la cuenta de nadie ni queda ningún error suelto", async () => {
    h.red = "testnet";
    const ui = await cargar(), sueltos: unknown[] = [], anotar = (e: unknown): void => void sueltos.push(e);
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    process.on("unhandledRejection", anotar);
    try {
      // Sellar pidió ayuda con los fondos, y en el mismo momento se tocó Salir.
      document.dispatchEvent(new Event("tinkazo:sin-fondos"));
      await ui.cerrarSesion();
      expect(ui.currentSession()).toBeNull();
      await calma();
    } finally {
      process.off("unhandledRejection", anotar);
    }
    expect(sueltos).toEqual([]);
    expect(document.getElementById("fund-box")?.style.display).toBe("none");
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

describe("el sorteo de quien sale, en una compu compartida (#773)", () => {
  const NOCHE = "tinkazo.mundo.noche";
  /** Con la cuenta del proveedor adentro y su sorteo guardado en la pestaña. Devuelve lo que se avisó. */
  async function conSuSorteo(guardado: boolean): Promise<{ ui: Awaited<ReturnType<typeof cargar>>; avisos: unknown[] }> {
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    sessionStorage.setItem(NOCHE, JSON.stringify({ red: "mainnet", cuenta: G, pila: [], ahora: { sello: { names: ["Ana", "Nora"], numWinners: 1, raffleId: "7" }, firma: "f", drawn: { revelados: 1, guardado } } }));
    const avisos: unknown[] = [];
    document.addEventListener("tinkazo:salio", (e) => avisos.push((e as CustomEvent).detail));
    return { ui, avisos };
  }

  it("Salir lo borra si ya terminó, y avisa a la pantalla para que lo suelte", async () => {
    const { ui, avisos } = await conSuSorteo(true);
    await ui.cerrarSesion();
    expect(avisos).toEqual([G]);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("Nora");
  });

  it("si falta guardarlo, espera aparte a su cuenta", async () => {
    const { ui } = await conSuSorteo(false);
    await ui.cerrarSesion();
    expect(sessionStorage.getItem(NOCHE)).toBeNull();
    expect(sessionStorage.getItem(`${NOCHE}.mainnet.${G}`)).toContain("Nora");
  });

  it("entrar con otra cuenta no lo toca", async () => {
    const { ui, avisos } = await conSuSorteo(true);
    await ui.cerrarSesion({ paraCambiar: true });
    expect(avisos).toEqual([]);
    expect(sessionStorage.getItem(NOCHE)).toContain("Nora");
  });

  it("si se salió en otra pestaña, tampoco queda en esta", async () => {
    const { avisos } = await conSuSorteo(true);
    seSalioEnOtraPestana();
    await vi.waitFor(() => expect(avisos).toEqual([G]));
    expect(sessionStorage.getItem(NOCHE)).toBeNull();
  });

  it("si en la página del celular solo quisieron entrar con otra cuenta, la herramienta se queda sin la cuenta pero no suelta el sorteo", async () => {
    const guardado = await import("../stellar/pollar-guardado");
    const OCUPADA = "tinkazo.pollar.ocupada.otra";
    const { ui, avisos } = await conSuSorteo(true);
    localStorage.setItem(OCUPADA, String(Date.now()));
    guardado.anotarSalirPendiente(true);
    localStorage.removeItem(OCUPADA);
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    document.dispatchEvent(new Event(AVISO_QUIETA));
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(avisos).toEqual([]);
    expect(sessionStorage.getItem(NOCHE)).toContain("Nora");
  });

  it("y tampoco si lo cumplió la otra pestaña y esta se entera después", async () => {
    const { ui, avisos } = await conSuSorteo(true);
    localStorage.setItem(SE_CERRO, JSON.stringify({ en: Date.now(), sesiones: [h.sesion], cambio: [h.sesion] }));
    window.dispatchEvent(new StorageEvent("storage", { key: SE_CERRO, newValue: localStorage.getItem(SE_CERRO) }));
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
    expect(avisos).toEqual([]);
    expect(sessionStorage.getItem(NOCHE)).toContain("Nora");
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

describe("entrar con otra cuenta mientras otra pestaña usa la cuenta", () => {
  it("no cierra la sesión guardada, dice qué hacer, y al terminar deja entrar con otra", async () => {
    const { t } = await import("../i18n");
    const ui = await conLasDos();
    void h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G));
    await calma();
    const OCUPADA = "tinkazo.pollar.ocupada.otra";
    localStorage.setItem(OCUPADA, String(Date.now()));
    // Se sabe en el acto, con la misma regla: quien tiene una ventana abierta no espera a la red para cerrarla.
    expect(ui.otraPestanaFrenaElCambio()).toBe(true);
    await expect(ui.cerrarSesion({ paraCambiar: true })).rejects.toThrow("salir-pendiente");
    expect(ui.currentSession()?.address).toBe(G);
    expect(h.cierres).toBe(0);
    expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
    expect(document.querySelector(".wallet-notice p")?.textContent).toBe(t("cambiarEsperaOtraPestana"));
    expect(document.querySelector(".wallet-notice")?.getAttribute("role")).toBe("alert");
    localStorage.removeItem(OCUPADA);
    window.dispatchEvent(new StorageEvent("storage", { key: OCUPADA, newValue: null }));
    expect(ui.otraPestanaFrenaElCambio()).toBe(false);
    await ui.cerrarSesion({ paraCambiar: true });
    expect(ui.currentSession()?.address).not.toBe(G);
    expect(h.cierres).toBe(1);
    // El aviso ya cumplió: no queda encima de la ventana de entrar.
    expect(document.querySelector(".wallet-notice")?.textContent ?? "").not.toContain(t("cambiarEsperaOtraPestana"));
  });

  it("tocar otra vez con la otra pestaña todavía ocupada lo vuelve a decir, en un solo aviso", async () => {
    const { t } = await import("../i18n");
    const ui = await conLasDos();
    void h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G));
    await calma();
    // Una lista sellada sin sortear también cuenta.
    localStorage.setItem("tinkazo.pollar.ocupada.otra", `reposo:${Date.now()}`);
    for (let i = 0; i < 2; i++) {
      await expect(ui.cerrarSesion({ paraCambiar: true })).rejects.toThrow("salir-pendiente");
      expect([...document.querySelectorAll(".wallet-notice p")].map((p) => p.textContent)).toEqual([t("cambiarEsperaOtraPestana")]);
    }
  });

  it.each(["tinkazo:momento", "tinkazo:en-marcha"])("si sigue con su cuenta y empieza un sorteo, el aviso se va: no queda encima (%s)", async (empieza) => {
    const ui = await conLasDos();
    void h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G));
    await calma();
    localStorage.setItem("tinkazo.pollar.ocupada.otra", String(Date.now()));
    await expect(ui.cerrarSesion({ paraCambiar: true })).rejects.toThrow("salir-pendiente");
    expect(document.querySelector(".wallet-notice")).not.toBeNull();
    document.dispatchEvent(new Event(empieza));
    expect(document.querySelector(".wallet-notice")).toBeNull();
  });

  it("con la sesión propia en la página no frena: no se borra nada de lo que usa la otra pestaña", async () => {
    const ui = await conLasDos();
    localStorage.setItem("tinkazo.pollar.ocupada.otra", String(Date.now()));
    await ui.cerrarSesion({ paraCambiar: true });
    expect(ui.currentSession()).toBeNull();
    expect(document.querySelector(".wallet-notice")).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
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

  it.each(["en otra pestaña ya se cerró", "todavía espera"])("con premios de a uno, entre uno y el que sigue conserva la cuenta y el sorteo: el Salir %s", async (como) => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { app } = await import("../state");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    const avisos: unknown[] = [];
    document.addEventListener("tinkazo:salio", (e) => avisos.push((e as CustomEvent).detail));
    try {
      app.frozen = { names: ["Ana", "Beto", "Nora"] } as unknown as typeof app.frozen;
      app.drawn = { winners: [0, 1], revelados: 1 } as unknown as typeof app.drawn;
      h.momento = true;
      if (como === "todavía espera") (await import("../stellar/pollar-guardado")).anotarSalirPendiente();
      else seSalioEnOtraPestana();
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await calma();
      expect(ui.currentSession()?.address).toBe(G);
      expect(avisos).toEqual([]);
      // Se mostró el último: ahora sí.
      app.drawn = { winners: [0, 1], revelados: 2 } as unknown as typeof app.drawn;
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
      expect(avisos).toEqual([G]);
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

  /** Si alguien está mirando esta pestaña. */
  const mirada = (si: boolean): void => void Object.defineProperty(document, "visibilityState", { value: si ? "visible" : "hidden", configurable: true });
  afterEach(() => mirada(true));

  /** Ana selló una lista con la cuenta del proveedor en esta pestaña y nadie la sortea. Adelanta el reloj con `pasan`. */
  async function conUnaListaSellada(aLaVista = false): Promise<{ ui: Ui; pasan: (ms: number, callado?: boolean) => void; soltarla: () => void }> {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { app } = await import("../state");
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    h.momento = true;
    // Salir se toca en otra pestaña: a esta, casi siempre, en ese momento no la mira nadie.
    mirada(aLaVista);
    document.dispatchEvent(new Event(AVISO_QUIETA));
    const deVerdad = Date.now.bind(Date);
    let corrido = 0;
    vi.spyOn(Date, "now").mockImplementation(() => deVerdad() + corrido);
    return {
      ui,
      // `callado`: pasa el tiempo y nada de la página avisa.
      pasan: (ms, callado = false) => {
        corrido += ms;
        if (!callado) document.dispatchEvent(new Event(AVISO_QUIETA));
      },
      soltarla: () => {
        app.frozen = null;
        h.momento = false;
        document.dispatchEvent(new Event(AVISO_QUIETA));
      },
    };
  }

  /** Pasan los 15 minutos del Salir anotado con alguien que usa esta pestaña: la toca a los 10. */
  const pasanConUso = (pasan: (ms: number) => void): void => {
    pasan(600_000);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    pasan(300_000);
  };

  it("si entra otra persona después del cambio en el celular, no ve ni abre la cuenta de la lista sellada", async () => {
    const g = await import("../stellar/pollar-guardado");
    const { ui, pasan, soltarla } = await conUnaListaSellada();
    try {
      g.anotarSalirPendiente(true);
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      pasanConUso(pasan);
      await g.cumplirElSalirCuandoSePueda();
      expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
      expect(document.querySelector(".cuenta-chip")?.textContent).toContain("Ana");
      const nueva = JSON.stringify({ clientSessionId: "de-beto" });
      localStorage.setItem(FILA_DEL_KIT, nueva);
      window.dispatchEvent(new StorageEvent("storage", { key: FILA_DEL_KIT, newValue: nueva }));
      expect(document.querySelector<HTMLElement>(".cuenta-chip")?.dataset.estado).toBe("cerrada");
      mirada(true);
      window.dispatchEvent(new Event("pageshow"));
      await import("./account");
      const chip = document.querySelector<HTMLElement>(".cuenta-chip");
      chip?.click();
      await calma();
      expect(ui.currentSession()?.address).toBe(G);
      expect(document.querySelector(".acct-body")).toBeNull();
      expect(chip?.dataset.estado).toBe("cerrada");
      expect(chip?.outerHTML).not.toContain("Ana");
      expect(chip?.outerHTML).not.toContain(G);
      expect(localStorage.getItem(FILA_DEL_KIT)).toBe(nueva);
    } finally {
      soltarla();
    }
  });

  /** Ana tocó Usar otra cuenta en la página del celular, y a los 15 minutos lo guardado de su cuenta se cerró. Su lista sigue sellada acá. */
  async function trasUsarOtraCuenta(): Promise<Awaited<ReturnType<typeof conUnaListaSellada>> & { g: typeof import("../stellar/pollar-guardado") }> {
    const g = await import("../stellar/pollar-guardado");
    const armado = await conUnaListaSellada();
    localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: h.sesion, userId: "ana" }));
    g.anotarSalirPendiente(true);
    window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
    pasanConUso(armado.pasan);
    await g.cumplirElSalirCuandoSePueda();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    expect(chip()?.textContent).toContain("Ana");
    return { ...armado, g };
  }
  const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
  /** Quien está ahora no ve de quién era la cuenta, ni su saldo, ni la puede abrir. El sorteo sellado la sigue teniendo. */
  async function nadaDeAna(ui: Ui): Promise<void> {
    const { laCuentaYaSalio } = await import("./cuenta-tapada");
    expect(chip()?.dataset.estado).toBe("cerrada");
    await import("./account");
    chip()?.click();
    await calma();
    expect(document.querySelector(".acct-body")).toBeNull();
    for (const id of ["wallet-box", "fund-box", "sec-history"]) {
      expect(document.getElementById(id)?.outerHTML).not.toContain("Ana");
      expect(document.getElementById(id)?.outerHTML).not.toContain(G);
    }
    expect(laCuentaYaSalio()).toBe(true);
    expect(ui.currentSession()?.address).toBe(G);
  }

  it.each([
    ["en la red de la página", CLAVE_PROPIA],
    ["en la otra red", CLAVE_PROPIA.replace("mainnet", "testnet")],
  ])("si la otra persona entra con la sesión propia de Tinkazo %s, tampoco ve ni abre la cuenta de antes", async (_donde, clave) => {
    const { ui, soltarla } = await trasUsarOtraCuenta();
    try {
      const beto = JSON.stringify(sesionDe("Beto", "b"));
      localStorage.setItem(clave, beto);
      window.dispatchEvent(new StorageEvent("storage", { key: clave, newValue: beto }));
      await nadaDeAna(ui);
      expect(localStorage.getItem(clave)).toBe(beto);
    } finally {
      soltarla();
    }
  });

  it.each(["pageshow", "visibilitychange"])("si entró con la sesión propia mientras esta pestaña dormía, lo ve al volver del segundo plano (%s)", async (aviso) => {
    const { ui, soltarla } = await trasUsarOtraCuenta();
    try {
      localStorage.setItem(CLAVE_PROPIA, JSON.stringify(sesionDe("Beto", "b")));
      mirada(true);
      window.dispatchEvent(new Event(aviso));
      await nadaDeAna(ui);
    } finally {
      soltarla();
    }
  });

  it("si la otra persona entró y también cambió de cuenta mientras esta pestaña dormía, la de antes ya no se muestra", async () => {
    const { ui, soltarla, g } = await trasUsarOtraCuenta();
    try {
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-beto" }));
      g.cerrarElProveedorDeEsteNavegador(["de-beto"], false, ["de-beto"]);
      expect(g.haySesionDelKitGuardada()).toBe(false);
      mirada(true);
      window.dispatchEvent(new Event("pageshow"));
      await nadaDeAna(ui);
    } finally {
      soltarla();
    }
  });

  it.each([
    ["ana", "la misma persona: la cuenta sigue a la vista, con su lista sellada", false],
    ["beto", "otra persona: la cuenta se tapa", true],
    [undefined, "no se sabe quién: la cuenta se tapa", true],
  ])("si después del cambio entra %s en otra pestaña, es %s", async (userId, _que, seTapa) => {
    const { ui, soltarla } = await trasUsarOtraCuenta();
    try {
      const nueva = JSON.stringify({ clientSessionId: "la-nueva", userId });
      localStorage.setItem(FILA_DEL_KIT, nueva);
      window.dispatchEvent(new StorageEvent("storage", { key: FILA_DEL_KIT, newValue: nueva }));
      await calma();
      if (seTapa) return await nadaDeAna(ui);
      expect(chip()?.dataset.estado).not.toBe("cerrada");
      expect(chip()?.textContent).toContain("Ana");
    } finally {
      soltarla();
    }
  });

  /** Alguien toca Salir en otra pestaña, que no tiene abierta la cuenta de esta. `quien`: de quién es la sesión guardada, si hay una. */
  function salenEnOtra(g: typeof import("../stellar/pollar-guardado"), quien: string | null): void {
    if (quien) localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: `otra-de-${quien}`, userId: quien }));
    h.abierta = false;
    g.cerrarElProveedorDeEsteNavegador();
    h.abierta = true;
    window.dispatchEvent(new StorageEvent("storage", { key: SE_CERRO, newValue: localStorage.getItem(SE_CERRO) }));
  }

  it.each([
    ["la misma persona, que había vuelto a entrar", "ana", [G]],
    ["otra persona", "beto", []],
    ["alguien sin la cuenta del proveedor, que no se sabe quién es", null, []],
  ])("si después del cambio toca Salir %s, la cabecera no muestra la cuenta de la lista sellada, y su sorteo se va al terminar solo si salió ella", async (_quien, quien, seVan) => {
    const { ui, soltarla, g } = await trasUsarOtraCuenta();
    const salio: unknown[] = [];
    const anotar = (e: Event): void => void salio.push((e as CustomEvent).detail);
    document.addEventListener("tinkazo:salio", anotar);
    try {
      try {
        salenEnOtra(g, quien);
        await nadaDeAna(ui);
      } finally {
        soltarla();
      }
      await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
      expect(salio).toEqual(seVan);
    } finally {
      document.removeEventListener("tinkazo:salio", anotar);
    }
  });

  it.each(["entre un premio y el siguiente", "con la espera del número en la página"])("si otra persona entra %s, la cabecera no cambia ni se cierra nada hasta que la lista queda quieta", async (cuando) => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { app } = await import("../state");
    const { roundAt } = await import("../protocol/quicknet-hora");
    const { soltarla } = await trasUsarOtraCuenta();
    const quieta = app.frozen;
    try {
      if (cuando.startsWith("entre")) app.drawn = { winners: ["Ana", "Beto"], revelados: 1 } as unknown as typeof app.drawn;
      else app.frozen = { ...quieta, round: roundAt(Math.floor(Date.now() / 1000) + 60) } as unknown as typeof app.frozen;
      const deAntes = chip()?.outerHTML, nueva = JSON.stringify({ clientSessionId: "de-beto" });
      const panel = document.createElement("div");
      panel.className = "acct-body";
      document.body.append(panel);
      localStorage.setItem(FILA_DEL_KIT, nueva);
      window.dispatchEvent(new StorageEvent("storage", { key: FILA_DEL_KIT, newValue: nueva }));
      await calma();
      expect(chip()?.outerHTML).toBe(deAntes);
      const cerrar = vi.spyOn(await import("./account"), "closeAccount");
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await calma();
      expect(cerrar).not.toHaveBeenCalled();
      panel.remove();
      app.drawn = null;
      app.frozen = quieta;
      document.dispatchEvent(new Event(AVISO_QUIETA));
      expect(chip()?.dataset.estado).toBe("cerrada");
    } finally {
      app.drawn = null;
      document.querySelector(".acct-body")?.remove();
      soltarla();
    }
  });

  it("su propia sesión de la otra red no cuenta como otra persona: la cuenta sigue a la vista", async () => {
    const otraRed = "pollar:otrared:session";
    localStorage.setItem(otraRed, JSON.stringify({ clientSessionId: "de-ana-en-prueba" }));
    const g = await import("../stellar/pollar-guardado");
    const { pasan, soltarla } = await conUnaListaSellada();
    try {
      g.anotarSalirPendiente(true);
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      expect(chip()?.textContent).toContain("Ana");
      pasanConUso(pasan);
      await g.cumplirElSalirCuandoSePueda();
      expect(localStorage.getItem(otraRed)).toBeNull();
      window.dispatchEvent(new Event("pageshow"));
      expect(chip()?.textContent).toContain("Ana");
    } finally {
      soltarla();
    }
  });

  it("Usar otra cuenta en el celular no tapa la cuenta de la lista sellada, ni mientras espera ni al cerrar lo guardado", async () => {
    const guardado = await import("../stellar/pollar-guardado");
    const { laCuentaYaSalio } = await import("./cuenta-tapada");
    const { ui, pasan, soltarla } = await conUnaListaSellada();
    const comprobar = (): void => {
      // Solo se conserva para terminar la lista, nunca para empezar algo nuevo.
      expect(laCuentaYaSalio()).toBe(true);
      expect(document.querySelector(".cuenta-chip")?.textContent).toContain("Ana");
      expect(ui.currentSession()?.address).toBe(G);
    };
    try {
      guardado.anotarSalirPendiente(true);
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      comprobar();
      pasanConUso(pasan);
      await guardado.cumplirElSalirCuandoSePueda();
      expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
      window.dispatchEvent(new Event("pageshow"));
      comprobar();
    } finally {
      soltarla();
    }
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
  });

  /** En la página del celular tocaron Usar otra cuenta, y esta pestaña lo oye. */
  const usanOtraCuenta = async (oye = true): Promise<void> => {
    (await import("../stellar/pollar-guardado")).anotarSalirPendiente(true);
    if (oye) window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
  };

  it.each([true, false])("tras Usar otra cuenta, si en 15 minutos nadie toca la lista sellada, la cabecera deja de mostrar de quién era, sin que nada avise (a la vista: %s)", async (aLaVista) => {
    const { ui, pasan, soltarla } = await conUnaListaSellada(aLaVista);
    try {
      await usanOtraCuenta();
      pasan(14 * 60_000);
      expect(chip()?.textContent).toContain("Ana");
      pasan(60_000, true);
      await vi.waitFor(() => expect(chip()?.dataset.estado).toBe("cerrada"), { timeout: 5_000 });
      expect(chip()?.outerHTML).not.toContain("Ana");
      expect(chip()?.outerHTML).not.toContain(G);
      expect(ui.currentSession()?.address).toBe(G);
    } finally {
      soltarla();
    }
  });

  it.each([
    [5 * 60_000, "dentro"],
    [3 * 3_600_000, "cerrada"],
  ])("si la pestaña dormía cuando usaron otra cuenta y vuelven a los %i ms de la última vez que la tocaron, queda %s", async (ms, estado) => {
    const { pasan, soltarla } = await conUnaListaSellada(true);
    try {
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      await usanOtraCuenta(false);
      pasan(ms, true);
      window.dispatchEvent(new Event("pageshow"));
      expect(chip()?.dataset.estado).toBe(estado);
    } finally {
      soltarla();
    }
  });

  it("un Salir de verdad que llega después del cambio, sin nadie mirando, tapa la cuenta en el acto", async () => {
    const { soltarla } = await conUnaListaSellada();
    try {
      await usanOtraCuenta();
      expect(chip()?.textContent).toContain("Ana");
      (await import("../stellar/pollar-guardado")).anotarSalirPendiente();
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      expect(chip()?.dataset.estado).toBe("cerrada");
    } finally {
      soltarla();
    }
  });

  it("si otra persona entra en pleno sorteo, la cabecera no cambia hasta que termina", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { marcarEnMarcha, soltarLaMarcha } = await import("./sorteo-en-marcha");
    const { soltarla } = await trasUsarOtraCuenta();
    const sello = {};
    try {
      marcarEnMarcha(sello);
      const deAntes = chip()?.outerHTML, nueva = JSON.stringify({ clientSessionId: "de-beto" });
      localStorage.setItem(FILA_DEL_KIT, nueva);
      window.dispatchEvent(new StorageEvent("storage", { key: FILA_DEL_KIT, newValue: nueva }));
      await calma();
      expect(chip()?.outerHTML).toBe(deAntes);
      // Tampoco la abre quien la toque.
      await import("./account");
      chip()?.click();
      await calma();
      expect(document.querySelector(".acct-body")).toBeNull();
      expect(chip()?.dataset.estado).toBe("dentro");
      soltarLaMarcha(sello);
      document.dispatchEvent(new Event(AVISO_QUIETA));
      expect(chip()?.dataset.estado).toBe("cerrada");
    } finally {
      soltarLaMarcha(sello);
      soltarla();
    }
  });

  it("con el sorteo terminado y por guardar, Usar otra cuenta se dice en la tecla de la lista nueva, antes del toque", async () => {
    const { esperaGuardarse, yaNoEsperaGuardarse } = await import("./grabacion-en-curso");
    const { pintarLaTeclaCerrada } = await import("./tecla-cerrada");
    const { app } = await import("../state");
    const { ui, soltarla } = await conUnaListaSellada(true);
    const tecla = document.createElement("button");
    tecla.textContent = "Sellar";
    document.body.append(tecla);
    try {
      esperaGuardarse(7n);
      await usanOtraCuenta();
      // La lista siguiente se está armando: nada sellado, y la cuenta se conserva para guardar lo de antes.
      app.frozen = null;
      h.momento = false;
      document.dispatchEvent(new Event((await import("../ingreso/tecla")).AVISO_QUIETA));
      expect(ui.currentSession()?.address).toBe(G);
      expect(chip()?.dataset.estado).toBe("cerrada");
      pintarLaTeclaCerrada(tecla, G, "es");
      expect(tecla.textContent).not.toBe("Sellar");
      expect(tecla.dataset.momento).toBe("cerrada");
    } finally {
      tecla.remove();
      yaNoEsperaGuardarse(7n);
      soltarla();
    }
  });

  it("un Salir real prevalece sobre Usar otra cuenta en el celular con la lista sellada", async () => {
    const guardado = await import("../stellar/pollar-guardado");
    const { soltarla } = await conUnaListaSellada();
    try {
      guardado.anotarSalirPendiente(true);
      guardado.anotarSalirPendiente();
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      expect(document.querySelector<HTMLElement>(".cuenta-chip")?.dataset.estado).toBe("cerrada");
    } finally {
      soltarla();
    }
  });

  it("con una lista sellada, la cabecera dice que la cuenta sigue sin cerrar, sin de quién es ni cómo abrirla, y el sorteo sigue con esa cuenta", async () => {
    const { t } = await import("../i18n");
    const { app } = await import("../state");
    const { ui, pasan, soltarla } = await conUnaListaSellada();
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    try {
      expect(chip()?.textContent).toContain("Ana");
      const panel = chip();
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      expect(chip()?.dataset.estado).toBe("cerrada");
      expect(chip()?.querySelector(".cc-t")?.textContent).toBe(t("cuentaSinCerrar"));
      expect(chip()?.querySelector(".cc-corta")?.textContent).toBe(t("cuentaSinCerrarCorta"));
      // El resto de la página se entera también: cuántos le quedan y Sumar sorteos se van, y con esa cuenta no se empieza nada nuevo.
      const tapa = await import("./cuenta-tapada");
      expect(tapa.laCuentaEstaTapada()).toBe(true);
      expect(tapa.laCuentaYaSalio()).toBe(true);
      expect(t("cuentaSinCerrar")).not.toBe(t("cuentaSalio"));
      expect(chip()?.matches("button, a")).toBe(false);
      expect(document.getElementById("wallet-box")?.innerHTML).not.toContain(G);
      // Un botón de antes tampoco abre el panel, con el panel ya bajado: no alcanza con que tarde.
      await import("./account");
      panel?.click();
      await calma();
      expect(document.querySelector(".acct-body")).toBeNull();
      const avisos = (): string[] => [...document.querySelectorAll(".wallet-notice")].map((n) => n.textContent ?? "");
      const deAntes = avisos();
      // A los 15 minutos se borra lo guardado, y ese sorteo conserva su cuenta: se guarda con la que lo selló.
      pasan(15 * 60_000);
      void (await import("../stellar/pollar-guardado")).cumplirElSalirCuandoSePueda();
      await vi.waitFor(() => expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull());
      pasan(60 * 60_000);
      await calma();
      expect(localStorage.getItem(PENDIENTE)).toBeNull();
      expect(ui.currentSession()?.address).toBe(G);
      expect(ui.canAnchor()).toBe(true);
      expect(h.abierta).toBe(true);
      expect(chip()?.dataset.estado).toBe("cerrada");
      // La pantalla no cambia: la lista sigue sellada, sin avisos nuevos ni ventanas.
      expect(app.frozen?.names).toEqual(["Ana", "Beto"]);
      expect(avisos().filter((a) => !deAntes.includes(a))).toEqual([]);
      expect(h.ventanas).toBe(1);
    } finally {
      soltarla();
    }
    // Con el sorteo terminado, la suelta y ofrece Entrar.
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
    expect(h.abierta).toBe(false);
    expect(chip()?.dataset.estado).toBe("fuera");
    const { laCuentaEstaTapada, laCuentaYaSalio } = await import("./cuenta-tapada");
    expect(laCuentaEstaTapada()).toBe(false);
    expect(laCuentaYaSalio()).toBe(false);
  });

  it("en el momento del sorteo la cabecera no cambia, ni al repintarse: recién cuando se cierra el resultado", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { marcarEnMarcha, soltarLaMarcha } = await import("./sorteo-en-marcha");
    const { app } = await import("../state");
    const { ui, soltarla } = await conUnaListaSellada();
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    const sello = {};
    try {
      marcarEnMarcha(sello);
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      const deAntes = chip()?.textContent;
      expect(deAntes).toContain("Ana");
      // El show corre, y algo de la página vuelve a pintar la cabecera.
      app.drawn = { winners: [0] } as unknown as typeof app.drawn;
      document.body.setAttribute("data-show", "");
      soltarLaMarcha(sello);
      ui.initWalletUI();
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await calma();
      expect(chip()?.textContent).toBe(deAntes);
      expect(chip()?.dataset.estado).toBe("dentro");
      // Ya se sabe que esa persona salió, pero en la pantalla no se tapa nada todavía.
      const { laCuentaEstaTapada, laCuentaYaSalio } = await import("./cuenta-tapada");
      expect(laCuentaEstaTapada()).toBe(false);
      expect(laCuentaYaSalio()).toBe(true);
    } finally {
      soltarLaMarcha(sello);
      app.drawn = null;
      document.body.removeAttribute("data-show");
      soltarla();
    }
    await vi.waitFor(() => expect(chip()?.dataset.estado).toBe("fuera"), { timeout: 5_000 });
  });

  it("con la lista sellada a la vista de alguien, mirar otra ventana un rato no cambia la cabecera. Sin tocarla 15 minutos sí, y ya no vuelve atrás", async () => {
    const { marcarEnMarcha, soltarLaMarcha } = await import("./sorteo-en-marcha");
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { pasan, soltarla } = await conUnaListaSellada(true);
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    const sello = {};
    try {
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      expect(chip()?.dataset.estado).toBe("dentro");
      // Mira otra ventana y vuelve a sortear: delante suyo no cambió nada.
      mirada(false);
      window.dispatchEvent(new Event("visibilitychange"));
      pasan(60_000);
      mirada(true);
      window.dispatchEvent(new Event("visibilitychange"));
      expect(chip()?.dataset.estado).toBe("dentro");
      mirada(false);
      window.dispatchEvent(new Event("visibilitychange"));
      pasan(15 * 60_000);
      expect(chip()?.dataset.estado).toBe("cerrada");
      // Vuelven a mirarla y sortean: el nombre de quien salió no reaparece.
      mirada(true);
      window.dispatchEvent(new Event("visibilitychange"));
      marcarEnMarcha(sello);
      document.dispatchEvent(new Event(AVISO_QUIETA));
      expect(chip()?.dataset.estado).toBe("cerrada");
    } finally {
      soltarLaMarcha(sello);
      soltarla();
    }
  });

  it("si la lista sellada queda a la vista y en 15 minutos nadie toca nada, la cabecera deja de mostrar de quién era la cuenta", async () => {
    const { pasan, soltarla } = await conUnaListaSellada(true);
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    try {
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      pasan(14 * 60_000);
      expect(chip()?.dataset.estado).toBe("dentro");
      pasan(60_000);
      expect(chip()?.dataset.estado).toBe("cerrada");
      expect(chip()?.textContent).not.toContain("Ana");
      // Y ya no vuelve atrás porque alguien la toque.
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      pasan(1);
      expect(chip()?.dataset.estado).toBe("cerrada");
    } finally {
      soltarla();
    }
    await vi.waitFor(() => expect(chip()?.dataset.estado).toBe("fuera"));
  });

  it("con la lista sellada a la vista de alguien que la usa, tampoco cambia sola a los 15 minutos, cuando el Salir se cumple", async () => {
    const { ui, pasan, soltarla } = await conUnaListaSellada(true);
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    try {
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      pasan(10 * 60_000);
      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      pasan(5 * 60_000);
      void (await import("../stellar/pollar-guardado")).cumplirElSalirCuandoSePueda();
      await vi.waitFor(() => expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull());
      window.dispatchEvent(new StorageEvent("storage", { key: SE_CERRO, newValue: localStorage.getItem(SE_CERRO) }));
      ui.initWalletUI();
      await calma();
      expect(chip()?.dataset.estado).toBe("dentro");
      expect(chip()?.textContent).toContain("Ana");
    } finally {
      soltarla();
    }
    await vi.waitFor(() => expect(chip()?.dataset.estado).toBe("fuera"));
  });

  it("tocar la cuenta en pleno sorteo no cambia la cabecera ni abre nada", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const { marcarEnMarcha, soltarLaMarcha } = await import("./sorteo-en-marcha");
    const { soltarla } = await conUnaListaSellada(true);
    await import("./account");
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    const sello = {};
    try {
      marcarEnMarcha(sello);
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      const deAntes = chip()?.textContent;
      chip()?.click();
      document.dispatchEvent(new Event(AVISO_QUIETA));
      await calma();
      expect(chip()?.dataset.estado).toBe("dentro");
      expect(chip()?.textContent).toBe(deAntes);
      expect(document.querySelector(".acct-body")).toBeNull();
    } finally {
      soltarLaMarcha(sello);
      soltarla();
    }
  });

  it("si tocan la cuenta antes de que la cabecera cambie, ese toque lo dice y no abre el panel", async () => {
    const { soltarla } = await conUnaListaSellada(true);
    await import("./account");
    try {
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      document.querySelector<HTMLElement>(".cuenta-chip")?.click();
      await calma();
      expect(document.querySelector<HTMLElement>(".cuenta-chip")?.dataset.estado).toBe("cerrada");
      expect(document.querySelector(".acct-body")).toBeNull();
    } finally {
      soltarla();
    }
  });

  it("una pestaña que dormía con su lista sellada y no se enteró del Salir ya no muestra de quién era la cuenta cuando vuelven a ella", async () => {
    const { soltarla } = await conUnaListaSellada(true);
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    try {
      // El Salir se anotó sin que esta pestaña lo oyera: se entera al volver.
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      expect(chip()?.dataset.estado).toBe("dentro");
      window.dispatchEvent(new Event("visibilitychange"));
      expect(chip()?.dataset.estado).toBe("cerrada");
      expect(chip()?.textContent).not.toContain("Ana");
    } finally {
      soltarla();
    }
  });

  it("si vuelven a la pestaña en pleno sorteo, la cabecera no cambia", async () => {
    const { marcarEnMarcha, soltarLaMarcha } = await import("./sorteo-en-marcha");
    const { soltarla } = await conUnaListaSellada(true);
    const sello = {};
    try {
      marcarEnMarcha(sello);
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new Event("visibilitychange"));
      expect(document.querySelector<HTMLElement>(".cuenta-chip")?.dataset.estado).toBe("dentro");
    } finally {
      soltarLaMarcha(sello);
      soltarla();
    }
  });

  it("tocar un botón de Mis sorteos o Sumar sorteos con la cuenta todavía a la vista no la usa: dice qué hacer, y la cabecera se tapa", async () => {
    const { t } = await import("../i18n");
    const { tocaronLaCuentaQueSalio } = await import("./cuenta-tapada");
    const { soltarla } = await conUnaListaSellada(true);
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    const aviso = (): string => document.querySelector(".wallet-notice")?.textContent ?? "";
    let bajadas = 0;
    const csv = document.createElement("button");
    csv.addEventListener("click", () => void bajadas++);
    // Ver el comprobante solo abre una página: no usa la cuenta.
    let vistos = 0;
    const comprobante = document.createElement("a");
    comprobante.addEventListener("click", () => void vistos++);
    document.getElementById("sec-history")?.append(csv, comprobante);
    try {
      // Sin ningún Salir, los botones hacen lo de siempre y nada avisa.
      csv.click();
      expect(bajadas).toBe(1);
      expect(tocaronLaCuentaQueSalio()).toBe(false);
      expect(aviso()).not.toBe(t("cuentaCerradaEnOtra"));
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      expect(chip()?.dataset.estado).toBe("dentro");
      comprobante.click();
      expect(vistos).toBe(1);
      expect(chip()?.dataset.estado).toBe("dentro");
      csv.click();
      expect(bajadas).toBe(1);
      expect(aviso()).toBe(t("cuentaCerradaEnOtra"));
      expect(chip()?.dataset.estado).toBe("cerrada");
      // Sumar sorteos pregunta por acá (`cuenta-lista-flujo.ts`), y contesta lo mismo.
      document.querySelector(".wallet-notice")?.remove();
      expect(tocaronLaCuentaQueSalio()).toBe(true);
      expect(aviso()).toBe(t("cuentaCerradaEnOtra"));
    } finally {
      document.querySelector(".wallet-notice")?.remove();
      soltarla();
    }
  });

  it.each(["data-compartir", "data-evento", "data-evento-compartir", "data-compartir-enlace", "data-amigo-mandar", "data-amigo-copiar"])(
    "mandar o copiar un enlace de Mis sorteos (%s) no usa la cuenta: anda igual, sin aviso y sin que la cabecera cambie",
    async (atributo) => {
      const { t } = await import("../i18n");
      const { soltarla } = await conUnaListaSellada(true);
      let mandados = 0;
      const mandar = document.createElement("button");
      mandar.setAttribute(atributo, "0");
      mandar.append(document.createElement("span"));
      mandar.addEventListener("click", () => void mandados++);
      document.getElementById("sec-history")?.append(mandar);
      try {
        localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
        mandar.querySelector("span")?.click();
        expect(mandados).toBe(1);
        expect(document.querySelector(".wallet-notice")?.textContent ?? "").not.toBe(t("cuentaCerradaEnOtra"));
        expect(document.querySelector<HTMLElement>(".cuenta-chip")?.dataset.estado).toBe("dentro");
      } finally {
        soltarla();
      }
    },
  );

  it("el panel de la cuenta abierto se cierra, pero no mientras se la está usando", async () => {
    const { mirarSiEstaOcupada } = await import("../stellar/pollar-ocupada");
    const { soltarla } = await conUnaListaSellada();
    let pagando = true;
    mirarSiEstaOcupada(() => pagando);
    try {
      document.querySelector<HTMLElement>(".cuenta-chip")?.click();
      await vi.waitFor(() => expect(document.querySelector(".acct-body")).not.toBeNull(), { timeout: 10_000 });
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      window.dispatchEvent(new StorageEvent("storage", { key: PENDIENTE, newValue: localStorage.getItem(PENDIENTE) }));
      await calma();
      expect(document.querySelector(".acct-body")).not.toBeNull();
      pagando = false;
      await vi.waitFor(() => expect(document.querySelector(".acct-body")).toBeNull(), { timeout: 10_000 });
    } finally {
      pagando = false;
      soltarla();
    }
  });

  it("con el resultado cerrado, conserva la cuenta entre un reintento y otro hasta que el sorteo queda guardado, también pasados los 15 minutos", async () => {
    const { esperaGuardarse, yaNoEsperaGuardarse } = await import("./grabacion-en-curso");
    const { app } = await import("../state");
    const { ui, pasan, soltarla } = await conUnaListaSellada();
    const marcas = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith("tinkazo.pollar.ocupada.")).map((k) => localStorage.getItem(k) ?? "");
    try {
      app.drawn = { winners: [0] } as unknown as typeof app.drawn;
      // El primer intento de guardarlo empezó y no pudo: no hay ninguna firma en curso, y falta el siguiente.
      esperaGuardarse(7n);
      expect(marcas()).toEqual([expect.stringMatching(/^reposo:/)]);
      localStorage.setItem(PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: [h.sesion] }));
      const guardado = await import("../stellar/pollar-guardado");
      void guardado.cumplirElSalirCuandoSePueda();
      pasan(60_000);
      await calma();
      expect(h.abierta).toBe(true);
      expect(ui.currentSession()?.address).toBe(G);
      expect(localStorage.getItem(FILA_DEL_KIT)).not.toBeNull();
      // A los 15 minutos del Salir se borra lo guardado, así otra persona puede entrar, y el reintento sigue con la cuenta en memoria.
      pasan(13 * 60_000);
      esperaGuardarse(7n);
      pasan(60_000);
      void guardado.cumplirElSalirCuandoSePueda();
      await vi.waitFor(() => expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull());
      await calma();
      expect(h.abierta).toBe(true);
      expect(ui.currentSession()?.address).toBe(G);
      yaNoEsperaGuardarse(7n);
      await vi.waitFor(() => expect(ui.currentSession()).toBeNull(), { timeout: 5_000 });
      expect(h.abierta).toBe(false);
    } finally {
      yaNoEsperaGuardarse(7n);
      app.drawn = null;
      soltarla();
    }
  });

  it("si otra pestaña ya cerró esa sesión, también la conserva hasta que el sorteo queda guardado", async () => {
    const { esperaGuardarse, yaNoEsperaGuardarse } = await import("./grabacion-en-curso");
    const { app } = await import("../state");
    const { ui, soltarla } = await conUnaListaSellada();
    try {
      app.drawn = { winners: [0] } as unknown as typeof app.drawn;
      esperaGuardarse(7n);
      seSalioEnOtraPestana();
      await calma();
      expect(h.soltadas).toBe(0);
      expect(ui.currentSession()?.address).toBe(G);
      yaNoEsperaGuardarse(7n);
      await vi.waitFor(() => expect(h.soltadas).toBe(1), { timeout: 5_000 });
      expect(ui.currentSession()).toBeNull();
    } finally {
      yaNoEsperaGuardarse(7n);
      app.drawn = null;
      soltarla();
    }
  });

  it("con la página quieta, el panel de la cuenta abierto se cierra cuando la cuenta sale", async () => {
    const ui = await cargar();
    await ui.entrar({ soloGoogle: true });
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G), { timeout: 5_000 });
    document.querySelector<HTMLElement>(".cuenta-chip")?.click();
    await vi.waitFor(() => expect(document.querySelector(".acct-body")).not.toBeNull(), { timeout: 10_000 });
    // La página dormía cuando se tocó Salir: se entera al volver, y suelta la cuenta en el acto.
    guardarQueSeSalio();
    window.dispatchEvent(new Event("pageshow"));
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
    await vi.waitFor(() => expect(document.querySelector(".acct-body")).toBeNull());
  });

  it("si otra pestaña ya cerró esa sesión, la lista sellada tampoco la deja a la vista, y se sortea con ella", async () => {
    const { ui, soltarla } = await conUnaListaSellada();
    try {
      seSalioEnOtraPestana();
      await calma();
      expect(document.querySelector<HTMLElement>(".cuenta-chip")?.dataset.estado).toBe("cerrada");
      expect(ui.currentSession()?.address).toBe(G);
      expect(h.soltadas).toBe(0);
    } finally {
      soltarla();
    }
    await vi.waitFor(() => expect(ui.currentSession()).toBeNull());
    expect(h.soltadas).toBe(1);
  });

  describe("con la sesión propia adentro", () => {
    const chip = (): HTMLElement | null => document.querySelector<HTMLElement>(".cuenta-chip");
    /** En otra pestaña se toca Salir, o entra otra persona: la sesión guardada cambia y esta lo oye. */
    const enOtraPestana = (guardada: string | null): void => {
      if (guardada === null) localStorage.removeItem(CLAVE_PROPIA);
      else localStorage.setItem(CLAVE_PROPIA, guardada);
      window.dispatchEvent(new StorageEvent("storage", { key: CLAVE_PROPIA, newValue: guardada }));
    };

    /** Ana entró con el Google de Tinkazo y selló una lista que todavía no sorteó. */
    async function conLaPropiaSellada(aLaVista = false): Promise<{ ui: Ui; pasan: (ms: number) => void; soltarla: () => void }> {
      const { AVISO_QUIETA } = await import("../ingreso/tecla");
      const { app } = await import("../state");
      localStorage.setItem(CLAVE_PROPIA, JSON.stringify(sesionDe("Ana", "a")));
      const ui = await cargar();
      expect(ui.currentSession()?.label).toBe("Tinkazo");
      expect(chip()?.textContent).toContain("Ana");
      app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
      h.momento = true;
      mirada(aLaVista);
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
          app.drawn = null;
          h.momento = false;
          document.body.removeAttribute("data-show");
          document.dispatchEvent(new Event(AVISO_QUIETA));
        },
      };
    }

    it("con la lista sellada, la cabecera deja de mostrar de quién es, nada de esa cuenta se abre ni se usa, y el sorteo la conserva", async () => {
      const { t } = await import("../i18n");
      const { laCuentaEstaTapada, tocaronLaCuentaQueSalio } = await import("./cuenta-tapada");
      const { ui, soltarla } = await conLaPropiaSellada();
      const deAntes = chip();
      try {
        enOtraPestana(null);
        expect(chip()?.dataset.estado).toBe("cerrada");
        expect(chip()?.querySelector(".cc-t")?.textContent).toBe(t("cuentaSinCerrar"));
        expect(document.getElementById("wallet-box")?.textContent).not.toContain("Ana");
        expect(laCuentaEstaTapada()).toBe(true);
        await import("../ingreso/cuenta");
        deAntes?.click();
        await calma();
        expect(document.querySelector(".in-cuenta")).toBeNull();
        expect(tocaronLaCuentaQueSalio()).toBe(true);
        // La lista sellada se sortea con esa cuenta.
        expect(ui.currentSession()?.label).toBe("Tinkazo");
        expect(h.salidas).toBe(0);
      } finally {
        soltarla();
      }
      expect(ui.currentSession()).toBeNull();
      expect(chip()?.dataset.estado).toBe("fuera");
    });

    it("a la vista de alguien no cambia sola, y si nadie la toca se tapa a los 15 minutos", async () => {
      const { pasan, soltarla } = await conLaPropiaSellada(true);
      try {
        enOtraPestana(null);
        pasan(14 * 60_000);
        expect(chip()?.dataset.estado).toBe("dentro");
        pasan(60_000);
        expect(chip()?.dataset.estado).toBe("cerrada");
      } finally {
        soltarla();
      }
    });

    it("Tu cuenta abierta con su nombre y su correo se cierra al taparse", async () => {
      const { soltarla } = await conLaPropiaSellada();
      try {
        chip()?.click();
        await vi.waitFor(() => expect(document.querySelector(".in-cuenta")).not.toBeNull(), { timeout: 10_000 });
        enOtraPestana(null);
        expect(document.querySelector(".in-cuenta")).toBeNull();
      } finally {
        soltarla();
      }
    });

    it("sale con el resultado cerrado y todos los lugares a la vista, sin esperar la lista siguiente. En el show y entre un premio y otro, nada cambia", async () => {
      const { AVISO_QUIETA } = await import("../ingreso/tecla");
      const { app } = await import("../state");
      const { ui, soltarla } = await conLaPropiaSellada(true);
      const mirar = (): void => void document.dispatchEvent(new Event(AVISO_QUIETA));
      try {
        app.drawn = { winners: [0, 1], revelados: 1 } as unknown as typeof app.drawn;
        document.body.setAttribute("data-show", "");
        enOtraPestana(null);
        mirar();
        expect(chip()?.dataset.estado).toBe("dentro");
        // Se cerró el primer premio y falta mostrar el otro.
        document.body.removeAttribute("data-show");
        mirar();
        expect(ui.currentSession()?.label).toBe("Tinkazo");
        expect(chip()?.dataset.estado).toBe("dentro");
        app.drawn = { winners: [0, 1], revelados: 2 } as unknown as typeof app.drawn;
        mirar();
        expect(ui.currentSession()).toBeNull();
        expect(app.frozen).not.toBeNull();
      } finally {
        soltarla();
      }
    });

    it("mientras ese sorteo se está guardando la conserva, ya tapada, y sale cuando termina", async () => {
      const { AVISO_QUIETA } = await import("../ingreso/tecla");
      const { app } = await import("../state");
      const { unaGrabacionALaVez } = await import("./grabacion-en-curso");
      const { ui, soltarla } = await conLaPropiaSellada(true);
      let guardado: () => void = () => undefined;
      const grabando = unaGrabacionALaVez(7n, () => new Promise<void>((r) => (guardado = r)));
      try {
        app.drawn = { winners: [0] } as unknown as typeof app.drawn;
        enOtraPestana(null);
        expect(ui.currentSession()?.label).toBe("Tinkazo");
        expect(chip()?.dataset.estado).toBe("cerrada");
        guardado();
        await grabando;
        document.dispatchEvent(new Event(AVISO_QUIETA));
        expect(ui.currentSession()).toBeNull();
      } finally {
        guardado();
        soltarla();
      }
    });

    it("entre un reintento y otro también la conserva, y sale cuando queda guardado", async () => {
      const { esperaGuardarse, yaNoEsperaGuardarse } = await import("./grabacion-en-curso");
      const { app } = await import("../state");
      const { ui, pasan, soltarla } = await conLaPropiaSellada(true);
      try {
        app.drawn = { winners: [0] } as unknown as typeof app.drawn;
        esperaGuardarse(7n);
        enOtraPestana(null);
        // Cada minuto un intento, más allá de los 15 minutos: mientras haya un intento reciente, la cuenta sigue.
        for (let i = 0; i < 20; i++) {
          pasan(60_000);
          esperaGuardarse(7n);
        }
        expect(ui.currentSession()?.label).toBe("Tinkazo");
        expect(chip()?.dataset.estado).toBe("cerrada");
        yaNoEsperaGuardarse(7n);
        await vi.waitFor(() => expect(ui.currentSession()).toBeNull(), { timeout: 5_000 });
      } finally {
        yaNoEsperaGuardarse(7n);
        soltarla();
      }
    });

    it("el sorteo que otra persona dejó sin guardar en esta pestaña no retiene a quien entró después", async () => {
      const { esperaGuardarse, yaNoEsperaGuardarse } = await import("./grabacion-en-curso");
      const { app } = await import("../state");
      const { ui, soltarla } = await conLaPropiaSellada(true);
      try {
        app.drawn = { winners: [0] } as unknown as typeof app.drawn;
        esperaGuardarse(7n, `tk:${"b".repeat(64)}`);
        enOtraPestana(null);
        await vi.waitFor(() => expect(ui.currentSession()).toBeNull(), { timeout: 5_000 });
      } finally {
        yaNoEsperaGuardarse(7n);
        soltarla();
      }
    });

    it("no la conserva para siempre: 15 minutos después del último intento sale, aunque una grabación no termine nunca", async () => {
      const { esperaGuardarse, unaGrabacionALaVez, yaNoEsperaGuardarse } = await import("./grabacion-en-curso");
      const { app } = await import("../state");
      const { ui, pasan, soltarla } = await conLaPropiaSellada(true);
      let terminar: () => void = () => undefined;
      try {
        app.drawn = { winners: [0] } as unknown as typeof app.drawn;
        esperaGuardarse(7n);
        void unaGrabacionALaVez(7n, () => new Promise<void>((r) => (terminar = r)));
        enOtraPestana(null);
        pasan(14 * 60_000);
        expect(ui.currentSession()?.label).toBe("Tinkazo");
        pasan(60_000);
        await vi.waitFor(() => expect(ui.currentSession()).toBeNull(), { timeout: 5_000 });
      } finally {
        terminar();
        yaNoEsperaGuardarse(7n);
        soltarla();
      }
    });

    it("Tu cuenta abierta se cierra también si la página está quieta y la cuenta sale en el acto", async () => {
      localStorage.setItem(CLAVE_PROPIA, JSON.stringify(sesionDe("Ana", "a")));
      const ui = await cargar();
      chip()?.click();
      await vi.waitFor(() => expect(document.querySelector(".in-cuenta")).not.toBeNull(), { timeout: 10_000 });
      enOtraPestana(null);
      expect(ui.currentSession()).toBeNull();
      expect(document.querySelector(".in-cuenta")).toBeNull();
    });

    it("si la misma persona vuelve a entrar en otra pestaña, su cuenta vuelve a verse y no sale", async () => {
      const { ui, soltarla } = await conLaPropiaSellada();
      const deAna = localStorage.getItem(CLAVE_PROPIA);
      try {
        enOtraPestana(null);
        expect(chip()?.dataset.estado).toBe("cerrada");
        enOtraPestana(deAna);
        expect(chip()?.dataset.estado).toBe("dentro");
        expect(chip()?.textContent).toContain("Ana");
      } finally {
        soltarla();
      }
      expect(ui.currentSession()?.name).toBe("Ana");
    });

    it("si el navegador no la dejó guardar, o si venció, nadie tocó Salir: la cuenta sigue a la vista", async () => {
      const { AVISO_QUIETA } = await import("../ingreso/tecla");
      const { laCuentaYaSalio } = await import("./cuenta-tapada");
      const { soltarla } = await conLaPropiaSellada();
      try {
        localStorage.setItem(CLAVE_PROPIA, JSON.stringify({ ...sesionDe("Ana", "a"), vence: Date.now() - 1 }));
        expect(laCuentaYaSalio()).toBe(false);
        // Nora entra y su sesión no se pudo guardar: vale solo en esta página.
        localStorage.removeItem(CLAVE_PROPIA);
        h.puente?.ponerSesion(sesionDe("Nora", "c"), true);
        document.dispatchEvent(new Event(AVISO_QUIETA));
        expect(laCuentaYaSalio()).toBe(false);
        expect(chip()?.textContent).toContain("Nora");
      } finally {
        soltarla();
      }
    });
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

describe("Salir con la campaña de esa cuenta guardada en este aparato (#845)", () => {
  const TOKEN = "A".repeat(22);
  const guardado = (): string => `${localStorage.getItem("tinkazo.campana.org")}${localStorage.getItem("tinkazo.campana.eventos")}`;
  /** Una campaña de Oficial, activada con su pago desde esa cuenta, como la deja el panel. */
  async function conSuCampana(cuenta: string, fase: "abierta" | "sellada" = "abierta"): Promise<void> {
    const org = await import("../sala/campana-org");
    const sala = { id: "AnaSa001", token: TOKEN, clave: "C".repeat(22), vence: Date.now() + 86_400_000, servicio: "https://s.tinkazo.app", evento: "evento-ana", red: "mainnet" as const };
    org.guardarOrg(localStorage, { sala, cuenta, fase, activada: true });
    org.guardarTokenDeEvento(localStorage, { evento: "evento-ana", token: TOKEN, cuenta });
  }
  /** La página con la cuenta del proveedor adentro, a la que se siguió desde la sesión propia. */
  async function conLaDelProveedor(): Promise<Ui> {
    const ui = await conLasDos();
    void h.puente?.entrarConElProveedor();
    await vi.waitFor(() => expect(ui.currentSession()?.address).toBe(G));
    await calma();
    return ui;
  }
  const pregunta = (): HTMLElement | null => document.querySelector<HTMLElement>(".salir-campana");
  const dice = (): string => [...document.querySelectorAll(".wallet-notice")].map((x) => x.textContent).join(" ");
  const QUEDA = "Queda una campaña en este aparato. Quien venga después puede manejarla.";
  const BORRADA = "Tu campaña se borró de aquí.";
  const botones = (): string[] => [...document.querySelectorAll(".wallet-notice button")].map((b) => b.textContent ?? "");
  const borrarla = (): void => [...(pregunta()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Borrarla")?.click();
  /** Lo que se pregunta ya bajó, como en el sitio al abrir Tu cuenta: lo que no aparece en este rato no aparece. */
  const conTodoBajado = async (): Promise<void> => {
    await import("./salir-campana");
    await calma();
  };
  /** Si la sala devuelve las campañas de una cuenta: así contesta la de verdad a un pedido sin nada adentro. */
  let laSala: () => Response = () => new Response(null, { status: 500 });
  beforeEach(async () => {
    document.querySelectorAll<HTMLElement>('[data-dlg="x"]').forEach((x) => x.click());
    sessionStorage.removeItem("tinkazo.campana.cambiadas");
    // La billetera simulada es una sola para todo el archivo, y una prueba de arriba le dejó prendida esta marca.
    ((await import("../stellar/wallet-pollar")).pollarWallet as unknown as { ultimoCierreDejoNavegador: boolean }).ultimoCierreDejoNavegador = false;
    laSala = () => new Response(JSON.stringify({ error: "forma", campo: "sesion" }), { status: 400 });
    vi.stubGlobal("fetch", async (u: unknown) => (String(u).endsWith("/v1/campana/recuperar") ? laSala() : new Response(null, { status: 200 })));
  });

  it("Salir termina igual y después pregunta: Borrarla no deja el token en el navegador", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(localStorage.getItem(CLAVE_PROPIA)).toBeNull();
    await vi.waitFor(() => expect(pregunta()).not.toBeNull());
    expect(guardado()).toContain(TOKEN);
    borrarla();
    expect(guardado()).not.toContain(TOKEN);
    expect(dice()).toContain(BORRADA);
    expect(botones()).toEqual(["Ver Tus campañas", "Cerrar"]);
    expect(document.getElementById("cuenta-aviso")?.textContent).toBe("Cerraste tu sesión. Tu campaña se borró de aquí.");
  });

  it("con la página en la sesión propia pregunta por la que se armó con una cuenta de antes suya", async () => {
    const ui = await conLasDos();
    const { ponerLoDeAntes } = await import("../ingreso/las-de-antes");
    ponerLoDeAntes(`tk:${"a".repeat(64)}`, { cuentas: [G], marcas: [] });
    await conSuCampana(G);
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(pregunta()).not.toBeNull());
  });

  it("y por la de la cuenta del proveedor anotada en este navegador, en cualquiera de las dos redes", async () => {
    const ui = await conLasDos();
    h.abierta = false;
    const m = await import("../ingreso/por-el-proveedor");
    m.anotarPorElProveedor("testnet");
    m.anotarLaCuentaDelProveedor("testnet", G);
    await conSuCampana(G);
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(pregunta()).not.toBeNull());
  });

  it("la que no se puede retomar queda, y se dice hasta que se cierra", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G, "sellada");
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(dice()).toContain(QUEDA));
    expect(pregunta()).toBeNull();
    expect(guardado()).toContain(TOKEN);
    expect(botones()).toEqual(["Ver la campaña", "Cerrar"]);
    // Un toque en otro lado no se la lleva: la persona se está por levantar de una compu prestada.
    await calma();
    document.body.click();
    expect(dice()).toContain(QUEDA);
    [...document.querySelectorAll<HTMLButtonElement>(".wallet-notice button")].find((b) => b.textContent === "Cerrar")?.click();
    expect(dice()).toBe("");
  });

  it.each([
    ["entra alguien", async () => h.puente?.ponerSesion(sesionDe("Beto", "b"))],
    ["empieza un sorteo", async () => (await import("./logo-a-tiempo")).marcarTocoSellar(true)],
  ])("lo que se dijo de la campaña se va si %s", async (_cual, pasa) => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G, "sellada");
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(dice()).toContain(QUEDA));
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
    expect(dice()).toContain(QUEDA);
    await pasa();
    expect(dice()).not.toContain(QUEDA);
  });

  it("si después no se pudo sacar el navegador, el aviso dice las dos cosas y conserva el botón", async () => {
    const { t } = await import("../i18n");
    let soltar: (dejo: boolean) => void = () => undefined;
    h.alCerrar = () => new Promise<boolean>((r) => (soltar = r));
    const ui = await conLaDelProveedor();
    await conSuCampana(G, "sellada");
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(dice()).toContain(QUEDA));
    soltar(true);
    await vi.waitFor(() => expect(dice()).toContain(t("clNoSeSacoCompu")));
    expect(dice()).toContain(QUEDA);
    expect(botones()).toEqual(["Ver la campaña", "Cerrar"]);
  });

  it("con un aviso de un problema ya a la vista, la campaña se suma ahí con su botón, y se va sola sin llevárselo", async () => {
    const { t } = await import("../i18n");
    const ui = await conLaDelProveedor();
    await conSuCampana(G, "sellada");
    let soltar: (dejo: boolean) => void = () => undefined;
    h.alCerrar = () => new Promise<boolean>((r) => (soltar = r));
    // Con una ventana abierta lo de la campaña espera, y mientras tanto se dice el problema.
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back"></div>');
    await ui.cerrarSesion();
    soltar(true);
    await vi.waitFor(() => expect(dice()).toContain(t("clNoSeSacoCompu")));
    await conTodoBajado();
    expect(dice()).not.toContain(QUEDA);
    document.querySelector(".modal-back")?.remove();
    await vi.waitFor(() => expect(dice()).toContain(QUEDA));
    expect(dice()).toContain(t("clNoSeSacoCompu"));
    expect(botones()).toEqual(["Ver la campaña", "Cerrar"]);
    // El aviso ya se lee solo: la región viva no lo repite.
    expect(document.querySelector(".wallet-notice")?.getAttribute("role")).toBe("alert");
    expect(document.querySelector(".wallet-notice")?.getAttribute("aria-atomic")).toBe("false");
    expect(document.getElementById("cuenta-aviso")?.textContent).toBe("Cerraste tu sesión.");
    h.puente?.ponerSesion(sesionDe("Beto", "b"));
    expect(dice()).not.toContain(QUEDA);
    expect(dice()).toContain(t("clNoSeSacoCompu"));
    expect(botones()).toEqual(["Cerrar"]);
  });

  it("solo, lo dice una vez: lo lee la región viva, y el aviso no lo repite", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G, "sellada");
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(dice()).toContain(QUEDA));
    expect(document.querySelector(".wallet-notice")?.hasAttribute("role")).toBe(false);
    expect(document.getElementById("cuenta-aviso")?.textContent).toBe(`Cerraste tu sesión. ${QUEDA}`);
  });

  it("con una ventana abierta la pregunta espera, y sale cuando se cierra", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    document.body.insertAdjacentHTML("beforeend", '<div class="modal-back" id="otra"></div>');
    await ui.cerrarSesion();
    await conTodoBajado();
    expect(pregunta()).toBeNull();
    document.getElementById("otra")?.remove();
    await vi.waitFor(() => expect(pregunta()).not.toBeNull());
  });

  it("si la sala no puede devolver la campaña no se ofrece borrarla: queda, y se dice", async () => {
    laSala = () => new Response(JSON.stringify({ error: "apagada" }), { status: 503 });
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(dice()).toContain(QUEDA));
    expect(pregunta()).toBeNull();
    expect(guardado()).toContain(TOKEN);
  });

  it("si antes cambió de cuenta en esta pestaña, Salir pregunta también por la campaña de la primera, y dice que es de otra cuenta", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    await ui.cerrarSesion({ paraCambiar: true });
    await conTodoBajado();
    expect(pregunta()).toBeNull();
    h.puente?.ponerSesion(sesionDe("Beto", "b"));
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(pregunta()).not.toBeNull());
    expect(pregunta()?.querySelector("h2")?.textContent).toBe("¿Borrar de aquí la campaña de otra cuenta?");
    expect(pregunta()?.textContent).toContain(`Es de la cuenta que termina en ${G.slice(-4)}.`);
    [...(pregunta()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Dejarla")?.click();
    // Ya se preguntó: el Salir de quien venga después no habla de esa campaña.
    h.puente?.ponerSesion(sesionDe("Nora", "c"));
    await ui.cerrarSesion();
    await conTodoBajado();
    expect(pregunta()).toBeNull();
    expect(dice()).not.toContain(QUEDA);
  });

  it("y al borrarla, el aviso no trae el botón de Tus campañas: en la cuenta que salió no está", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    await ui.cerrarSesion({ paraCambiar: true });
    h.puente?.ponerSesion(sesionDe("Beto", "b"));
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(pregunta()).not.toBeNull());
    borrarla();
    expect(guardado()).not.toContain(TOKEN);
    expect(dice()).toContain("La campaña se borró de aquí.");
    expect(botones()).toEqual(["Cerrar"]);
    expect(document.querySelector(".wallet-notice")?.className).toContain("listo");
  });

  /** Adónde lleva la página, sin irse de verdad. */
  function sinIrse(): string[] {
    const idas: string[] = [];
    const { href, origin, hostname, host, pathname, search, hash, protocol } = location;
    vi.stubGlobal("location", { href, origin, hostname, host, pathname, search, hash, protocol, assign: (x: string) => void idas.push(x), reload: () => undefined });
    return idas;
  }

  it("Ver la campaña lleva a su panel, en su modo", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G, "sellada");
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(botones()).toEqual(["Ver la campaña", "Cerrar"]));
    const idas = sinIrse();
    document.querySelector<HTMLButtonElement>(".wallet-notice button")?.click();
    expect(idas).toEqual(["/?campana&red=oficial"]);
  });

  it("si la campaña no se puede traer al frente, el toque no lleva a la de otra persona", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G, "sellada");
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(botones()).toEqual(["Ver la campaña", "Cerrar"]));
    // Mientras tanto, en otra pestaña se selló la campaña de otra cuenta.
    const { cuentaDePrueba } = await import("../campana/cuentas-de-prueba");
    const x = JSON.parse(localStorage.getItem("tinkazo.campana.org") ?? "{}") as { mainnet: { sala: object } };
    localStorage.setItem("tinkazo.campana.org", JSON.stringify({ mainnet: { ...x.mainnet, cuenta: cuentaDePrueba(5), sala: { ...x.mainnet.sala, id: "OtraSala" } }, otras: { mainnet: [x.mainnet] } }));
    const idas = sinIrse();
    document.querySelector<HTMLButtonElement>(".wallet-notice button")?.click();
    expect(idas).toEqual([]);
    expect(dice()).toContain(QUEDA);
    expect(botones()).toEqual(["Cerrar"]);
  });

  it("para entrar con otra cuenta no pregunta nada y la campaña queda", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    await ui.cerrarSesion({ paraCambiar: true });
    await conTodoBajado();
    expect(pregunta()).toBeNull();
    expect(dice()).not.toContain(QUEDA);
    expect(guardado()).toContain(TOKEN);
  });

  it("mientras otra pestaña está sorteando con esa cuenta no pregunta: dice que queda, junto con lo que espera", async () => {
    const { t } = await import("../i18n");
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    const OCUPADA = "tinkazo.pollar.ocupada.otra";
    localStorage.setItem(OCUPADA, String(Date.now()));
    await ui.cerrarSesion();
    await vi.waitFor(() => expect(dice()).toContain(QUEDA));
    expect(pregunta()).toBeNull();
    expect(dice()).toContain(t("salirEsperaOtraPestana"));
    expect(document.querySelectorAll(".wallet-notice")).toHaveLength(1);
    expect(guardado()).toContain(TOKEN);
    // La otra termina: se va su línea, y lo de la campaña sigue.
    localStorage.removeItem(OCUPADA);
    window.dispatchEvent(new StorageEvent("storage", { key: OCUPADA, newValue: null }));
    await vi.waitFor(() => expect(dice()).not.toContain(t("salirEsperaOtraPestana")));
    expect(dice()).toContain(QUEDA);
  });

  it("si la página no está quieta no sale, y sale cuando termina ese momento", async () => {
    const { AVISO_QUIETA } = await import("../ingreso/tecla");
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    h.momento = true;
    await ui.cerrarSesion();
    await conTodoBajado();
    expect(pregunta()).toBeNull();
    h.momento = false;
    document.dispatchEvent(new Event(AVISO_QUIETA));
    await vi.waitFor(() => expect(pregunta()).not.toBeNull());
  });

  it("si cuando está lista ya entró alguien, no sale", async () => {
    const ui = await conLaDelProveedor();
    await conSuCampana(G);
    const saliendo = ui.cerrarSesion();
    await saliendo;
    h.puente?.ponerSesion(sesionDe("Beto", "b"));
    await conTodoBajado();
    expect(ui.currentSession()?.name).toBe("Beto");
    expect(pregunta()).toBeNull();
  });

  it("sin nada de una campaña en el navegador, Salir no pregunta nada", async () => {
    const ui = await conLasDos();
    await ui.cerrarSesion();
    await conTodoBajado();
    expect(ui.currentSession()).toBeNull();
    expect(pregunta()).toBeNull();
  });
});
