// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Elegir mi cuenta de Google desde la fila de un premio (issues 584 y 159), en una compu compartida: con la cuenta de otra persona
 * guardada en el navegador y ya abierta en la memoria de la página, el botón siempre pregunta en Google y la ajena no queda puesta.
 * `wallet-ui.ts`, la entrada del panel y `pollar-guardado.ts` son los de verdad. Lo simulado es el proveedor: como el kit, mientras tenga
 * una cuenta abierta la devuelve apenas se pide entrar, sin preguntar. No se firma nada ni se mueve plata.
 *
 * Y elegir de nuevo después de una cuenta equivocada: pasa por `cambiarDeCuentaReal` y el cierre de `wallet-ui.ts`, los dos de verdad.
 */

const MAIN = "Public Global Stellar Network ; September 2015";
const LA_AJENA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const LA_EQUIVOCADA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const LA_SUYA = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const PROPIA = "tinkazo.ingreso.sesion.mainnet";
const INTENCION = "tinkazo.pollar.intent.mainnet";
const FILA_DEL_KIT = "pollar:huella:session";

const h = vi.hoisted(() => ({
  activa: null as unknown,
  /** La cuenta que el cliente del proveedor tiene abierta en la memoria de la página. */
  abierta: null as string | null,
  /** Las veces que la persona vio la ventana de Google y eligió. */
  eligio: 0,
  /** Las veces que se salió de la sesión de Tinkazo. */
  salidas: 0,
  /** La cuenta que elige en Google, o null si cierra la ventana. */
  elige: null as string | null,
  soltar: (_sesiones: readonly string[], borradas: readonly unknown[] | null): { cuenta: string | null; cierre: Promise<boolean> } | null => {
    const cuenta = h.abierta;
    if (cuenta === null || borradas === null) return null;
    h.abierta = null;
    return { cuenta, cierre: Promise.resolve(false) };
  },
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: true, anchoringAvailable: true, network: { ...o.network, name: "mainnet", contractId: "CREAL", networkPassphrase: MAIN } };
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
  const guardada = (): string | null => {
    const fila = localStorage.getItem(FILA_DEL_KIT);
    return fila === null ? null : (JSON.parse(fila) as { cuenta: string }).cuenta;
  };
  const cuenta = {
    kind: "external",
    label: "Google",
    submitsItself: true,
    networkPassphrase: async () => MAIN,
    profile: () => ({ name: "Ana Flores", avatar: "", mail: "ana@example.org" }),
    hayMarca: () => localStorage.getItem(INTENCION) !== null,
    connect: async () => {
      const { esperaUnSalir } = await import("../stellar/pollar-guardado");
      if (esperaUnSalir()) throw new Error(o.ENTRADA_ESPERA_UN_SALIR);
      const ya = h.abierta ?? guardada();
      if (ya !== null) return (h.abierta = ya);
      h.eligio++;
      if (h.elige === null) throw new Error(o.ENTRADA_CERRADA);
      h.abierta = h.elige;
      localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "nueva", cuenta: h.elige }));
      localStorage.setItem(INTENCION, "google");
      return h.elige;
    },
    restore: async () => (h.abierta = guardada()),
    // Cierra la cuenta que tenía abierta, con lo que guardó en el navegador, como el de verdad.
    disconnect: async () => {
      h.abierta = null;
      localStorage.removeItem(FILA_DEL_KIT);
      localStorage.removeItem(INTENCION);
    },
  };
  return { ...o, pollarWallet: cuenta, pollarConfigured: () => true, submitsItself: (w: unknown) => w === cuenta, precargarSdk: () => undefined, cerrarSesionesBorradas: async () => undefined };
});
// Solo la billetera simulada se registra para soltar la cuenta: la de verdad, que se carga debajo, no.
vi.mock("../stellar/pollar-guardado", async (orig) => {
  const o = await orig<typeof import("../stellar/pollar-guardado")>();
  return { ...o, alSoltarLaCuenta: (f: unknown) => (f === h.soltar ? o.alSoltarLaCuenta(h.soltar) : undefined), alMirarLaCuentaAbierta: () => undefined };
});
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("../contar", () => ({ contarEntrada: () => undefined, contarUnaVez: () => undefined, origenActual: () => "home", marcarEntrada: () => undefined, tomarEntrada: () => undefined }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => true, abrirHojaDeModo: () => undefined, puedeCambiarDeModo: () => true, practicarEnPrueba: () => true }));
vi.mock("../ingreso/entrada", () => ({
  abrirLaVentana: () => undefined,
  retomar: (p: import("../ingreso/entrada").PuenteDelSitio) => {
    const texto = localStorage.getItem(PROPIA);
    if (!texto) return false;
    p.ponerSesion(JSON.parse(texto));
    return true;
  },
  cerrarLaVentanaDeEntrar: () => undefined,
  salir: () => {
    h.salidas++;
    localStorage.removeItem(PROPIA);
  },
}));

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  Object.assign(h, { activa: null, abierta: null, eligio: 0, salidas: 0, elige: LA_SUYA });
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div>' +
    '<button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const hasta = (f: () => void): Promise<void> => vi.waitFor(f, { timeout: 10_000 });

/** Ana entró con el Google de Tinkazo, y en el navegador quedó la cuenta del proveedor de otra persona. La retoma ya la rechazó. */
async function conLaAjenaGuardada() {
  const propia = { sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: "a".repeat(64), google: Date.now(), acepto: Date.now(), nombre: "Ana Flores", foto: "", correo: "ana@example.org" };
  localStorage.setItem(PROPIA, JSON.stringify(propia));
  localStorage.setItem(INTENCION, "google");
  localStorage.setItem(FILA_DEL_KIT, JSON.stringify({ clientSessionId: "de-otra", cuenta: LA_AJENA }));
  const ui = await import("./wallet-ui");
  await import("../stellar/wallet-pollar");
  (await import("../stellar/pollar-guardado")).alSoltarLaCuenta(h.soltar);
  ui.initWalletUI();
  await hasta(() => expect(ui.currentSession()?.label).toBe("Tinkazo"));
  const { ponerLoDeAntes } = await import("../ingreso/las-de-antes");
  ponerLoDeAntes(ui.currentSession()?.address ?? "", { cuentas: [LA_SUYA], marcas: [] });
  const cuenta = (await import("./campana-premio-cuenta")).cuentaDelPremioReal();
  expect(await cuenta.retomar({ sirve: (g) => g === LA_SUYA, sigue: () => true })).toBe("no-sirve");
  // El cliente del proveedor se quedó con la ajena abierta.
  expect(h.abierta).toBe(LA_AJENA);
  const { entrarConGoogleReal } = await import("./campana-comision-real");
  /** Lo que hace el botón del panel. */
  const elegir = (): Promise<void> => {
    cuenta.alElegir();
    return entrarConGoogleReal();
  };
  return { ui, elegir };
}

describe("Elegir mi cuenta de Google con la cuenta de otra persona guardada", () => {
  it("Google pregunta y queda la que se eligió, nunca la ajena", async () => {
    const { ui, elegir } = await conLaAjenaGuardada();
    const puestas: (string | null)[] = [];
    const oir = (e: Event): void => void puestas.push((e as CustomEvent<string | null>).detail);
    document.addEventListener("tinkazo:sesion", oir);
    await elegir();
    await hasta(() => expect(ui.currentSession()?.address).toBe(LA_SUYA));
    document.removeEventListener("tinkazo:sesion", oir);
    expect(h.eligio).toBe(1);
    expect(puestas).not.toContain(LA_AJENA);
    // La sesión propia sigue guardada, y de la ajena no queda nada para retomar.
    expect(localStorage.getItem(PROPIA)).not.toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).not.toContain(LA_AJENA);
  });

  it("si cierra la ventana de Google vuelve a su sesión, y la ajena tampoco queda para el toque siguiente", async () => {
    const { ui, elegir } = await conLaAjenaGuardada();
    h.elige = null;
    await elegir();
    await hasta(() => expect(h.eligio).toBe(1));
    await hasta(() => expect(ui.currentSession()?.label).toBe("Tinkazo"));
    h.elige = LA_SUYA;
    await elegir();
    await hasta(() => expect(ui.currentSession()?.address).toBe(LA_SUYA));
    expect(h.eligio).toBe(2);
  });

  it("si otra pestaña está pagando con ella no la corta, lo dice, y la ajena no se pone", async () => {
    const { ui, elegir } = await conLaAjenaGuardada();
    localStorage.setItem("tinkazo.pollar.ocupada.otra", String(Date.now()));
    await elegir();
    const { t } = await import("../i18n");
    await hasta(() => expect(document.querySelector(".wallet-notice")?.textContent).toContain(t("entrarEsperaUnSalir")));
    expect(ui.currentSession()?.address).not.toBe(LA_AJENA);
    expect(localStorage.getItem(FILA_DEL_KIT)).toContain(LA_AJENA);
    expect(h.eligio).toBe(0);
  });

  it("si en otra pestaña salió y entró otra persona, no le cierra su cuenta ni abre nada, y lo dice", async () => {
    const { elegir } = await conLaAjenaGuardada();
    const suya = JSON.parse(localStorage.getItem(PROPIA) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(PROPIA, JSON.stringify({ ...suya, sujeto: "b".repeat(64), nombre: "Beto Rojas", correo: "beto@example.org" }));
    await elegir();
    const { t } = await import("../i18n");
    expect(document.querySelector(".wallet-notice")?.textContent).toContain(t("cuentaCerradaEnOtra"));
    expect(localStorage.getItem(FILA_DEL_KIT)).toContain(LA_AJENA);
    expect(h.eligio).toBe(0);
  });

  it("un aviso nuevo no se lleva la línea que devuelve a quien ganó a su código (issue 848)", async () => {
    const { elegir } = await conLaAjenaGuardada();
    const linea = Object.assign(document.createElement("div"), { className: "wallet-notice" });
    linea.dataset.cobro = "oferta";
    document.body.append(linea);
    localStorage.setItem("tinkazo.pollar.ocupada.otra", String(Date.now()));
    await elegir();
    const { t } = await import("../i18n");
    await hasta(() => expect(document.querySelector(".wallet-notice:not([data-cobro])")?.textContent).toContain(t("entrarEsperaUnSalir")));
    expect(linea.isConnected).toBe(true);
    linea.remove();
  });

  it("con la cuenta que se eligió ya en la página, no la cierra", async () => {
    const { ui, elegir } = await conLaAjenaGuardada();
    await elegir();
    await hasta(() => expect(ui.currentSession()?.address).toBe(LA_SUYA));
    (await import("./cuenta-que-paga")).soltarLaGuardada();
    expect(h.abierta).toBe(LA_SUYA);
    expect(localStorage.getItem(FILA_DEL_KIT)).toContain(LA_SUYA);
  });
});

describe("Elegir de nuevo, después de una cuenta de Google equivocada", () => {
  /** Ana eligió por error otra cuenta: es la de la página, y su sesión de Tinkazo quedó guardada. */
  async function conLaEquivocada() {
    const { ui, elegir } = await conLaAjenaGuardada();
    h.elige = LA_EQUIVOCADA;
    await elegir();
    expect(ui.currentSession()?.address).toBe(LA_EQUIVOCADA);
    return { ui, elegir };
  }

  it("si cancela, la página vuelve sola a su sesión de Tinkazo, y de la equivocada no queda nada", async () => {
    const { ui, elegir } = await conLaEquivocada();
    const propia = localStorage.getItem(PROPIA);
    h.elige = null;
    await elegir();
    // Google preguntó otra vez, y al terminar la entrada ya está la sesión de Tinkazo.
    expect(h.eligio).toBe(2);
    expect(ui.currentSession()?.label).toBe("Tinkazo");
    expect(localStorage.getItem(PROPIA)).toBe(propia);
    expect(h.salidas).toBe(0);
    expect(h.abierta).toBeNull();
    expect(localStorage.getItem(FILA_DEL_KIT)).toBeNull();
    // Y el próximo toque la vuelve a pedir.
    h.elige = LA_SUYA;
    await elegir();
    expect(ui.currentSession()?.address).toBe(LA_SUYA);
  });

  it("si acierta, queda esa, con la sesión de Tinkazo guardada para volver, y nunca se dice que la sesión se cerró", async () => {
    const { ui, elegir } = await conLaEquivocada();
    const puestas: (string | null)[] = [];
    const oir = (e: Event): void => void puestas.push((e as CustomEvent<string | null>).detail);
    document.addEventListener("tinkazo:sesion", oir);
    h.elige = LA_SUYA;
    await elegir();
    document.removeEventListener("tinkazo:sesion", oir);
    expect(ui.currentSession()?.address).toBe(LA_SUYA);
    // Al cerrar la equivocada, la página pasa a la sesión de Tinkazo y no queda sin nadie.
    expect(puestas[0]).toMatch(/^tk:/);
    expect(localStorage.getItem(PROPIA)).not.toBeNull();
    expect(h.salidas).toBe(0);
    const { t } = await import("../i18n");
    expect(document.getElementById("cuenta-aviso")?.textContent).not.toBe(t("cuentaSalio"));
  });

  it("si el navegador tardó y ya no deja abrir la ventana, también vuelve a su sesión de Tinkazo", async () => {
    const { ui, elegir } = await conLaEquivocada();
    Object.defineProperty(navigator, "userActivation", { value: { isActive: false }, configurable: true });
    try {
      await elegir();
    } finally {
      Reflect.deleteProperty(navigator, "userActivation");
    }
    expect(h.eligio).toBe(1);
    expect(ui.currentSession()?.label).toBe("Tinkazo");
  });

  it("Salir sigue saliendo de las dos", async () => {
    const { ui } = await conLaEquivocada();
    await ui.cerrarSesion();
    expect(ui.currentSession()).toBeNull();
    expect(localStorage.getItem(PROPIA)).toBeNull();
  });
});
