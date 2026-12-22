// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El Salir que espera a otra pestaña ocupada (#655, `pollar-guardado.ts`): la pestaña de Salir sale en el acto y anota en el navegador
 * qué sesiones del kit hay que cerrar. Lo cumple la primera pestaña que vea a todas libres, aunque la de Salir se haya cerrado, y solo
 * cierra esas sesiones. Reloj falso: nada espera tiempo de verdad. El aviso al proveedor es de la billetera, simulada acá.
 */

const avisados = vi.hoisted(() => ({ sesiones: [] as string[] }));
vi.mock("./wallet-pollar", () => ({
  cerrarSesionesBorradas: async (borradas: ReadonlyArray<{ id: string }>) => {
    avisados.sesiones.push(...borradas.map((b) => b.id));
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
    // Recién sellada: puede estar esperando su número.
    usando = false;
    enReposo = true;
    o.latirLaMarca();
    expect(g.cumplirElSalirPendiente()).toBeNull();
    expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    vi.advanceTimersByTime(o.TOPE_DEL_REPOSO_MS);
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

    beforeEach(() => {
      usando = false;
      o.mirarSiEstaOcupada(() => usando);
      // Como la herramienta: ocupada mientras la página tenga la cuenta con la lista sellada, y nunca quieta salvo por el tope del reposo.
      o.mirarSiEstaOcupada(() => abierta && !usando, true);
      g.mirarSiLaPaginaEstaQuieta(() => o.enReposoHaceMucho(), () => undefined);
      o.latirLaMarca();
      g.oirElSalirPendiente();
    });

    it("a los 15 minutos suelta la cuenta, borra lo guardado y quien viene después puede entrar", async () => {
      seAnotaElSalir();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS - 1);
      expect(soltadas).toEqual([]);
      expect(g.esperaUnSalir()).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      expect(soltadas).toHaveLength(1);
      expect(pintadas).toEqual(["cuenta-de-ana"]);
      expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
      expect(g.esperaUnSalir()).toBe(false);
    });

    it("si se selló después de Salir, los 15 minutos cuentan desde ahí: no la corta esperando su número", async () => {
      seAnotaElSalir();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS - 60_000);
      // Pasa al premio siguiente: el toque de Sellar usa la cuenta, y queda otra lista sellada.
      usando = true;
      o.latirLaMarca();
      usando = false;
      o.latirLaMarca();
      await vi.advanceTimersByTimeAsync(o.TOPE_DEL_REPOSO_MS - 1);
      expect(soltadas).toEqual([]);
      expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
      await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
      expect(pintadas).toEqual(["cuenta-de-ana"]);
      expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    });

    it("si a los 15 minutos está sorteando o pagando, no la corta, tarde lo que tarde", async () => {
      seAnotaElSalir();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS - 1);
      usando = true;
      o.latirLaMarca();
      await vi.advanceTimersByTimeAsync(o.TOPE_DE_LA_ESPERA_MS * 2);
      expect(soltadas).toEqual([]);
      expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
    });

    it("con otra pestaña que también tiene una lista sellada, suelta solo la suya y lo guardado queda para la otra", async () => {
      otraEnReposo();
      seAnotaElSalir();
      for (let t = 0; t < o.TOPE_DE_LA_ESPERA_MS; t += o.LATIDO_MS) {
        otraEnReposo();
        await vi.advanceTimersByTimeAsync(o.LATIDO_MS);
      }
      expect(soltadas).toEqual([{ sesiones: ["de-ana"], borradas: null, como: { sinBorrar: true } }]);
      expect(pintadas).toEqual(["cuenta-de-ana"]);
      // La otra pudo haber sellado recién: su sesión sigue.
      expect(localStorage.getItem(FILA_DE_ANA)).not.toBeNull();
      otraTermina();
      expect(localStorage.getItem(FILA_DE_ANA)).toBeNull();
    });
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
      TEXTOS_LIMITE[lengua].lmOtraPestana1,
    ];
    for (const aviso of avisos("es")) {
      expect(aviso).toContain("un sorteo o un pago sin terminar");
      expect(aviso).not.toContain("en curso");
    }
    for (const aviso of avisos("en")) {
      expect(aviso).toContain("an unfinished draw or payment");
      expect(aviso).not.toContain("in progress");
    }
    // Los dos que esperan sin una cuenta que baja dicen también el tope, el mismo que cumple el código.
    const minutos = `${o.TOPE_DEL_REPOSO_MS / 60_000} minut`;
    for (const clave of ["salirEsperaOtraPestana", "entrarEsperaUnSalir"] as const) {
      expect(T.es[clave]).toContain(minutos);
      expect(T.en[clave]).toContain(minutos);
    }
  });
});
