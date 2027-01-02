// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Desenlace, EntroConHuella, QuienEspera } from "../entrar-con-la-huella/pedir";

/**
 * El toque en Entrar con la huella a la vista (`VITE_HUELLA_ENTRA`, #557), en `wallet-ui.ts` de verdad: se pide antes que nada, y la ventana de
 * siempre se abre solo si no salió. Lo simulado es la pieza que la pide, que tiene su prueba (`pedir.test.ts`), y el ingreso propio, del que
 * se mira qué se le pide.
 */
const MAIN = "Public Global Stellar Network ; September 2015";
const SESION = { sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: "a".repeat(64), google: Date.now(), acepto: Date.now(), nombre: "Ana Flores", foto: "", correo: "" };
const ENTRO: EntroConHuella = { tipo: "entro", sesion: SESION.sesion, vence: SESION.vence, sujeto: SESION.sujeto, nombre: SESION.nombre, respuesta: { credentialId: "AA", authenticatorData: "", clientDataJSON: "", firma: "", firmado: "" } };

const h = vi.hoisted(() => ({
  /** Lo que contesta la pieza, y quién la espera. */
  contestar: (() => undefined) as (d: unknown) => void,
  quien: null as unknown,
  pedidas: 0,
  /** La página terminó de dejar la pieza a mano. */
  lista: false,
  ventanas: [] as Array<Record<string, unknown> | undefined>,
  entradas: [] as unknown[],
  dichos: [] as string[],
  /** El `acepto` de la sesión que se abre. */
  acepto: 0,
  show: false,
  /** Cuándo termina de bajar la pieza. */
  baja: null as Promise<void> | null,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, hayModoOficial: true, anchoringAvailable: true, network: { ...o.network, name: "mainnet", contractId: "CREAL", networkPassphrase: MAIN } };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), freighterInstalled: async () => false, freighterAllowed: async () => false, guestStored: () => false, guestAvailable: () => false, setActiveWallet: () => undefined, activeWallet: () => null, xlmBalance: async () => 0 }));
vi.mock("@pollar/core", () => ({ PollarClient: class {}, isValidSession: () => false }));
vi.mock("../stellar/seals", () => ({ sealsOfAccount: async () => null }));
vi.mock("./freeze", () => ({ refreshFreezeLabel: () => undefined }));
vi.mock("./anchor", () => ({ precalentarSello: () => undefined }));
vi.mock("./participants", () => ({ guardarBorrador: () => undefined }));
vi.mock("../ensayo-modo", () => ({ enPractica: () => false, sinGrabar: () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, contarEntrada: () => undefined, contarUnaVez: () => undefined, origenActual: () => "home", marcarEntrada: () => undefined, tomarEntrada: () => undefined }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => true, abrirHojaDeModo: () => undefined, puedeCambiarDeModo: () => true, practicarEnPrueba: () => true }));
vi.mock("./tapa-la-sala", async (orig) => ({ ...(await orig<typeof import("./tapa-la-sala")>()), laSalaMira: () => h.show }));
vi.mock("../entrar-con-la-huella/pedir", () => ({
  vigilar: () => void (h.lista = true),
  pedirLaHuella: (quien: unknown) => {
    h.pedidas++;
    h.quien = quien;
    return new Promise((r) => (h.contestar = r));
  },
}));
// La pieza que tarda en bajar: todo lo demás llega como siempre.
vi.mock("../carga-con-salida", async (orig) => {
  const o = await orig<typeof import("../carga-con-salida")>();
  const conSalida: typeof o.conSalida = (carga, si, no) => o.conSalida(carga.then(async (m) => (h.baja && "pedirLaHuella" in (m as object) ? h.baja.then(() => m) : m)), si, no);
  return { ...o, conSalida };
});
vi.mock("../entrar-con-la-huella/enganche", () => ({
  SIN_ACEPTAR: 1,
  deLaEntrada: {
    get decir() {
      return (c: string) => void h.dichos.push(c);
    },
    set decir(_f) {},
    get entrar() {
      return (p: import("../ingreso/entrada").PuenteDelSitio, e: unknown) => {
        h.entradas.push(e);
        p.ponerSesion({ ...SESION, acepto: h.acepto }, true);
      };
    },
    // El ingreso de verdad, si llegara a bajar, no la reemplaza.
    set entrar(_f) {},
  },
}));
const fabricaDeEntrada = vi.hoisted(() => () => ({
  abrirLaVentana: (_p: unknown, _modo: string, _a: unknown, pedido?: Record<string, unknown>) => void h.ventanas.push(pedido),
  retomar: () => false,
  cerrarLaVentanaDeEntrar: () => undefined,
  salir: () => undefined,
}));
vi.mock("../ingreso/entrada", fabricaDeEntrada);

/** Una llave anotada en este navegador: sin ninguna no se pide nada. */
const anotarUna = (): void => localStorage.setItem("tinkazo.ingreso.huella.mainnet", JSON.stringify({ llaves: [{ id: "AA", no: 0, desde: 0 }] }));

type Ui = typeof import("./wallet-ui");
const calma = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_POLLAR_PUBLISHABLE_KEY_MAINNET", "pub_de_ejemplo");
  vi.stubEnv("VITE_LLAVE", "1");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
  vi.stubEnv("VITE_HUELLA_ENTRA", "1");
  Object.assign(h, { contestar: () => undefined, quien: null, pedidas: 0, lista: false, ventanas: [], entradas: [], dichos: [], acepto: Date.now(), show: false, baja: null });
  localStorage.clear();
  sessionStorage.clear();
  anotarUna();
  vi.stubGlobal("fetch", async () => new Response(null, { status: 200 }));
  vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f, 0));
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = '<header></header><div><div id="gate"></div></div><div id="wallet-box"></div><div id="fund-box"></div><button id="btn-freeze"></button><div id="cuenta-aviso"></div><section id="sec-history"></section>';
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function cargar(conLaPieza = true): Promise<Ui> {
  const ui = await import("./wallet-ui");
  ui.initWalletUI();
  if (conLaPieza) await vi.waitFor(() => expect(h.lista).toBe(true), { timeout: 10_000 });
  await calma();
  return ui;
}
/** Espera a que haya tantas: su código baja la primera vez. */
async function hayTantas(de: "ventanas" | "entradas", cuantas: number): Promise<void> {
  for (let i = 0; h[de].length < cuantas && i < 1_000; i++) await new Promise((r) => setTimeout(r, 5));
  expect(h[de]).toHaveLength(cuantas);
}
const ventanas = (cuantas: number): Promise<void> => hayTantas("ventanas", cuantas);
const entradas = (cuantas: number): Promise<void> => hayTantas("entradas", cuantas);
const chip = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>("#wallet-box .cuenta-chip") as HTMLButtonElement;
const contesta = async (d: Desenlace | { tipo: "espera" }): Promise<void> => {
  // Que termine de bajar el ingreso que se pidió con el toque: con dos pedidos a la vez, Vitest da el de verdad en lugar del de mentira.
  await calma();
  h.contestar(d);
  await calma();
};

describe("el toque en Entrar", () => {
  it("pide la huella en el mismo turno, con el botón ocupado, y si entró no se abre ninguna ventana", async () => {
    const ui = await cargar();
    chip().click();
    // Sin ninguna espera antes: el navegador solo la deja pedir en el toque.
    expect(h.pedidas).toBe(1);
    expect(chip().getAttribute("aria-busy")).toBe("true");
    await contesta(ENTRO);
    await entradas(1);
    expect(h.ventanas).toEqual([]);
    expect(h.entradas).toEqual([ENTRO]);
    expect(ui.currentSession()?.name).toBe("Ana Flores");
    expect(sessionStorage.getItem("tinkazo.abrir")).toBe("app");
  });

  it("después, la cabecera y el lector de pantalla dicen que entró, sin decir con qué: nadie tocó Google", async () => {
    const ui = await cargar();
    const { setLang } = await import("../idioma");
    chip().click();
    await contesta(ENTRO);
    await entradas(1);
    for (const [idioma, via, lector] of [["es", "Entraste", "Tu cuenta: Ana. Entraste. Abrir el panel de la cuenta."], ["en", "Signed in", "Your account: Ana. Signed in. Open the account panel."]] as const) {
      setLang(idioma);
      expect([...chip().querySelectorAll(".cc-via span")].map((x) => x.textContent), idioma).toEqual([via, via]);
      expect(chip().getAttribute("aria-label")).toBe(lector);
      expect(`${chip().outerHTML} ${document.getElementById("cuenta-aviso")?.textContent}`).not.toContain("Google");
    }
    expect(ui.estadoDeLaCuenta()).toMatchObject({ estado: "dentro", nombre: "Ana", inicial: "A", marca: "Signed in" });
  });

  it("si no salió, los tres botones de siempre, con su cartel si hay algo para decir", async () => {
    await cargar();
    chip().click();
    await contesta({ tipo: "no" });
    await ventanas(1);
    expect(h.ventanas[0]?.cartel).toBeUndefined();
    expect(chip().hasAttribute("aria-busy")).toBe(false);
    const ui = await import("./wallet-ui");
    void ui.entrar();
    await contesta({ tipo: "no", cartel: "huellaFaltaGoogle" });
    await ventanas(2);
    expect(h.ventanas[1]).toEqual({ cartel: "huellaFaltaGoogle" });
  });

  it("para sellar, con lo que se pidió: el motivo y a dónde vuelve el foco", async () => {
    const ui = await cargar();
    const volverA = document.getElementById("btn-freeze") as HTMLElement;
    void ui.openPicker({ motivo: "Para sellar", volverA });
    expect(volverA.getAttribute("aria-busy")).toBe("true");
    await contesta({ tipo: "no", cartel: "huellaNoSalio" });
    await ventanas(1);
    expect(h.ventanas).toEqual([{ motivo: "Para sellar", volverA, cartel: "huellaNoSalio" }]);
    expect(volverA.hasAttribute("aria-busy")).toBe(false);
  });

  it("un segundo toque mientras se pide no abre nada", async () => {
    await cargar();
    chip().click();
    const primero = h.contestar;
    chip().click();
    await contesta({ tipo: "espera" });
    expect(h.ventanas).toEqual([]);
    primero({ tipo: "no" });
    await calma();
    await ventanas(1);
  });

  it("un segundo toque en otro botón no lo deja girando para siempre, y el primero sigue hasta que termina", async () => {
    const ui = await cargar();
    chip().click();
    const primero = h.contestar;
    const tecla = document.getElementById("btn-freeze") as HTMLElement;
    void ui.openPicker({ motivo: "Para sellar", volverA: tecla });
    await contesta({ tipo: "espera" });
    expect(tecla.hasAttribute("aria-busy")).toBe(false);
    expect(chip().getAttribute("aria-busy")).toBe("true");
    primero({ tipo: "no" });
    await ventanas(1);
    await calma();
    expect(chip().hasAttribute("aria-busy")).toBe(false);
  });

  it("la tecla de sellar late mientras se pide, y se queda quieta al terminar", async () => {
    const ui = await cargar();
    const tecla = document.getElementById("btn-freeze") as HTMLElement;
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }));
    Object.assign(tecla, { animate });
    void ui.openPicker({ motivo: "Para sellar", volverA: tecla });
    expect(animate).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    await contesta({ tipo: "no" });
    await ventanas(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("la huella que no abrió con la ventana ya abierta se dice ahí", async () => {
    await cargar();
    chip().click();
    (h.quien as QuienEspera).noTarde?.("huellaFaltaGoogle");
    expect(h.dichos).toEqual(["huellaFaltaGoogle"]);
  });

  it("los términos quedan aceptados con Google, y con la huella no: salen junto a la tecla", async () => {
    for (const [acepto, quedan] of [[1, false], [Date.now(), true]] as const) {
      vi.resetModules();
      localStorage.clear();
      anotarUna();
      Object.assign(h, { acepto, entradas: [], lista: false });
      await cargar();
      chip().click();
      await contesta(ENTRO);
      await entradas(1);
      expect(localStorage.getItem("tinkazo.terminos") !== null, String(acepto)).toBe(quedan);
    }
  });

  it("si el servicio contesta enseguida, la página no salta: nada de Terminando de entrar entre la cabecera y la lista", async () => {
    await cargar();
    chip().click();
    await calma();
    (h.quien as QuienEspera).terminando(() => undefined);
    await calma();
    expect(document.querySelector("#gate button")).toBeNull();
    expect(document.getElementById("gate")?.textContent).toBe("");
    expect(chip().getAttribute("aria-busy")).toBe("true");
    await contesta(ENTRO);
    await entradas(1);
    expect(document.getElementById("gate")?.textContent).toBe("");
  });

  it("si tarda más de dos segundos dice Terminando de entrar, con Cancelar, y cancelar deja los tres botones", async () => {
    const ui = await cargar();
    chip().click();
    await calma();
    const cancelar = vi.fn(() => h.contestar({ tipo: "no" }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      (h.quien as QuienEspera).terminando(cancelar);
      vi.advanceTimersByTime(1_999);
      expect(document.querySelector("#gate button")).toBeNull();
      vi.advanceTimersByTime(1);
    } finally {
      vi.useRealTimers();
    }
    expect(ui.estadoDeLaCuenta().estado).toBe("conectando");
    const boton = document.querySelector<HTMLButtonElement>("#gate button");
    expect(boton).not.toBeNull();
    expect(document.getElementById("cuenta-aviso")?.textContent).not.toBe("");
    boton?.click();
    await calma();
    expect(cancelar).toHaveBeenCalledTimes(1);
    expect(ui.estadoDeLaCuenta().estado).toBe("fuera");
    expect(document.getElementById("cuenta-aviso")?.textContent).toBe("");
    await ventanas(1);
  });

  it("la ventana del sistema que salió tarde: entra igual. Si ya entró alguien, esa sesión se tira", async () => {
    await cargar();
    chip().click();
    const quien = h.quien as QuienEspera;
    await contesta({ tipo: "no" });
    await ventanas(1);
    quien.alTarde(ENTRO);
    await calma();
    await entradas(1);
    quien.alTarde(ENTRO);
    await calma();
    await entradas(1);
  });

  it("empezó el show mientras se pedía: no se abre nada encima", async () => {
    await cargar();
    chip().click();
    h.show = true;
    await contesta({ tipo: "no" });
    expect(h.ventanas).toEqual([]);
  });
});

describe("con internet lento", () => {
  it("la pieza que no termina de bajar no deja Entrar sin respuesta: se abre la ventana de siempre, y la que llega tarde no pide nada", async () => {
    let llega: () => void = () => undefined;
    h.baja = new Promise((r) => (llega = r));
    await cargar(false);
    chip().click();
    expect(chip().getAttribute("aria-busy")).toBe("true");
    await calma();
    expect(h.ventanas).toEqual([]);
    await ventanas(1);
    expect(chip().hasAttribute("aria-busy")).toBe(false);
    llega();
    await calma();
    expect(h.pedidas).toBe(0);
    expect(h.ventanas).toHaveLength(1);
  });

  it("sin ninguna llave anotada en este navegador no se espera a la pieza: la ventana de siempre, como con la bandera apagada", async () => {
    localStorage.clear();
    // No baja nunca: si alguien la esperara, la ventana tardaría.
    h.baja = new Promise(() => undefined);
    await cargar(false);
    chip().click();
    await calma();
    expect(h.ventanas).toEqual([{ volverA: expect.anything() }]);
    expect([h.pedidas, chip().hasAttribute("aria-busy")]).toEqual([0, false]);
  });
});

describe("lo que pidió la portada", () => {
  it("esa llave ya no abre sola y no queda ninguna para ofrecer: la herramienta que llega después igual lo dice", async () => {
    localStorage.clear();
    await cargar(false);
    const { deLaEntrada } = await import("../entrar-con-la-huella/enganche");
    deLaEntrada.pidioLaPortada = true;
    chip().click();
    await vi.waitFor(() => expect(h.pedidas).toBe(1));
    deLaEntrada.pidioLaPortada = false;
    await contesta({ tipo: "no", cartel: "huellaFaltaGoogle" });
    await ventanas(1);
    expect(h.ventanas[0]?.cartel).toBe("huellaFaltaGoogle");
  });
});

describe("cuándo no se pide", () => {
  it("la ventana que se abre sin un toque en esta página, quien pidió otra cuenta y quien ya eligió con qué entra", async () => {
    const ui = await cargar();
    ui.pedirEntrar();
    await calma();
    await ventanas(1);
    await ui.openPicker({ sinHuella: true });
    await ventanas(2);
    await ui.entrar({ sinHuella: true });
    await ventanas(3);
    await ui.openPicker({ paso: "correo" });
    await ventanas(4);
    expect(h.pedidas).toBe(0);
    await ventanas(4);
  });

  it("en el show, con una ventana de entrar abierta, o con la sesión guardada que está volviendo", async () => {
    const ui = await cargar();
    h.show = true;
    void ui.openPicker();
    await calma();
    h.show = false;
    document.body.insertAdjacentHTML("beforeend", '<div class="ent-velo in-ventana"></div>');
    void ui.openPicker();
    await calma();
    expect(h.pedidas).toBe(0);
    vi.resetModules();
    document.querySelector(".ent-velo")?.remove();
    localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(SESION));
    const otra = await import("./wallet-ui");
    otra.initWalletUI();
    void otra.entrar();
    await calma();
    expect(h.pedidas).toBe(0);
  });

  it("con la bandera apagada, o en piloto sin su marca, todo como siempre", async () => {
    for (const valor of ["", "piloto"]) {
      vi.resetModules();
      vi.stubEnv("VITE_HUELLA_ENTRA", valor);
      const ui = await cargar(false);
      await ui.entrar();
      await calma();
    }
    await ventanas(2);
    expect(h.pedidas).toBe(0);
    expect(h.ventanas).toEqual([{}, {}]);
  });
});

describe("desde otra página", () => {
  it("puso la huella en Precios y no abrió: la ventana de entrar dice qué tocar, sin pedirla otra vez", async () => {
    const ui = await cargar();
    sessionStorage.setItem("tinkazo.ingreso.huella-cartel", `huellaFaltaGoogle ${Date.now()}`);
    ui.pedirEntrar();
    await ventanas(1);
    expect(h.ventanas[0]).toEqual({ sinHuella: true, cartel: "huellaFaltaGoogle" });
    ui.pedirEntrar();
    await ventanas(2);
    expect(h.ventanas[1]).toEqual({ sinHuella: true });
    expect(h.pedidas).toBe(0);
  });

  it("lo que se abrió con la huella en Precios entra al abrir la herramienta, una sola vez y solo si es de recién", async () => {
    const dejar = (hace: number): void => sessionStorage.setItem("tinkazo.ingreso.huella-paso", JSON.stringify({ cuando: Date.now() - hace, e: { ...ENTRO, sesion: `tk1.abc.${"m".repeat(43)}` } }));
    dejar(5_000);
    const ui = await cargar(false);
    await entradas(1);
    expect(ui.currentSession()?.name).toBe("Ana Flores");
    expect(sessionStorage.getItem("tinkazo.ingreso.huella-paso")).toBeNull();
    vi.resetModules();
    dejar(61_000);
    h.lista = false;
    await cargar();
    await entradas(1);
  });
});
