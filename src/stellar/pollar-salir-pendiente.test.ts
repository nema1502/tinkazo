// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El Salir que espera a otra pestaña ocupada (#655, `pollar-guardado.ts`): la pestaña de Salir sale en el acto y anota en el navegador
 * qué sesiones del kit hay que cerrar. Lo cumple la primera pestaña que vea a todas libres, aunque la de Salir se haya cerrado, y solo
 * cierra esas sesiones. Reloj falso: nada espera tiempo de verdad. El aviso al proveedor es de la billetera, simulada acá.
 */

const avisados = vi.hoisted(() => ({ sesiones: [] as string[], filas: [] as string[], hasta: null as Promise<void> | null }));
vi.mock("./wallet-pollar", () => ({
  cerrarSesionesBorradas: async (borradas: ReadonlyArray<{ id: string; fila: string }>) => {
    avisados.sesiones.push(...borradas.map((b) => b.id));
    avisados.filas.push(...borradas.map((b) => b.fila));
    await avisados.hasta;
  },
}));

type Guardado = typeof import("./pollar-guardado");
type Ocupada = typeof import("./pollar-ocupada");

let g: Guardado;
let o: Ocupada;

const FILA_DE_ANA = "pollar:huella:session";
const INTENCION = "tinkazo.pollar.intent.mainnet";
const OTRA = "tinkazo.pollar.ocupada.otra";

/** Lo que cada prueba deja oyendo en la ventana: se saca al terminar, así un módulo de una prueba anterior no oye lo de la siguiente. */
const oyentes: Array<[string, EventListenerOrEventListenerObject]> = [];

beforeEach(async () => {
  const agregar = globalThis.addEventListener.bind(globalThis);
  vi.spyOn(globalThis, "addEventListener").mockImplementation(((tipo: string, oyente: EventListenerOrEventListenerObject, opciones?: boolean | AddEventListenerOptions) => {
    oyentes.push([tipo, oyente]);
    agregar(tipo, oyente, opciones);
  }) as typeof globalThis.addEventListener);
  vi.useFakeTimers();
  vi.resetModules();
  localStorage.clear();
  avisados.sesiones = [];
  avisados.filas = [];
  avisados.hasta = null;
  g = await import("./pollar-guardado");
  o = await import("./pollar-ocupada");
  localStorage.setItem(FILA_DE_ANA, JSON.stringify({ clientSessionId: "de-ana" }));
  localStorage.setItem("pollar:huella:walletType", "google");
  localStorage.setItem(INTENCION, "google");
});

afterEach(() => {
  o.soltarLaMarca();
  for (const [tipo, oyente] of oyentes.splice(0)) globalThis.removeEventListener(tipo, oyente);
  vi.restoreAllMocks();
  localStorage.clear();
  vi.useRealTimers();
});

/** Otra pestaña está ocupada: su marca, renovada recién. */
const otraOcupada = (): void => localStorage.setItem(OTRA, String(Date.now()));
/** Otra pestaña espera con la cuenta sin usarla (una lista sellada que todavía no se sorteó): su marca, renovada recién. */
const otraEnReposo = (): void => localStorage.setItem(OTRA, o.EN_REPOSO + String(Date.now()));

/** La otra pestaña termina y borra su marca: esta lo oye. */
function otraTermina(): void {
  localStorage.removeItem(OTRA);
  window.dispatchEvent(new StorageEvent("storage", { key: OTRA, newValue: null }));
}

describe("un Salir con otra pestaña ocupada", () => {
  it("anota las sesiones que hay que cerrar sin borrar nada", () => {
    otraOcupada();
    expect(g.anotarSalirPendiente()).toEqual(["de-ana"]);
    expect(g.salirPendiente()).toEqual(["de-ana"]);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    expect(localStorage.getItem(INTENCION)).toBe("google");
    expect(g.sesionesQueSeCerraron()).toEqual([]);
  });

  it.each(["otra pestaña", "esta pestaña"])("si se cumple mientras alguien entra en %s, todavía sin sesión guardada, la marca de por dónde entró queda: es suya", (donde) => {
    otraOcupada();
    g.anotarSalirPendiente();
    if (donde === "otra pestaña") localStorage.setItem(OTRA, o.ENTRANDO + String(Date.now()));
    else {
      localStorage.removeItem(OTRA);
      o.mirarLaCuentaDeLaMarca(() => null, () => true);
    }
    g.cumplirElSalirPendiente();
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    expect(localStorage.getItem(INTENCION)).toBe("google");
    // Sin nadie entrando, la marca se va con la sesión.
    localStorage.removeItem(OTRA);
    o.mirarLaCuentaDeLaMarca(() => null, () => false);
    g.borrarLoDelProveedorGuardado(["de-ana"]);
    expect(localStorage.getItem(INTENCION)).toBeNull();
  });

  it("se cumple cuando la otra pestaña termina: cierra solo esas sesiones y lo dice a las otras pestañas", async () => {
    otraOcupada();
    g.anotarSalirPendiente();
    let termino = false;
    void g.cumplirElSalirCuandoSePueda().then(() => (termino = true));
    await vi.advanceTimersByTimeAsync(o.LATIDO_MS * 2);
    expect(termino).toBe(false);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    // Mientras tanto Beto entró en la otra red: su sesión tiene otro número.
    localStorage.setItem("pollar:otra:session", JSON.stringify({ clientSessionId: "de-beto" }));
    otraOcupada();
    otraTermina();
    await vi.advanceTimersByTimeAsync(0);
    expect(termino).toBe(true);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    expect(localStorage.getItem("pollar:huella:walletType")).toBeNull();
    expect(localStorage.getItem("pollar:otra:session")).not.toBeNull();
    // Queda la sesión de Beto: las marcas de por dónde entró son suyas.
    expect(localStorage.getItem(INTENCION)).toBe("google");
    expect(g.sesionesQueSeCerraron()).toEqual(["de-ana"]);
    expect(g.salirPendiente()).toEqual([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(avisados.sesiones).toEqual(["de-ana"]);
  });

  it("sin ninguna otra sesión, borra también las marcas de por dónde entró", async () => {
    otraOcupada();
    g.anotarSalirPendiente();
    void g.cumplirElSalirCuandoSePueda();
    otraTermina();
    await vi.advanceTimersByTimeAsync(0);
    expect(localStorage.getItem(INTENCION)).toBeNull();
  });

  it("se cumple cuando la marca de la otra pestaña vence sin aviso", async () => {
    otraOcupada();
    g.anotarSalirPendiente();
    let termino = false;
    void g.cumplirElSalirCuandoSePueda().then(() => (termino = true));
    await vi.advanceTimersByTimeAsync(o.VENCE_MS - o.LATIDO_MS);
    expect(termino).toBe(false);
    await vi.advanceTimersByTimeAsync(o.LATIDO_MS * 2);
    expect(termino).toBe(true);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("con una lista sellada en reposo en otra pestaña, a los 15 minutos lo cumple esa pestaña y no la de Salir", async () => {
    otraEnReposo();
    g.anotarSalirPendiente();
    let termino = false;
    void g.cumplirElSalirCuandoSePueda(o.TOPE_DE_LA_ESPERA_MS).then(() => (termino = true));
    for (let t = 0; t < o.TOPE_DE_LA_ESPERA_MS + o.LATIDO_MS * 2; t += o.LATIDO_MS) {
      otraEnReposo();
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
    }
    // La de Salir no le borra la sesión a la pestaña de la lista sellada: su pantalla seguiría con esa cuenta.
    expect(termino).toBe(false);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    // Esa pestaña lo cumple y la espera de la de Salir termina.
    localStorage.removeItem(g.SALIR_PENDIENTE);
    window.dispatchEvent(new StorageEvent("storage", { key: g.SALIR_PENDIENTE, newValue: null }));
    await vi.advanceTimersByTimeAsync(0);
    expect(termino).toBe(true);
  });

  it("si la pestaña de la lista sellada se cierra, su marca vence y la de Salir lo cumple", async () => {
    otraEnReposo();
    g.anotarSalirPendiente();
    let termino = false;
    void g.cumplirElSalirCuandoSePueda(o.TOPE_DE_LA_ESPERA_MS).then(() => (termino = true));
    for (let t = 0; t < o.TOPE_DE_LA_ESPERA_MS; t += o.LATIDO_MS) {
      otraEnReposo();
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
    }
    expect(termino).toBe(false);
    await vi.advanceTimersByTimeAsync(o.VENCE_MS + o.LATIDO_MS);
    expect(termino).toBe(true);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("si el reloj de la compu se atrasó después de anotarlo, no espera más que los 15 minutos (#718)", async () => {
    g.anotarSalirPendiente();
    const anotado = (en: number): void => localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en, sesiones: ["de-ana"] }));
    // Con una lista sellada en esta pestaña, solo el tope lo cumple.
    o.mirarSiEstaOcupada(() => true, true);
    anotado(Date.now());
    g.cumplirElSalirPendiente();
    expect(g.salirPendiente()).toEqual(["de-ana"]);
    anotado(Date.now() + 60 * 60_000);
    g.cumplirElSalirPendiente();
    expect(g.salirPendiente()).toEqual([]);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("pasados los 15 minutos, no lo cumple mientras otra pestaña está sorteando o pagando, y sí cuando termina", async () => {
    otraOcupada();
    g.anotarSalirPendiente();
    let termino = false;
    void g.cumplirElSalirCuandoSePueda(o.TOPE_DE_LA_ESPERA_MS).then(() => (termino = true));
    for (let t = 0; t < o.TOPE_DE_LA_ESPERA_MS + o.LATIDO_MS * 4; t += o.LATIDO_MS) {
      otraOcupada();
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
    }
    // Ni la pestaña de Salir ni otra le borran la sesión en medio del sorteo o del pago.
    expect(termino).toBe(false);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    expect(g.salirPendiente()).toEqual(["de-ana"]);
    otraTermina();
    await vi.advanceTimersByTimeAsync(0);
    expect(termino).toBe(true);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("si esta pestaña está ocupada, no lo cumple hasta que queda libre", async () => {
    let ocupada = true;
    o.mirarSiEstaOcupada(() => ocupada);
    o.latirLaMarca();
    // Lo anotó otra pestaña, que ya no está.
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    g.oirElSalirPendiente();
    await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    ocupada = false;
    o.latirLaMarca();
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    expect(g.salirPendiente()).toEqual([]);
  });

  it("si la pestaña de Salir se cerró, una página que abre después lo cumple al abrir", () => {
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    g.oirElSalirPendiente();
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    expect(g.sesionesQueSeCerraron()).toEqual(["de-ana"]);
  });

  it("una página abierta que oye el anotado lo cumple cuando la otra pestaña termina", async () => {
    g.oirElSalirPendiente();
    otraOcupada();
    g.anotarSalirPendiente();
    window.dispatchEvent(new StorageEvent("storage", { key: g.SALIR_PENDIENTE, newValue: localStorage.getItem(g.SALIR_PENDIENTE) }));
    await vi.advanceTimersByTimeAsync(0);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    otraTermina();
    await vi.advanceTimersByTimeAsync(0);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("si la otra pestaña se cierra, entrar ya se puede en el toque siguiente, sin esperar los 15 minutos", () => {
    otraOcupada();
    g.anotarSalirPendiente(true);
    expect(g.esperaUnSalir()).toBe(true);
    // Lo que hace la otra al cerrarse (`pagehide`): saca su marca.
    localStorage.removeItem(OTRA);
    expect(g.esperaUnSalir()).toBe(false);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("un cierre anotado para cambiar de cuenta lo dice hasta después de cumplirse, y un Salir de verdad manda", () => {
    const soltar = vi.fn(() => ({ cuenta: "GANA", cierre: Promise.resolve(false) }));
    g.alSoltarLaCuenta(soltar);
    g.alMirarLaCuentaAbierta((sesiones) => sesiones.includes("de-ana"));
    const paraCambiar = (): unknown => (g.soltarLaCuentaAbierta(["de-ana"]) as { paraCambiar?: true } | null)?.paraCambiar;
    const cumplir = (): void => {
      localStorage.removeItem(OTRA);
      g.cumplirElSalirPendiente();
      expect(g.salirPendiente()).toEqual([]);
      expect(g.sesionesQueSeCerraron()).toEqual(["de-ana"]);
    };
    const deNuevo = (): void => {
      localStorage.clear();
      localStorage.setItem(FILA_DE_ANA, JSON.stringify({ clientSessionId: "de-ana" }));
      otraOcupada();
    };
    deNuevo();
    g.anotarSalirPendiente(true);
    expect(paraCambiar()).toBe(true);
    cumplir();
    expect(paraCambiar()).toBe(true);
    // Con un Salir de verdad, antes o después, es un Salir.
    for (const orden of [[true, false], [false, true]]) {
      deNuevo();
      for (const cambio of orden) g.anotarSalirPendiente(cambio);
      expect(paraCambiar(), String(orden)).toBeUndefined();
      cumplir();
      expect(paraCambiar(), String(orden)).toBeUndefined();
    }
  });

  it.each([
    ["ana", undefined],
    ["beto", true],
    [undefined, true],
  ])("un Salir de %s pisa el cambio de cuenta de Ana solo si es ella, mientras espera y después de cumplirse", (quien, sigue) => {
    g.alSoltarLaCuenta(() => ({ cuenta: "GANA", cierre: Promise.resolve(false) }));
    g.alMirarLaCuentaAbierta((sesiones) => sesiones.includes("de-ana"));
    const paraCambiar = (): unknown => (g.soltarLaCuentaAbierta(["de-ana"]) as { paraCambiar?: true } | null)?.paraCambiar;
    const entra = (clientSessionId: string, userId?: string): void => localStorage.setItem(FILA_DE_ANA, JSON.stringify({ clientSessionId, userId }));
    const cumplir = (): void => {
      localStorage.removeItem(OTRA);
      g.cumplirElSalirPendiente();
      expect(g.salirPendiente()).toEqual([]);
    };
    // El cambio ya se cumplió, o todavía espera junto con el Salir.
    for (const cumplido of [true, false]) {
      localStorage.clear();
      entra("de-ana", "ana");
      otraOcupada();
      g.anotarSalirPendiente(true);
      if (cumplido) cumplir();
      expect(paraCambiar()).toBe(true);
      otraOcupada();
      entra("la-nueva", quien);
      g.anotarSalirPendiente();
      expect(paraCambiar()).toBe(sigue);
      expect(g.cambioDeLaPagina()).toBe(sigue ? "con-relevo" : null);
      cumplir();
      expect(g.sesionesQueSeCerraron()).toEqual(["de-ana", "la-nueva"]);
      expect(paraCambiar()).toBe(sigue);
      expect(g.cambioDeLaPagina()).toBe(sigue ? "con-relevo" : null);
    }
  });

  it.each([
    ["ana", "ana", "sin-relevo"],
    ["ana", "beto", "con-relevo"],
    ["ana", undefined, "con-relevo"],
    [undefined, "ana", "con-relevo"],
    [undefined, undefined, "con-relevo"],
  ])("tras el cambio de cuenta de %s entra %s: %s, y no cambia si esa también se cierra para cambiar", (suya, quien, dice) => {
    g.alMirarLaCuentaAbierta((sesiones) => sesiones.includes("de-ana"));
    const entra = (clientSessionId: string, userId?: string): void => localStorage.setItem(FILA_DE_ANA, JSON.stringify({ clientSessionId, userId }));
    const cambia = (): void => {
      otraOcupada();
      g.anotarSalirPendiente(true);
      localStorage.removeItem(OTRA);
      g.cumplirElSalirPendiente();
      expect(g.salirPendiente()).toEqual([]);
    };
    entra("de-ana", suya);
    cambia();
    expect(g.cambioDeLaPagina()).toBe("sin-relevo");
    entra("la-nueva", quien);
    expect(g.cambioDeLaPagina()).toBe(dice);
    cambia();
    expect(g.cambioDeLaPagina()).toBe(dice);
    // Si en el medio entró otra persona, que después vuelva la misma no lo borra.
    entra("de-beto", "beto");
    cambia();
    entra("la-de-despues", "ana");
    expect(g.cambioDeLaPagina()).toBe("con-relevo");
  });

  it("si lo cumplió otra pestaña, la espera termina sin borrar nada más", async () => {
    otraOcupada();
    g.anotarSalirPendiente();
    let termino = false;
    void g.cumplirElSalirCuandoSePueda().then(() => (termino = true));
    // La otra pestaña lo cumplió, y después entró Beto con una sesión nueva.
    localStorage.removeItem(g.SALIR_PENDIENTE);
    localStorage.setItem(FILA_DE_ANA, JSON.stringify({ clientSessionId: "de-beto" }));
    window.dispatchEvent(new StorageEvent("storage", { key: g.SALIR_PENDIENTE, newValue: null }));
    await vi.advanceTimersByTimeAsync(0);
    expect(termino).toBe(true);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
  });

  it("si la pestaña de Salir se cerró, la de la lista sellada lo cumple a los 15 minutos de anotado, aunque siga con la lista", async () => {
    // Esta pestaña es la de la lista sellada, que espera su sorteo. Como la página, deja su marca al sellar.
    o.mirarSiEstaOcupada(() => true, true);
    o.latirLaMarca();
    g.anotarSalirPendiente();
    g.oirElSalirPendiente();
    await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS - 1);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    expect(g.salirPendiente()).toEqual([]);
  });

  it("un segundo Salir anotado no corre el tope: cuenta desde el primero", async () => {
    otraOcupada();
    g.anotarSalirPendiente();
    const primero = Date.now();
    await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
    localStorage.setItem("pollar:otra:session", JSON.stringify({ clientSessionId: "de-beto" }));
    g.anotarSalirPendiente();
    expect(JSON.parse(localStorage.getItem(g.SALIR_PENDIENTE) ?? "{}")).toEqual({ en: primero, sesiones: ["de-ana", "de-beto"] });
  });

  it("pasado el tope, la pestaña que está usando la cuenta no lo cumple contra sí misma, y con la lista sellada en reposo sí", () => {
    let usando = true;
    let enReposo = false;
    o.mirarSiEstaOcupada(() => usando);
    o.mirarSiEstaOcupada(() => enReposo, true);
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now() - o.TOPE_DE_LA_ESPERA_MS - 1, sesiones: ["de-ana"] }));
    expect(g.cumplirElSalirPendiente()).toBeNull();
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    usando = false;
    enReposo = true;
    g.cumplirElSalirPendiente();
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("antes del tope, la lista sellada en reposo cuenta como ocupada", () => {
    o.mirarSiEstaOcupada(() => true, true);
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    expect(g.cumplirElSalirPendiente()).toBeNull();
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
  });

  it("una página que tiene abierta una de esas sesiones no lo cumple hasta que queda quieta", () => {
    let quieta = false;
    g.alMirarLaCuentaAbierta((sesiones) => sesiones.includes("de-ana"));
    g.mirarSiLaPaginaEstaQuieta(() => quieta);
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    expect(g.cumplirElSalirPendiente()).toBeNull();
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    expect(g.salirPendiente()).toEqual(["de-ana"]);
    quieta = true;
    g.cumplirElSalirPendiente();
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("pasado el tope, la página que tiene abierta una de esas sesiones sin estar quieta borra lo guardado y la suelta recién quieta", () => {
    let quieta: () => void = () => undefined;
    const soltadas: Array<{ sesiones: readonly string[]; borradas: number }> = [];
    const cumplidos: unknown[] = [];
    g.alMirarLaCuentaAbierta((sesiones) => sesiones.includes("de-ana"));
    g.mirarSiLaPaginaEstaQuieta(() => false, (f) => (quieta = f));
    g.alSoltarLaCuenta((sesiones, borradas) => {
      soltadas.push({ sesiones, borradas: borradas?.length ?? -1 });
      return { cuenta: "de-ana", cierre: Promise.resolve(false) };
    });
    g.alCumplirElSalir((soltada) => cumplidos.push(soltada.cuenta));
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now() - o.TOPE_DE_LA_ESPERA_MS - 1, sesiones: ["de-ana"] }));
    expect(g.cumplirElSalirPendiente()).toBeNull();
    // Lo guardado ya no está, y las otras pestañas se enteran.
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    expect(g.salirPendiente()).toEqual([]);
    expect(g.sesionesQueSeCerraron()).toEqual(["de-ana"]);
    // La cuenta de la página sigue en pie mientras la pantalla la muestra: ni se suelta ni se le avisa al proveedor.
    expect(soltadas).toEqual([]);
    expect(avisados.sesiones).toEqual([]);
    // Su kit la renovó mientras tanto: al soltarla tampoco queda guardada.
    localStorage.setItem(FILA_DE_ANA, JSON.stringify({ clientSessionId: "de-ana" }));
    quieta();
    expect(soltadas).toEqual([{ sesiones: ["de-ana"], borradas: 1 }]);
    expect(cumplidos).toEqual(["de-ana"]);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("una página sin ninguna de esas sesiones abierta lo cumple aunque no esté quieta", () => {
    g.alMirarLaCuentaAbierta(() => false);
    g.mirarSiLaPaginaEstaQuieta(() => false);
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    g.cumplirElSalirPendiente();
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });
});

describe("las pestañas quietas mientras un Salir anotado espera a otra ocupada", () => {
  /** Lo que se soltó en esta pestaña, y las cuentas con que se le avisó a la página para que se pinte sin ellas. */
  let soltadas: Array<{ sesiones: readonly string[]; borradas: unknown; como: unknown }>;
  let pintadas: Array<string | null>;
  let abierta: boolean;

  beforeEach(() => {
    soltadas = [];
    pintadas = [];
    abierta = true;
    g.alMirarLaCuentaAbierta((sesiones) => abierta && sesiones.includes("de-ana"));
    g.alSoltarLaCuenta((sesiones, borradas, como) => {
      if (!abierta) return null;
      abierta = false;
      soltadas.push({ sesiones, borradas, como });
      return { cuenta: "cuenta-de-ana", cierre: Promise.resolve(false) };
    });
    g.alCumplirElSalir((soltada) => pintadas.push(soltada.cuenta));
  });

  /** En otra pestaña se tocó Salir, con una tercera ocupada: esta lo oye. */
  function seAnotaElSalir(): void {
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    window.dispatchEvent(new StorageEvent("storage", { key: g.SALIR_PENDIENTE, newValue: localStorage.getItem(g.SALIR_PENDIENTE) }));
  }

  it.each([
    ["sorteando o pagando", otraOcupada],
    ["con una lista sellada", otraEnReposo],
  ])("con otra %s, una pestaña quieta suelta su cuenta en el acto, sin borrar lo guardado", (_que, otra) => {
    g.oirElSalirPendiente();
    otra();
    seAnotaElSalir();
    expect(soltadas).toEqual([{ sesiones: ["de-ana"], borradas: null, como: { sinBorrar: true } }]);
    expect(pintadas).toEqual(["cuenta-de-ana"]);
    // La otra pestaña sigue con la sesión: ni se borró ni se dijo que se cerró.
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    expect(g.sesionesQueSeCerraron()).toEqual([]);
    expect(g.salirPendiente()).toEqual(["de-ana"]);
    // Y cuando la otra termina, se cumple como siempre.
    otraTermina();
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    expect(soltadas).toHaveLength(1);
  });

  it("una pestaña que no está quieta la suelta recién cuando queda quieta", () => {
    let quieta = false;
    const cuando: Array<() => void> = [];
    g.mirarSiLaPaginaEstaQuieta(() => quieta, (f) => void cuando.push(f));
    g.oirElSalirPendiente();
    otraOcupada();
    seAnotaElSalir();
    // Pedirlo otra vez no suma otra espera.
    void g.cumplirElSalirCuandoSePueda();
    expect(cuando).toHaveLength(1);
    expect(soltadas).toEqual([]);
    expect(pintadas).toEqual([]);
    quieta = true;
    for (const f of cuando) f();
    expect(pintadas).toEqual(["cuenta-de-ana"]);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
  });

  it.each([
    ["sorteando o pagando", false],
    ["con una lista sellada", true],
  ])("una pestaña %s conserva la cuenta, y la suelta al terminar aunque otra siga ocupada", (_que, reposo) => {
    let ocupada = true;
    o.mirarSiEstaOcupada(() => ocupada, reposo);
    o.latirLaMarca();
    g.oirElSalirPendiente();
    otraOcupada();
    seAnotaElSalir();
    expect(soltadas).toEqual([]);
    ocupada = false;
    o.latirLaMarca();
    expect(soltadas).toHaveLength(1);
    expect(pintadas).toEqual(["cuenta-de-ana"]);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
  });

  describe("esta pestaña tiene una lista sellada que nadie sortea", () => {
    let usando: boolean;
    let sellada: boolean;
    let cuando: Array<() => void>;
    let apartadas: Array<{ sesiones: readonly string[]; conLaFila: boolean }>;

    beforeEach(() => {
      usando = false;
      sellada = true;
      cuando = [];
      apartadas = [];
      o.mirarSiEstaOcupada(() => usando);
      // Como la herramienta: ocupada mientras tenga la lista sellada, y nunca quieta hasta que el sorteo termina.
      o.mirarSiEstaOcupada(() => sellada && !usando, true);
      g.mirarSiLaPaginaEstaQuieta(() => !sellada, (f) => void cuando.push(f));
      g.alApartarLaCuenta((sesiones) => apartadas.push({ sesiones, conLaFila: localStorage.getItem(FILA_DE_ANA) !== null }));
      o.latirLaMarca();
      g.oirElSalirPendiente();
    });

    it("a los 15 minutos borra lo guardado y quien viene después puede entrar, pero conserva la cuenta para ese sorteo", async () => {
      seAnotaElSalir();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS - 1);
      expect(g.esperaUnSalir()).toBe(true);
      expect(apartadas).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
      expect(g.esperaUnSalir()).toBe(false);
      // Se apartó de lo guardado antes de borrarlo, y no se soltó: el sorteo sellado la necesita para guardarse.
      expect(apartadas).toEqual([{ sesiones: ["de-ana"], conLaFila: true }]);
      expect(soltadas).toEqual([]);
      expect(pintadas).toEqual([]);
      // Tarde lo que tarde, y se suelta cuando el sorteo termina y se cierra el resultado.
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS * 4);
      expect(soltadas).toEqual([]);
      sellada = false;
      for (const f of cuando) f();
      expect(soltadas).toHaveLength(1);
      expect(soltadas[0]?.como).toEqual({ soloSiEsUna: true });
      expect(pintadas).toEqual(["cuenta-de-ana"]);
    });

    it("si la aparta sin estar ocupada, las otras pestañas también se enteran de que la conserva: nadie se la cierra al proveedor", async () => {
      // Ni una lista sellada ni un pago, pero la página no está quieta (alguien entra, por ejemplo). Otra espera con su lista sellada.
      sellada = false;
      g.mirarSiLaPaginaEstaQuieta(() => false, (f) => void cuando.push(f));
      o.mirarLaCuentaDeLaMarca(() => (apartadas.length > 0 ? "de-ana" : null), () => false);
      o.latirLaMarca();
      otraEnReposo();
      seAnotaElSalir();
      const marcas = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith(o.MARCA_OCUPADA) && k !== OTRA).map((k) => localStorage.getItem(k) ?? "");
      expect(marcas()).toEqual([]);
      g.cumplirElSalirPendiente(true);
      expect(apartadas).toHaveLength(1);
      expect(marcas()).toEqual([`${o.APARTE}${Date.now()}:de-ana`]);
    });

    it("si a los 15 minutos está sorteando o pagando, no toca nada, tarde lo que tarde", async () => {
      seAnotaElSalir();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS - 1);
      usando = true;
      o.latirLaMarca();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS * 2);
      expect(soltadas).toEqual([]);
      expect(apartadas).toEqual([]);
      expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    });

    it("con otra pestaña sellada que no aparta su cuenta (se congeló), no le borra la sesión: lo cumple cuando esa termina", async () => {
      otraEnReposo();
      seAnotaElSalir();
      for (let t = 0; t < o.TOPE_DE_LA_ESPERA_MS + o.LATIDO_MS * 2; t += o.LATIDO_MS) {
        otraEnReposo();
        await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
      }
      expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
      expect(soltadas).toEqual([]);
      otraTermina();
      expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
      expect(soltadas).toEqual([]);
    });
  });

  it("con listas selladas en dos pestañas abiertas, a los 15 minutos se cumple igual, las dos conservan su cuenta y al proveedor se le avisa recién al final", async () => {
    /** Una pestaña de verdad, con sus propios módulos, que comparte el almacén: Ana selló una lista ahí y nadie la sortea. */
    async function pestana(): Promise<{ g: Guardado; o: Ocupada; soltadas: number; aparte: boolean; sellada: boolean; cuando: Array<() => void> }> {
      vi.resetModules();
      const p = { g: await import("./pollar-guardado"), o: await import("./pollar-ocupada"), soltadas: 0, aparte: false, sellada: true, cuando: [] as Array<() => void> };
      p.g.alMirarLaCuentaAbierta((sesiones) => p.soltadas === 0 && sesiones.includes("de-ana"));
      p.g.alApartarLaCuenta(() => {
        // Su kit todavía tiene la sesión: nadie le borró la fila antes.
        expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
        p.aparte = true;
      });
      p.g.alSoltarLaCuenta(() => {
        p.soltadas++;
        p.o.actualizarLaMarca();
        return { cuenta: "cuenta-de-ana", cierre: Promise.resolve(false) };
      });
      p.o.mirarLaCuentaDeLaMarca(() => (p.aparte && p.soltadas === 0 ? "de-ana" : null), () => false);
      p.o.mirarSiEstaOcupada(() => p.sellada, true);
      p.g.mirarSiLaPaginaEstaQuieta(() => !p.sellada, (f) => void p.cuando.push(f));
      p.o.latirLaMarca();
      p.g.oirElSalirPendiente();
      return p;
    }
    const [una, dos] = [await pestana(), await pestana()];
    try {
      seAnotaElSalir();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS - 1);
      expect(una.g.esperaUnSalir()).toBe(true);
      expect(una.aparte || dos.aparte).toBe(false);
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS * 2);
      // Quien viene después puede entrar, y ninguna de las dos perdió la cuenta con que selló.
      expect(una.g.esperaUnSalir()).toBe(false);
      expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
      expect([una.aparte, dos.aparte]).toEqual([true, true]);
      expect(una.soltadas + dos.soltadas).toBe(0);
      expect(avisados.sesiones).toEqual([]);
      // Termina la que lo cumplió: suelta la suya, y el proveedor no cierra la sesión que la otra todavía usa.
      const [cumplio, queda] = una.cuando.length > 0 ? [una, dos] : [dos, una];
      cumplio.sellada = false;
      cumplio.o.latirLaMarca();
      for (const f of cumplio.cuando) f();
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS * 4);
      expect(cumplio.soltadas).toBe(1);
      expect(avisados.sesiones).toEqual([]);
      // La otra ya sorteó y el resultado sigue en pantalla: todavía la tiene. Se avisa recién cuando la suelta.
      queda.sellada = false;
      queda.o.latirLaMarca();
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS * 4);
      expect(avisados.sesiones).toEqual([]);
      queda.g.soltarLaCuentaAbierta(["de-ana"], null);
      expect(queda.soltadas).toBe(1);
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
      expect(avisados.sesiones).toEqual(["de-ana"]);
    } finally {
      una.o.soltarLaMarca();
      dos.o.soltarLaMarca();
    }
  });

  it("la que esperó a otra para avisarle al proveedor deja su marca hasta que ese aviso termina", async () => {
    let terminar: () => void = () => undefined;
    avisados.hasta = new Promise<void>((listo) => (terminar = listo));
    /** Las marcas que ve otra pestaña: con una de estas viva, no borra la llave con que se firma el aviso. */
    const marcas = (): Array<string | null> => Object.keys(localStorage).filter((k) => k.startsWith(o.MARCA_OCUPADA)).map((k) => localStorage.getItem(k));
    localStorage.setItem(OTRA, `${o.APARTE}${Date.now()}:de-ana`);
    g.cerrarElProveedorDeEsteNavegador(["de-ana"]);
    // Mientras espera a la otra no deja ninguna: si no, dos que esperan se esperarían para siempre.
    expect(marcas()).toHaveLength(1);
    localStorage.removeItem(OTRA);
    await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
    await vi.waitFor(() => expect(avisados.sesiones).toEqual(["de-ana"]));
    expect(marcas()).toEqual([expect.stringMatching(/^aparte:\d+:de-ana$/)]);
    // El latido no la borra en medio: la renueva, y a los dos minutos sigue valiendo.
    await vi.advanceTimersByTimeAsync(o.LATIDO_MS * 4);
    expect(marcas()).toEqual([expect.stringMatching(/^aparte:\d+:de-ana$/)]);
    expect(Date.now() - Number(marcas()[0]?.split(":")[1])).toBeLessThanOrEqual(o.LATIDO_MS);
    terminar();
    await vi.waitFor(() => expect(marcas()).toEqual([]));
  });

  it("si la pestaña que conserva la cuenta se cierra de golpe, al proveedor se le avisa con la sesión como quedó en su última renovación", async () => {
    const renovada = JSON.stringify({ clientSessionId: "de-ana", renovacion: 2 });
    localStorage.setItem(OTRA, `${o.APARTE}${Date.now()}:de-ana`);
    g.cerrarElProveedorDeEsteNavegador(["de-ana"]);
    expect(avisados.filas).toEqual([]);
    // La otra renueva la suya, y pasa por el canal también la de otra persona: esa no es de este Salir.
    const canal = new BroadcastChannel("tinkazo.pollar.aparte");
    try {
      const oyo = new Promise<void>((listo) => {
        const testigo = new BroadcastChannel("tinkazo.pollar.aparte");
        let van = 0;
        testigo.onmessage = () => {
          if (++van < 2) return;
          testigo.close();
          listo();
        };
      });
      canal.postMessage({ clave: FILA_DE_ANA, fila: renovada });
      canal.postMessage({ clave: FILA_DE_ANA, fila: JSON.stringify({ clientSessionId: "de-beto" }) });
      await oyo;
    } finally {
      canal.close();
    }
    // Se cerró sin avisar: su marca vence.
    await vi.advanceTimersByTimeAsync(o.VENCE_MS + o.LATIDO_MS);
    await vi.waitFor(() => expect(avisados.filas).toEqual([renovada]));
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("si esta también la conservaba y la renovó, el aviso que espera a la otra sale con la renovada", async () => {
    const renovada = JSON.stringify({ clientSessionId: "de-ana", renovacion: 2 });
    const kit = { getAuthState: () => ({ session: { clientSessionId: "de-ana" } }) } as { _storage?: import("./pollar-guardado").AlmacenDelKit };
    const cuando: Array<() => void> = [];
    g.mirarSiLaPaginaEstaQuieta(() => false, (f) => void cuando.push(f));
    g.alSoltarLaCuenta(() => {
      g.cerrarLoApartado(kit);
      return { cuenta: "cuenta-de-ana", cierre: Promise.resolve(false) };
    });
    localStorage.setItem(OTRA, `${o.APARTE}${Date.now()}:de-ana`);
    g.apartarElCliente(kit);
    g.cerrarElProveedorDeEsteNavegador(["de-ana"], true);
    // Con lo guardado ya borrado, su kit renueva: la fila que se borró deja de servir. Después cierran el resultado y la suelta.
    await kit._storage?.set(FILA_DE_ANA, renovada);
    expect(cuando).toHaveLength(1);
    for (const f of cuando) f();
    expect(pintadas).toEqual(["cuenta-de-ana"]);
    expect(avisados.filas).toEqual([]);
    localStorage.removeItem(OTRA);
    await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
    await vi.waitFor(() => expect(avisados.filas).toEqual([renovada]));
  });

  it("si al cumplirse otra la conserva y esta está pagando, la suelta cuando termina y la página se pinta sin ella", async () => {
    let terminar: () => void = () => undefined;
    let enMedio: Promise<void> | null = new Promise<void>((r) => (terminar = r));
    g.alSoltarLaCuenta((_sesiones, _borradas, como) => {
      if (enMedio) return { termina: enMedio };
      expect(como).toEqual({ sinBorrar: true });
      abierta = false;
      return { cuenta: "cuenta-de-ana", cierre: Promise.resolve(false) };
    });
    localStorage.setItem(OTRA, `${o.APARTE}${Date.now()}:de-ana`);
    expect(g.cerrarElProveedorDeEsteNavegador(["de-ana"])).toBeNull();
    expect(pintadas).toEqual([]);
    enMedio = null;
    terminar();
    await vi.advanceTimersByTimeAsync(0);
    expect(pintadas).toEqual(["cuenta-de-ana"]);
  });

  it("si la billetera dice que está en medio de algo, la suelta cuando termina", async () => {
    let terminar: () => void = () => undefined;
    let enMedio: Promise<void> | null = new Promise<void>((r) => (terminar = r));
    g.alSoltarLaCuenta(() => {
      if (enMedio) return { termina: enMedio };
      abierta = false;
      return { cuenta: "cuenta-de-ana", cierre: Promise.resolve(false) };
    });
    g.oirElSalirPendiente();
    otraOcupada();
    seAnotaElSalir();
    expect(pintadas).toEqual([]);
    enMedio = null;
    terminar();
    await vi.advanceTimersByTimeAsync(0);
    expect(pintadas).toEqual(["cuenta-de-ana"]);
  });

  it("una pestaña congelada, que no oyó nada, la suelta al volver", () => {
    g.oirElSalirPendiente();
    otraOcupada();
    localStorage.setItem(g.SALIR_PENDIENTE, JSON.stringify({ en: Date.now(), sesiones: ["de-ana"] }));
    expect(soltadas).toEqual([]);
    window.dispatchEvent(new Event("pageshow"));
    expect(pintadas).toEqual(["cuenta-de-ana"]);
  });

  it("con la cuenta de quien entró después no se suelta nada", () => {
    g.alMirarLaCuentaAbierta((sesiones) => sesiones.includes("de-beto"));
    g.oirElSalirPendiente();
    otraOcupada();
    seAnotaElSalir();
    expect(soltadas).toEqual([]);
  });
});

describe("mientras un Salir anotado espera", () => {
  it("un cliente nuevo no ve las sesiones anotadas ni las cerradas, y sí la de quien entró después", async () => {
    otraOcupada();
    g.anotarSalirPendiente();
    localStorage.setItem("pollar:otra:session", JSON.stringify({ clientSessionId: "de-beto" }));
    const almacen = g.almacenSinLoAnotado();
    expect(await almacen.get(FILA_DE_ANA)).toBeNull();
    expect(await almacen.get("pollar:otra:session")).toBe(JSON.stringify({ clientSessionId: "de-beto" }));
    // Lo que no es una sesión pasa como está.
    expect(await almacen.get("pollar:huella:walletType")).toBe("google");
    // Sigue guardada: la otra pestaña la usa.
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    localStorage.setItem(g.SE_CERRO_EL_PROVEEDOR, JSON.stringify({ en: Date.now(), sesiones: ["de-beto"] }));
    expect(await almacen.get("pollar:otra:session")).toBeNull();
  });

  it("entrar con la cuenta del proveedor espera si otra pestaña sigue ocupada, y si ya se puede, lo cumple antes", () => {
    expect(g.esperaUnSalir()).toBe(false);
    otraOcupada();
    g.anotarSalirPendiente();
    expect(g.esperaUnSalir()).toBe(true);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    localStorage.removeItem(OTRA);
    expect(g.esperaUnSalir()).toBe(false);
    expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
  });

  it("también espera a una lista sellada: con la sesión borrada o cambiada, esa pestaña no podría sortear", () => {
    otraEnReposo();
    g.anotarSalirPendiente();
    expect(g.esperaUnSalir()).toBe(true);
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
  });

  it("todos los avisos valen también para una lista sellada: ninguno dice que haya un sorteo o un pago en curso", async () => {
    const { T } = await import("../i18n");
    const { TEXTOS_EQUIPOS } = await import("../equipos/textos");
    const { TEXTOS_LIMITE } = await import("../campana/limite");
    const avisos = (lengua: "es" | "en"): unknown[] => [
      T[lengua].salirEsperaOtraPestana,
      T[lengua].entrarEsperaUnSalir,
      TEXTOS_EQUIPOS[lengua].eqpEsperaOtraPestana,
      TEXTOS_LIMITE[lengua].lmOtraPestana,
    ];
    for (const aviso of avisos("es")) {
      expect(aviso).toContain("un sorteo o un pago sin terminar");
      expect(aviso).not.toContain("en curso");
    }
    for (const aviso of avisos("en")) {
      expect(aviso).toContain("an unfinished draw or payment");
      expect(aviso).not.toContain("in progress");
    }
    // Quien se anota desde el celular tiene la salida corta, que es cerrar esa pestaña: con apuro, 15 minutos no es una salida. Quien
    // quiere entrar en los demás lugares sabe más o menos desde cuándo puede, y es el tope que cumple el código (si el navegador durmió esa pestaña,
    // puede tardar un poco más). Quien sale no: a los 15 minutos ya entra otra
    // persona, pero la pestaña con la lista sellada conserva su cuenta hasta que termina o se cierra, y eso es lo que se le dice.
    const minutos = `${o.TOPE_DE_LA_ESPERA_MS / 60_000} minut`;
    for (const lengua of ["es", "en"] as const) {
      const [alSalir, alEntrarAca, enEquipos, alAnotarse] = avisos(lengua);
      expect(alAnotarse).toContain(lengua === "es" ? "Si nadie lo va a terminar, cerrá esa pestaña." : "If nobody is going to finish it, close that tab.");
      expect(alAnotarse).not.toContain("minut");
      for (const aviso of [alEntrarAca, enEquipos]) expect(aviso).toContain(`${lengua === "es" ? "en unos" : "in about"} ${minutos}`);
      expect(alSalir).not.toContain("minut");
    }
    expect(T.es.salirEsperaOtraPestana).toContain("cerrá esa pestaña");
    expect(T.en.salirEsperaOtraPestana).toContain("close that tab");
    // También puede ser un sorteo que ya se mostró y falta guardar: se dice, con guardarlo antes de cerrar la pestaña.
    for (const aviso of [T.es.salirEsperaOtraPestana, T.es.entrarEsperaUnSalir]) expect(aviso).toContain("un sorteo sin guardar");
    for (const aviso of [T.en.salirEsperaOtraPestana, T.en.entrarEsperaUnSalir]) expect(aviso).toContain("a draw not saved yet");
    expect(T.es.salirEsperaOtraPestana).toContain("guardá el sorteo si falta y cerrá");
    expect(T.en.salirEsperaOtraPestana).toContain("save the draw if needed and close");
    // Quien quiere cambiar de cuenta no anotó ningún Salir: acá no hay tope de 15 minutos, y una lista sellada puede quedar así. Primero
    // terminar, y cerrar solo si nadie lo va a hacer: esa pestaña puede estar sorteando delante de todos. Corto: tapa la pantalla de un celular.
    for (const [lengua, salida] of [["es", "Terminalo o guardalo ahí y probá de nuevo. Si nadie lo va a terminar, cerrala."], ["en", "Finish or save it there and try again. If nobody will, close that tab."]] as const) {
      const dice = String(T[lengua].cambiarEsperaOtraPestana);
      expect(dice.endsWith(salida)).toBe(true);
      expect(dice.length).toBeLessThanOrEqual(120);
      expect(dice).not.toContain("minut");
    }
  });
});
