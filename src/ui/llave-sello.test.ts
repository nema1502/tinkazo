// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { marcaPara } from "../llave/dueno";
import { textoDelPermiso } from "../llave/permiso-textos";
import { textoDeLaLlave, type ClaveDeLaLlave } from "../llave/textos";
import { lineaDelIncierto } from "../llave/vista";

/**
 * El botón de sellar con la llave (`llave-sello.ts`, paquete F, vuelta 1 de la revisión): nunca queda en Revisando sin salida
 * (el módulo que no baja tiene tope), al soltar Revisando se apaga igual que con la lista de siempre, y un toque que solo
 * pregunta por un sello que pudo salir no pide la huella.
 */

const h = vi.hoisted(() => ({
  /** Si la lista quedó cerrada, y cuántas veces se sacó la línea de la tecla. */
  cerrada: false,
  lineaAfuera: 0,
  nombres: ["Ana", "Beto"] as string[],
  cargar: (() => new Promise(() => undefined)) as () => Promise<unknown>,
  lp: null as unknown,
  alCrear: vi.fn(),
  historia: [] as Array<Record<string, unknown>>,
  deCampana: false,
  campanaCambiada: false,
  pendienteDeHoy: false,
  contados: [] as Array<[string, Record<string, unknown>]>,
  /** Quién está adentro del sitio. */
  quien: "GAAA",
  /** Lo que tarda en mirarse el aparato. */
  aparato: (async () => ({ enApp: false, puedeSellar: true, tipo: "celular" })) as () => Promise<unknown>,
  /** El cupón y la compra con la llave (#552): cuántas veces se adelantó y se pidió, y lo que contesta. */
  adelantos: 0,
  pedidosDeLoComprado: 0,
  loComprado: (async () => null) as () => Promise<unknown>,
  cupones: 0,
  /** La red de la llave del armado, lo que la precarga pidió bajar y lo que contesta el portero de la bolsa única (#570). */
  redLlave: "testnet" as "testnet" | "mainnet",
  /** La etiqueta de la sesión de la página. */
  etiqueta: "google",
  precargas: [] as unknown[],
  bolsa: false as boolean | "no-se-sabe",
  preguntasDeLaBolsa: 0,
  /** La prueba que corre: cuenta una por prueba (`deEstaPrueba`). */
  prueba: 0,
  /** Lo que contesta la red cuando se le pregunta por un sello, y el paso que dice mientras. */
  resolver: (async () => ({ estado: "no-se-sabe", error: null })) as (paso?: (p: string) => void) => Promise<unknown>,
}));
vi.mock("./llave-comprado", () => ({
  adelantarLoComprado: () => void h.adelantos++,
  loCompradoConLaLlave: () => {
    h.pedidosDeLoComprado++;
    return h.loComprado();
  },
  abrirCuponConLaLlave: async () => {
    h.cupones++;
    return false;
  },
}));

/** La cuenta de sellar de este aparato: una C de verdad (la forma que toma el módulo). */
const C_DE_PRUEBA = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
/** Un sello guardado de esta lista, con la forma entera que lee el módulo (`pendiente.ts`). */
const filaDelSello = (huella: string, desde = Date.now()): Record<string, unknown> => ({ cuenta: C_DE_PRUEBA, huella, cantidad: 2, ganadores: 1, meta: "Una mochila", ronda: 7, nonce: "1", vence: 100, func: "AAAA", auth: "BBBB", desde });
/** Una marca de firmando de otra pestaña para esta lista. */
const marcaDe = (huella: string, pestana: string): Record<string, unknown> => ({ cuenta: C_DE_PRUEBA, huella, desde: Date.now(), pestana });

vi.mock("../llave/bandera", () => ({ armadoDeLlave: () => "1", redDeLaLlave: () => h.redLlave }));
vi.mock("../llave/rp", () => ({ rpDeLaLlave: () => ({ rpId: "localhost", origenes: ["http://localhost:3000"], red: h.redLlave }) }));
vi.mock("../llave/carga", () => ({
  cargarLlave: () => h.cargar(),
  llaveCargada: () => (h.lp ? { laLlaveDeLaPagina: (_: unknown, o: unknown) => { h.alCrear(o); return h.lp; }, contextoDelArmado: () => null } : null),
  precargarLlave: (c: unknown) => void h.precargas.push(c),
}));
vi.mock("./bolsa-del-portero", () => ({
  preguntarLaBolsaUnica: async () => {
    h.preguntasDeLaBolsa++;
    return h.bolsa;
  },
}));
vi.mock("../stellar/patrocinio-config", async (original) => ({ ...(await original<typeof import("../stellar/patrocinio-config")>()), configDelPortero: () => ({ url: "https://portero.example.org" }) }));
vi.mock("../llave/dispositivo", () => ({ revisarAparato: () => h.aparato() }));
vi.mock("../campana/en-curso", () => ({ esListaDeCampana: () => h.deCampana, listaCambiadaDeLaCampana: () => h.campanaCambiada }));
vi.mock("./sello-seguro", () => ({ leerPendiente: () => (h.pendienteDeHoy ? { intento: { round: 1 }, premio: "" } : null) }));
vi.mock("../contar", () => ({
  contar: (e: string, p: Record<string, unknown>) => void h.contados.push([e, p]),
  errorContable: (c: string) => c,
}));
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false }));
vi.mock("./anchor", () => ({ hideTxStatus: () => void h.lineaAfuera++, resolverSelloEnLaRed: (_i: unknown, paso?: (p: string) => void) => h.resolver(paso), showTxStatus: () => undefined, stepLabel: (paso: string) => paso }));
vi.mock("./cuenta-abierta", () => ({ viaDe: () => "google" }));
vi.mock("./modo-ui", () => ({
  pasarAModo: () => undefined,
  puedeCambiarDeModo: () => true,
  // La confirmación de la primera vez en Oficial, como la de verdad: solo en Oficial y hasta que se confirma en este navegador.
  haceFaltaConfirmar: (red: string, visto: boolean) => red === "mainnet" && !visto,
  yaConfirmoPrimerOficial: () => localStorage.getItem("tinkazo.oficial.confirmado") !== null,
  marcarPrimerOficial: () => localStorage.setItem("tinkazo.oficial.confirmado", "1"),
}));
// Con `quien` vacío no hay nadie adentro: la persona salió.
vi.mock("./wallet-ui", () => ({ cerrarSesion: () => undefined, claveDeSellar: () => "freeze", currentSession: () => (h.quien ? { address: h.quien, label: h.etiqueta } : null) }));
vi.mock("./participants", () => ({ cerrarLista: (v: boolean) => void (h.cerrada = v), listaBloqueada: () => false, parseNames: () => h.nombres }));
vi.mock("./turnos", () => ({ amigoRepetido: () => null, ordenNoCabe: () => false }));
vi.mock("../modos/bandera", () => ({ modesVisible: () => false }));
/** Cómo baja Mis sorteos. Lo cambia una prueba, y siempre se registra la misma fábrica: ver `bajaAsi` en `freeze-llave.test.ts`. */
const misSorteos = vi.hoisted(() => ({ bajan: null as null | (() => unknown) }));
vi.mock("./history", () => (misSorteos.bajan ? misSorteos.bajan() : { historyOf: () => h.historia }) as Record<string, unknown>);
function misSorteosBajanAsi(fabrica: (() => unknown) | null): void {
  misSorteos.bajan = fabrica;
  vi.doMock("./history", () => (misSorteos.bajan ? misSorteos.bajan() : { historyOf: () => h.historia }) as Record<string, unknown>);
}
// En Oficial, lo de fondo pregunta si la cuenta del proveedor está activada: acá no se sabe nunca.
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { estadoOficial: async () => ({ activacion: "no-se-sabe" }) } }));

/** Lo que `freeze.ts` le da a la llave, sin nada de la página de verdad. */
function paginaFalsa() {
  return {
    sellada: [] as Array<Record<string, unknown>>,
    repuestos: [] as Array<[string, number]>,
    retomadas: [] as Array<Record<string, unknown>>,
    puedeSellar: () => true,
    nombres: () => h.nombres,
    premio: () => "Una mochila",
    ganadores: () => 1,
    cerrarLista: (_cerrada: boolean): void => undefined,
    marcarSellado: () => undefined,
    marcarMandando: () => undefined,
    soltarLoPedido: () => undefined,
    // Como la página de verdad con la grande pedida (`?grande=1`, fuera del stand y el ensayo): la quiere.
    pedirLaGrande: (_c: boolean): boolean => true,
    sellar: () => undefined,
    reponerCampos(premio: string, ganadores: number) {
      this.repuestos.push([premio, ganadores]);
    },
    alQuedarSellada(d: Record<string, unknown>) {
      this.sellada.push(d);
    },
    retomarSellada(e: unknown) {
      this.retomadas.push(e as Record<string, unknown>);
    },
  };
}

/** Una llave de la página de mentira: el camino de la llave, con su estado del botón y su toque. */
function llaveFalsa(
  o: {
    estado?: () => "revisando" | "listo";
    tocar?: (lista: unknown, alDesbloquear: () => void, alPreguntar?: () => void, alPedirDesbloqueo?: () => void, sinHuella?: boolean) => Promise<unknown> | null;
    camino?: (d: { yaSello: boolean; cuentaDelProveedorActiva: boolean; bolsaUnica?: boolean }) => string;
    seguir?: () => Promise<unknown>;
    vigilar?: (datos: () => unknown) => void;
    abrir?: (acciones?: { sinLista?: boolean; ahoraNo?: () => void }) => void;
    fallos?: Array<[string, unknown]>;
    primeraVez?: () => boolean;
    sinRevision?: () => boolean;
    idioma?: () => "es" | "en";
    permiso?: { enOtraPestana?: () => void; sinHuella: () => boolean; seOfrece: () => boolean; pedir: (a: Record<string, unknown>, sigue: () => boolean) => Promise<boolean> };
  } = {},
) {
  return {
    camino: o.camino ?? (() => "llave"),
    vigilar: o.vigilar ?? (() => undefined),
    estadoDelBoton: o.estado ?? (() => "listo"),
    sinRevision: o.sinRevision ?? (() => false),
    tocarSellar: o.tocar ?? (() => new Promise(() => undefined)),
    seguirSello: o.seguir ?? (() => new Promise(() => undefined)),
    texto: (k: ClaveDeLaLlave) => textoDeLaLlave(k, o.idioma?.() ?? "es"),
    // Como la del módulo (`pagina.ts`): el título y la línea, y en F3-incierto cuánto falta.
    lineaSinResolver: (f: "F3-incierto" | "ajeno", hasta?: number) =>
      f === "ajeno" ? `${textoDeLaLlave("llAjenoTitulo", "es")}. ${textoDeLaLlave("llAjenoLinea", "es")}` : `${textoDeLaLlave("llF3InciertoTitulo", "es")}. ${lineaDelIncierto(hasta === undefined ? undefined : hasta - Date.now(), "es")}`,
    meta: (t: string) => t,
    mostrarFallo: (f: string, _a: unknown, op?: unknown) => void o.fallos?.push([f, op]),
    // Como la del módulo: la primera vez seguida que no sale, sí. Desde la segunda, no.
    primeraVezSinHuella: o.primeraVez ?? (() => true),
    ...(o.permiso ? { permiso: { boton: (ocupado: boolean) => textoDelPermiso(ocupado ? "llPmMomento" : "llPmPedir", "es"), ...o.permiso } } : {}),
    abrirAparato: o.abrir ?? (() => undefined),
    cuentaDeEsteAparato: () => (localStorage.getItem("tinkazo.llave.testnet.cuentas") ? { cuenta: C_DE_PRUEBA } : null),
  };
}

/**
 * Lo que una prueba le da a su página (pintar el botón) vale solo mientras corre esa prueba. El `llave-sello` de una prueba anterior
 * sigue vivo, y lo suyo que vuelve tarde llamaría a esa pintada en medio de la prueba siguiente: buscaría el botón de esa otra
 * prueba (`boton()`) y lo pintaría con el módulo viejo.
 */
function deEstaPrueba<A extends unknown[]>(f: (...a: A) => void): (...a: A) => void {
  const esta = h.prueba;
  return (...a: A): void => {
    if (h.prueba === esta) f(...a);
  };
}

/**
 * Los relojes que deja cada prueba. `vi.resetModules` le da a cada prueba un `llave-sello` nuevo, pero el de la prueba anterior
 * sigue vivo con sus esperas, y los simulacros de arriba son uno solo para todo el archivo. La más larga es la que mira cada medio
 * segundo si el módulo de la llave ya bajó (hasta 20 s): en cuanto una prueba siguiente ponía su llave (`h.lp`), esa espera vieja
 * repintaba el botón de la prueba nueva y le sacaba el Revisando que la prueba acababa de poner (la del cupón que no termina fallaba
 * así, según el orden y el tiempo de cada corrida). Al terminar cada prueba se cortan los relojes que dejó.
 */
const relojesVivos = new Set<ReturnType<typeof setTimeout>>();
const relojDeVerdad = globalThis.setTimeout;
const intervaloDeVerdad = globalThis.setInterval;
globalThis.setTimeout = ((f: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
  const id = relojDeVerdad(() => {
    relojesVivos.delete(id);
    f(...a);
  }, ms);
  relojesVivos.add(id);
  return id;
}) as unknown as typeof setTimeout;
globalThis.setInterval = ((f: (...a: unknown[]) => void, ms?: number, ...a: unknown[]) => {
  const id = intervaloDeVerdad(f, ms, ...a);
  relojesVivos.add(id);
  return id;
}) as unknown as typeof setInterval;

beforeEach(() => {
  vi.resetModules();
  h.prueba += 1;
  h.nombres = ["Ana", "Beto"];
  h.cargar = () => new Promise(() => undefined);
  h.lp = null;
  h.alCrear.mockClear();
  h.historia = [];
  h.deCampana = false;
  h.campanaCambiada = false;
  h.pendienteDeHoy = false;
  h.contados = [];
  h.quien = "GAAA";
  h.cerrada = false;
  h.lineaAfuera = 0;
  h.aparato = async () => ({ enApp: false, puedeSellar: true, tipo: "celular" });
  h.adelantos = 0;
  h.pedidosDeLoComprado = 0;
  h.loComprado = async () => null;
  h.cupones = 0;
  h.redLlave = "testnet";
  h.etiqueta = "google";
  h.precargas = [];
  h.bolsa = false;
  h.preguntasDeLaBolsa = 0;
  h.resolver = async () => ({ estado: "no-se-sabe", error: null });
  document.body.innerHTML = `<button id="btn-freeze">Sellar la lista</button><div id="seal-status"></div>`;
  localStorage.clear();
  // Este aparato tiene una cuenta de sellar guardada: el camino preliminar es la llave.
  localStorage.setItem("tinkazo.llave.testnet.cuentas", JSON.stringify([{ cuenta: "C", dueno: marcaPara("GAAA") }]));
});

afterEach(() => {
  vi.useRealTimers();
  for (const id of relojesVivos) {
    clearTimeout(id);
    clearInterval(id);
  }
  relojesVivos.clear();
});

const boton = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;

describe("el botón de sellar con la llave", () => {
  it("si el módulo de la llave no baja, Revisando tiene tope: el botón vuelve y el toque siguiente sigue por el camino de hoy", async () => {
    vi.useFakeTimers();
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await vi.advanceTimersByTimeAsync(0);
    const p = paginaFalsa();
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toBe("Revisando…");
    await vi.advanceTimersByTimeAsync(m.TOPE_DEL_MODULO_MS + 10);
    expect(boton().dataset.llave).toBeUndefined();
    expect(boton().disabled).toBe(false);
    expect(m.sellarConLlave({}, p)).toBeNull();
  });

  it("con una precarga en curso, el toque igual tiene su tope", async () => {
    vi.useFakeTimers();
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await vi.advanceTimersByTimeAsync(0);
    // Con el aparato ya mirado, la segunda pintada arranca la precarga (que mira cada medio segundo hasta 20 s).
    m.caminoDelBoton(boton(), () => undefined);
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    await vi.advanceTimersByTimeAsync(m.TOPE_DEL_MODULO_MS + 10);
    expect(boton().dataset.llave).toBeUndefined();
  });

  it("al soltar Revisando el botón se apaga igual que con la lista de siempre: con una sola persona no se enciende", async () => {
    let estado: "revisando" | "listo" = "revisando";
    h.lp = llaveFalsa({ estado: () => estado });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    m.pintarElBoton(boton());
    expect(boton().dataset.llave).toBe("revisando");
    expect(boton().disabled).toBe(true);
    h.nombres = ["Ana"];
    estado = "listo";
    m.pintarElBoton(boton());
    expect(boton().dataset.llave).toBeUndefined();
    expect(boton().disabled).toBe(true);
    // Con dos personas, encendido.
    h.nombres = ["Ana", "Beto"];
    estado = "revisando";
    m.pintarElBoton(boton());
    estado = "listo";
    m.pintarElBoton(boton());
    expect(boton().disabled).toBe(false);
  });

  it("al soltar Revisando la tecla vuelve a decir cuántos se sellan, como la escribe la lista", async () => {
    let estado: "revisando" | "listo" = "revisando";
    h.lp = llaveFalsa({ estado: () => estado });
    const { anotarLaCuenta } = await import("./boton-de-sellar");
    anotarLaCuenta(2, "nombres");
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    h.nombres = ["Ana", "Beto"];
    m.pintarElBoton(boton());
    expect(boton().dataset.llave).toBe("revisando");
    estado = "listo";
    m.pintarElBoton(boton());
    expect(boton().textContent).toBe("Sellar los 2 nombres");
  });

  it("si mientras revisaba la lista quedó con un nombre, al soltar Revisando la tecla apagada dice qué falta", async () => {
    let estado: "revisando" | "listo" = "revisando";
    h.lp = llaveFalsa({ estado: () => estado });
    const { anotarLaCuenta } = await import("./boton-de-sellar");
    anotarLaCuenta(2, "nombres");
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    m.pintarElBoton(boton());
    expect(boton().dataset.llave).toBe("revisando");
    h.nombres = ["Ana"];
    anotarLaCuenta(1, "nombres");
    estado = "listo";
    m.pintarElBoton(boton());
    expect(boton().disabled).toBe(true);
    expect(boton().dataset.i).toBe("freezeHintUno");
    expect(boton().textContent).toBe("Falta 1 nombre");
  });

  it("un toque que solo pregunta por un sello que pudo salir dice eso, y no pide la huella", async () => {
    h.lp = llaveFalsa({
      tocar: (_lista, _alDesbloquear, alPreguntar) => {
        alPreguntar?.();
        return new Promise(() => undefined);
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(boton().textContent).toBe("Revisando…");
    expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
    // Y uno que desbloquea, lo de siempre.
    h.lp = llaveFalsa();
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(boton().textContent).toBe("Confirmá que sos vos");
    expect(document.getElementById("seal-status")?.textContent).toBe("Esperando tu huella, tu cara o tu clave");
  });
});

describe("la huella no sorprende (#850)", () => {
  const linea = (): HTMLElement | null => document.getElementById("tecla-huella");
  const espera = (): HTMLElement | null => document.getElementById("huella-espera");
  const unRato = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  /** El módulo con la llave de este aparato lista y la tecla pintada, como la deja `freeze.ts`. */
  async function lista(o: Parameters<typeof llaveFalsa>[0] = {}) {
    h.lp = llaveFalsa(o);
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await unRato();
    m.caminoDelBoton(boton(), () => undefined);
    m.pintarElBoton(boton());
    m.avisarQuePideLaHuella(boton());
    return m;
  }

  it("con la llave preparada, la tecla lo dice antes del toque", async () => {
    await lista();
    expect(linea()?.hidden).toBe(false);
    expect(linea()?.textContent).toBe("Y confirmás que sos vos");
    expect(boton().getAttribute("aria-describedby")).toContain("tecla-huella");
  });

  it.each([
    ["apagada", (b: HTMLButtonElement, si: boolean) => void (b.disabled = si)],
    ["en rojo", (b: HTMLButtonElement, si: boolean) => void b.classList.toggle("red-accion", si)],
    ["frenada por la mesa", (b: HTMLButtonElement, si: boolean) => void (si ? (b.dataset.frenoMesa = "1") : delete b.dataset.frenoMesa)],
  ])("con la tecla %s el lector no oye que va a confirmar, y cuando vuelve sí, sin otra pintada", async (_que, poner) => {
    await lista();
    const seOye = (): boolean => /tecla-huella|huella-antes/.test(boton().getAttribute("aria-describedby") ?? "");
    expect(seOye()).toBe(true);
    poner(boton(), true);
    await unRato();
    expect(seOye()).toBe(false);
    poner(boton(), false);
    await unRato();
    expect(seOye()).toBe(true);
  });

  it("si el toque no la va a pedir, la tecla no la nombra", async () => {
    const m = await lista();
    boton().dataset.momento = "recibir-del-mes";
    m.pintarElBoton(boton());
    m.avisarQuePideLaHuella(boton());
    expect(linea()?.hidden).toBe(true);
    delete boton().dataset.momento;
    h.lp = llaveFalsa({ camino: () => "proveedor" });
    m.caminoDelBoton(boton(), () => undefined);
    m.pintarElBoton(boton());
    m.avisarQuePideLaHuella(boton());
    expect(linea()?.hidden).toBe(true);
  });

  it("si la revisión no contestó, el toque lo dice sin pedirla: la tecla no la nombra", async () => {
    await lista({ sinRevision: () => true });
    expect(linea()?.hidden ?? true).toBe(true);
  });

  it("con un sello guardado de esta lista que pudo salir, el toque solo pregunta: la tecla no la nombra", async () => {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(bytesToHex(listHash(h.nombres)))]));
    await lista();
    expect(linea()?.hidden ?? true).toBe(true);
  });

  it("al tocar no aparece nada encima del sorteo, ni la primera vez en este navegador: solo la marca con la que la gente de atrás sigue moviéndose", async () => {
    for (const usada of [false, true]) {
      if (usada) localStorage.setItem("tinkazo.llave.huella-usada", "1");
      else localStorage.removeItem("tinkazo.llave.huella-usada");
      let desbloquear: () => void = () => undefined;
      vi.resetModules();
      const m = await lista({ tocar: (_l, al) => ((desbloquear = al), new Promise(() => undefined)) });
      // Para qué es se lee antes del toque, y solo hasta la primera vez que sale bien.
      expect(document.getElementById("huella-antes")?.hidden ?? true, String(usada)).toBe(usada);
      const hijos = document.body.childElementCount;
      void m.sellarConLlave({}, paginaFalsa());
      expect(espera(), String(usada)).toBeNull();
      expect(document.body.childElementCount, String(usada)).toBe(hijos);
      expect(document.body.dataset.huella).toBe("espera");
      expect(boton().textContent).toBe("Confirmá que sos vos");
      desbloquear();
      expect(espera()).toBeNull();
      expect(document.body.dataset.huella).toBeUndefined();
      expect(boton().textContent).toBe("sending");
      boton().disabled = false;
    }
  });

  it("cuando el sello queda sin saberse, la tecla pasa a Probar de nuevo y deja de nombrar la huella: ese toque solo pregunta", async () => {
    const m = await lista({ tocar: () => Promise.resolve({ tipo: "incierto" }), seguir: async () => ({ tipo: "fallo", fallo: "F3-incierto" }) });
    expect(linea()?.hidden).toBe(false);
    await m.sellarConLlave({}, paginaFalsa());
    expect(boton().textContent).toBe("Probar de nuevo");
    expect(boton().disabled).toBe(false);
    expect(linea()?.hidden).toBe(true);
    expect(boton().getAttribute("aria-describedby") ?? "").not.toContain("tecla-huella");
  });

  it("con la lista de una campaña, o una que se cambió después de pasarla, el toque no va por la llave y la tecla no lo anuncia", async () => {
    for (const cual of ["deCampana", "campanaCambiada"] as const) {
      const m = await lista();
      expect(linea()?.hidden).toBe(false);
      h[cual] = true;
      m.avisarQuePideLaHuella(boton());
      expect(linea()?.hidden, cual).toBe(true);
      expect(m.sellarConLlave({}, paginaFalsa()), cual).toBeNull();
      h[cual] = false;
    }
  });

  it("al revisar en la red ya no tapa nada", async () => {
    let revisando: () => void = () => undefined;
    h.resolver = (paso) => (paso?.("verifying"), revisando(), new Promise(() => undefined));
    const m = await lista({ tocar: (_l, al) => (al(), Promise.resolve({ tipo: "enviado" })), seguir: ((_r: unknown, _l: unknown, resolver: (i: unknown) => Promise<unknown>) => resolver({})) as () => Promise<unknown> });
    const llego = new Promise<void>((r) => (revisando = r));
    void m.sellarConLlave({}, paginaFalsa());
    await llego;
    expect(espera()).toBeNull();
  });

  it("un toque que solo pregunta no muestra la espera de la huella", async () => {
    const m = await lista({ tocar: (_l, _al, alPreguntar) => (alPreguntar?.(), new Promise(() => undefined)) });
    m.sellarConLlave({}, paginaFalsa());
    expect(espera()).toBeNull();
  });

  it("si cancela la primera vez, vuelve a la lista como estaba, con una línea y el foco en la tecla, sin otra pantalla", async () => {
    const fallos: Array<[string, unknown]> = [];
    const m = await lista({ tocar: () => Promise.resolve({ tipo: "no-se-desbloqueo" }), seguir: async () => ({ tipo: "fallo", fallo: "F1" }), fallos });
    const p = { ...paginaFalsa(), cerrada: null as boolean | null, cerrarLista: (c: boolean) => void (p.cerrada = c) };
    await m.sellarConLlave({}, p);
    expect(fallos).toEqual([]);
    expect(espera()).toBeNull();
    expect(p.cerrada).toBe(false);
    expect(boton().disabled).toBe(false);
    expect(document.getElementById("seal-status")?.textContent).toBe("La lista no se selló y todo sigue igual. Probá de nuevo cuando quieras.");
    expect(boton().getAttribute("aria-describedby")).toContain("seal-status-motivo");
    expect(document.activeElement).toBe(boton());
  });

  it("desde la segunda seguida, la pantalla con Probar de nuevo y la otra forma, como hoy", async () => {
    const fallos: Array<[string, unknown]> = [];
    const m = await lista({ tocar: () => Promise.resolve({ tipo: "no-se-desbloqueo" }), seguir: async () => ({ tipo: "fallo", fallo: "F1" }), fallos, primeraVez: () => false });
    await m.sellarConLlave({}, paginaFalsa());
    expect(fallos.map(([f]) => f)).toEqual(["F1"]);
  });

  describe("con el permiso por horas (issue 850)", () => {
    beforeEach(() => {
      vi.stubEnv("VITE_PERMISO", "1");
      document.body.dataset.vista = "app";
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      delete document.body.dataset.vista;
    });

    it("la tecla no nombra la huella, y el toque no muestra nada de ella", async () => {
      const m = await lista({ tocar: (_l, al) => (al(), new Promise(() => undefined)), permiso: { sinHuella: () => true, seOfrece: () => false, pedir: async () => true } });
      expect(linea()?.hidden ?? true).toBe(true);
      m.sellarConLlave({}, paginaFalsa());
      expect(espera()).toBeNull();
      expect(boton().textContent).toBe("sending");
      expect(localStorage.getItem("tinkazo.llave.huella-usada")).toBeNull();
    });

    it("si el permiso no alcanza, la huella no sale de sorpresa: la lista vuelve, una línea lo dice y la tecla ya la avisa", async () => {
      let alcanza = true;
      const fallos: Array<[string, unknown]> = [];
      const m = await lista({ tocar: () => ((alcanza = false), Promise.resolve({ tipo: "otro-toque" })), seguir: async () => ({ tipo: "otro-toque" }), fallos, permiso: { sinHuella: () => alcanza, seOfrece: () => false, pedir: async () => true } });
      expect(linea()?.hidden ?? true).toBe(true);
      const p = { ...paginaFalsa(), cerrada: null as boolean | null, cerrarLista: (c: boolean) => void (p.cerrada = c) };
      await m.sellarConLlave({}, p);
      m.avisarQuePideLaHuella(boton());
      expect(fallos).toEqual([]);
      expect(espera()).toBeNull();
      expect(p.cerrada).toBe(false);
      expect(boton().disabled).toBe(false);
      expect(document.activeElement).toBe(boton());
      expect(document.getElementById("seal-status")?.textContent).toBe("Tocá otra vez y confirmá que sos vos.");
      expect(linea()?.hidden).toBe(false);
    });

    it("si el permiso deja de servir entre la pintada de la tecla y el toque, el toque lleva lo que la tecla mostraba, y el siguiente ya no", async () => {
      let alcanza = true;
      const promesas: unknown[] = [];
      const m = await lista({
        tocar: ((...a: unknown[]) => (promesas.push(a[4]), Promise.resolve({ tipo: "otro-toque" }))) as never,
        seguir: async () => ({ tipo: "otro-toque" }),
        permiso: { sinHuella: () => alcanza, seOfrece: () => false, pedir: async () => true },
      });
      expect(linea()?.hidden ?? true).toBe(true);
      alcanza = false;
      const toque = m.sellarConLlave({}, paginaFalsa());
      // Nada de la huella a la vista mientras tanto.
      expect(document.body.dataset.huella).toBeUndefined();
      expect(boton().textContent).toBe("sending");
      await toque;
      // Aunque la tecla no se haya vuelto a pintar, el toque siguiente la pide: nunca queda dando vueltas.
      await m.sellarConLlave({}, paginaFalsa());
      expect(promesas).toEqual([true, false]);
    });

    it.each(["cortados", "cerrado", "sesion-cortada"])("si otra pestaña corta el permiso (%s), la tecla de esta se vuelve a pintar sola", async (marca) => {
      let alcanza = true;
      h.lp = llaveFalsa({ permiso: { sinHuella: () => alcanza, seOfrece: () => false, pedir: async () => true } });
      vi.resetModules();
      const m = await import("./llave-sello");
      // Lo que hace la página cuando algo de la tecla cambia.
      const repintar = deEstaPrueba(() => {
        m.caminoDelBoton(boton(), repintar);
        m.pintarElBoton(boton());
        m.avisarQuePideLaHuella(boton());
      });
      m.caminoDelBoton(boton(), repintar);
      await unRato();
      repintar();
      expect(linea()?.hidden ?? true).toBe(true);
      alcanza = false;
      window.dispatchEvent(new StorageEvent("storage", { key: `tinkazo.llave.testnet.permiso-${marca}`, newValue: "1" }));
      expect(linea()?.hidden).toBe(false);
    });

    it("si otra pestaña lo da, esta vuelve a leer la cuenta y la tecla deja de avisar la huella", async () => {
      let alcanza = false;
      const m = await lista({ permiso: { sinHuella: () => alcanza, seOfrece: () => false, pedir: async () => true, enOtraPestana: () => void (alcanza = true) } });
      m.avisarQuePideLaHuella(boton());
      expect(linea()?.hidden).toBe(false);
      window.dispatchEvent(new StorageEvent("storage", { key: "tinkazo.llave.testnet.permiso-dados", newValue: "{}" }));
      m.avisarQuePideLaHuella(boton());
      expect(linea()?.hidden).toBe(true);
    });

    it("no se ofrece encima de una pantalla grande abierta, como la del QR para anotarse", async () => {
      const pedidos: unknown[] = [];
      const sala = document.createElement("div");
      sala.className = "sala";
      sala.setAttribute("role", "dialog");
      document.body.append(sala);
      const m = await lista({ permiso: { sinHuella: () => false, seOfrece: () => true, pedir: async (a) => pedidos.push(a) > 0 } });
      expect(pedidos).toHaveLength(0);
      // Cerrada, aunque siga en la página, ya no frena.
      sala.hidden = true;
      m.caminoDelBoton(boton(), () => undefined);
      expect(pedidos).toHaveLength(1);
    });

    it("se ofrece una vez, con la herramienta abierta y quieta, y nunca encima de otra ventana ni con la portada a la vista", async () => {
      const pedidos: Array<Record<string, unknown>> = [];
      const permiso = { sinHuella: () => false, seOfrece: () => true, pedir: async (a: Record<string, unknown>) => pedidos.push(a) > 0 };
      document.body.dataset.vista = "portada";
      const m = await lista({ permiso });
      expect(pedidos).toHaveLength(0);
      document.body.dataset.vista = "app";
      const otra = document.createElement("div");
      otra.className = "modal-back";
      document.body.append(otra);
      m.caminoDelBoton(boton(), () => undefined);
      expect(pedidos).toHaveLength(0);
      otra.remove();
      m.caminoDelBoton(boton(), () => undefined);
      m.caminoDelBoton(boton(), () => undefined);
      expect(pedidos).toHaveLength(1);
      expect((pedidos[0]?.dibujo as () => HTMLElement)().getAttribute("aria-hidden")).toBe("true");
    });

    describe("cuándo se ofrece solo, y cuándo ya no", () => {
      const pedidos: unknown[] = [];
      const ofrecido = (mas: Partial<{ sinHuella: () => boolean; seOfrece: () => boolean; pedir: (a: Record<string, unknown>, sigue: () => boolean) => Promise<boolean> }> = {}) => ({ sinHuella: () => false, seOfrece: () => true, pedir: async (a: Record<string, unknown>) => pedidos.push(a) > 0, ...mas });
      beforeEach(() => void (pedidos.length = 0));
      afterEach(() => vi.useRealTimers());

      it("si lo que hay que saber llega tarde, la pantalla no cae encima de la lista", async () => {
        let seSabe = false;
        const m = await lista({ permiso: ofrecido({ seOfrece: () => seSabe }) });
        vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 5_100 });
        seSabe = true;
        m.caminoDelBoton(boton(), () => undefined);
        expect(pedidos).toHaveLength(0);
      });

      it("quien vuelve a entrar ve primero el saludo de su personaje: se ofrece cuando se va, sin esperar a que la tecla se pinte otra vez", async () => {
        const saludo = document.createElement("div");
        saludo.className = "ent-velo vn-saludo";
        saludo.setAttribute("role", "dialog");
        document.body.append(saludo);
        await lista({ permiso: ofrecido() });
        expect(pedidos).toHaveLength(0);
        saludo.remove();
        await vi.waitFor(() => expect(pedidos).toHaveLength(1), { timeout: 4_000 });
      });

      it("y si mientras se iba la persona ya tocó algo, no", async () => {
        const saludo = document.createElement("div");
        saludo.setAttribute("role", "dialog");
        document.body.append(saludo);
        await lista({ permiso: ofrecido() });
        document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        saludo.remove();
        await new Promise((r) => setTimeout(r, 500));
        expect(pedidos).toHaveLength(0);
      });

      it("quien sale y vuelve a entrar sin recargar la página lo ve ofrecido otra vez: al salir, su permiso dejó de valer", async () => {
        const m = await lista({ permiso: ofrecido() });
        const { llego } = await import("./recien-llegada");
        expect(pedidos).toHaveLength(1);
        // Mientras sigue adentro, una sola vez.
        llego();
        m.caminoDelBoton(boton(), () => undefined);
        expect(pedidos).toHaveLength(1);
        h.quien = "";
        m.caminoDelBoton(boton(), () => undefined);
        h.quien = "GAAA";
        llego();
        m.caminoDelBoton(boton(), () => undefined);
        expect(pedidos).toHaveLength(2);
      });

      it("si lo que tarda es lo último, antes de abrirla se vuelve a mirar", async () => {
        let sigue: () => boolean = () => true;
        await lista({ permiso: ofrecido({ pedir: async (_a, s) => ((sigue = s), new Promise<boolean>(() => undefined)) }) });
        expect(sigue()).toBe(true);
        vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 5_100 });
        expect(sigue()).toBe(false);
      });

      it.each(["pointerdown", "keydown", "wheel", "touchmove"])("si la persona ya hizo algo (%s), tampoco: iba a tocar Sortear", async (gesto) => {
        let seSabe = false;
        const m = await lista({ permiso: ofrecido({ seOfrece: () => seSabe }) });
        document.body.dispatchEvent(new Event(gesto, { bubbles: true }));
        seSabe = true;
        m.caminoDelBoton(boton(), () => undefined);
        expect(pedidos).toHaveLength(0);
      });

      it("después de sortear ya no se abre sola entre un premio y el siguiente, aunque la página vuelva a quedar quieta", async () => {
        let seSabe = false;
        const m = await lista({ tocar: () => Promise.resolve({ tipo: "otro-toque" }), seguir: async () => ({ tipo: "otro-toque" }), permiso: ofrecido({ seOfrece: () => seSabe }) });
        await m.sellarConLlave({}, paginaFalsa());
        seSabe = true;
        m.caminoDelBoton(boton(), () => undefined);
        expect(pedidos).toHaveLength(0);
      });
    });

    describe("en el resultado ya cerrado", () => {
      const elBoton = (): HTMLButtonElement | null => document.querySelector("#huella-despues button");
      /** Una lista sellada con la huella, con el resultado a la vista. */
      async function conResultado(permiso: NonNullable<Parameters<typeof llaveFalsa>[0]>["permiso"]) {
        const { app } = await import("../state");
        const fila = document.createElement("div");
        fila.id = "again-acciones";
        const compartir = document.createElement("button");
        fila.append(compartir);
        document.body.append(fila);
        const m = await lista({ tocar: () => Promise.resolve({ tipo: "otro-toque" }), seguir: async () => ({ tipo: "otro-toque" }), ...(permiso ? { permiso } : {}) });
        await m.sellarConLlave({}, paginaFalsa());
        const poner = (frozen: unknown, drawn: unknown): void => void Object.assign(app, { frozen, drawn });
        poner({ selladaConLlave: true, names: ["Ana", "Beto"] }, { winners: [0] });
        document.dispatchEvent(new CustomEvent("tinkazo:paso"));
        return { m, poner, compartir };
      }
      afterEach(async () => {
        const { app } = await import("../state");
        Object.assign(app, { frozen: null, drawn: null });
      });

      it("a quien puso la huella se le ofrece un botón, nada se abre solo, y su toque abre la pantalla", async () => {
        const pedidos: Array<() => boolean> = [];
        let terminar: (abrio: boolean) => void = () => undefined;
        const { poner, compartir } = await conResultado({ sinHuella: () => false, seOfrece: () => true, pedir: (_a, sigue) => (pedidos.push(sigue), new Promise((r) => (terminar = r))) });
        // Recién con la página quieta: entre el juego y el resultado en grande hay un hueco.
        expect(elBoton()).toBeNull();
        await vi.waitFor(() => expect(elBoton()).not.toBeNull(), { timeout: 3_000 });
        expect(elBoton()?.textContent).toBe("Confirmar una sola vez");
        const antes = pedidos.length;
        elBoton()?.click();
        expect(pedidos).toHaveLength(antes + 1);
        expect(pedidos.at(-1)?.()).toBe(true);
        // Mientras se prepara, otro toque no junta otro pedido.
        expect(elBoton()?.textContent).toBe("Un momento");
        elBoton()?.click();
        expect(pedidos).toHaveLength(antes + 1);
        terminar(true);
        await unRato();
        expect(elBoton()?.textContent).toBe("Confirmar una sola vez");
        // Otro premio: se va, y el foco no se pierde.
        elBoton()?.focus();
        poner(null, null);
        document.dispatchEvent(new CustomEvent("tinkazo:paso"));
        expect(elBoton()).toBeNull();
        expect(document.activeElement).toBe(compartir);
      });

      it("con el permiso vigente, sin poder ofrecerlo o con la sala mirando, no está", async () => {
        let alcanza = true;
        let seOfrece = true;
        const sala = document.createElement("div");
        sala.className = "sala";
        document.body.append(sala);
        await conResultado({ sinHuella: () => alcanza, seOfrece: () => seOfrece, pedir: async () => true });
        const pasa = async (): Promise<void> => {
          await new Promise((r) => setTimeout(r, 500));
          document.dispatchEvent(new CustomEvent("tinkazo:paso"));
        };
        alcanza = false;
        await pasa();
        expect(elBoton()).toBeNull();
        // La sala deja de mirar: recién ahí.
        sala.remove();
        await vi.waitFor(() => expect(elBoton()).not.toBeNull(), { timeout: 3_000 });
        for (const cambia of [() => void (alcanza = true), () => void ((alcanza = false), (seOfrece = false))]) {
          cambia();
          document.dispatchEvent(new CustomEvent("tinkazo:paso"));
          expect(elBoton()).toBeNull();
        }
      });
    });

    it("un toque que solo pide repetir no se cuenta como un sello que falló", async () => {
      const m = await lista({ tocar: () => Promise.resolve({ tipo: "otro-toque" }), seguir: async () => ({ tipo: "otro-toque" }), permiso: { sinHuella: () => true, seOfrece: () => false, pedir: async () => true } });
      h.contados.length = 0;
      await m.sellarConLlave({}, paginaFalsa());
      expect(h.contados.filter(([e]) => e === "seal_failed")).toEqual([]);
    });

    describe("lo que dice que quedó dado", () => {
      /** El permiso ofrecido, y lo que la página hace cuando queda dado. */
      async function dandolo(sinHuella: () => boolean) {
        let alDar: (titulo: string, linea: string) => void = () => undefined;
        const m = await lista({
          tocar: () => new Promise(() => undefined),
          permiso: { sinHuella, seOfrece: () => true, pedir: async (a) => ((alDar = a.alDarElPermiso as typeof alDar), true) },
        });
        return { m, dar: () => alDar("Listo, sos vos", "Una línea") };
      }

      it("no cae encima de la espera ni del show, si la persona cerró la pantalla y selló antes", async () => {
        const { app } = await import("../state");
        const { dar } = await dandolo(() => false);
        for (const que of ["frozen", "drawn"] as const) {
          const antes = app[que];
          (app as unknown as Record<string, unknown>)[que] = {};
          dar();
          expect(espera(), que).toBeNull();
          (app as unknown as Record<string, unknown>)[que] = antes;
        }
        dar();
        expect(espera()?.dataset.huella).toBe("lista");
      });

      it("si la persona toca Sortear con eso a la vista, se va con el toque", async () => {
        const { m, dar } = await dandolo(() => true);
        dar();
        expect(espera()).not.toBeNull();
        void m.sellarConLlave({}, paginaFalsa());
        expect(espera()).toBeNull();
      });
    });

    it("con la lista a medio armar no se pone nada encima", async () => {
      const pedidos: unknown[] = [];
      const hoja = document.createElement("textarea");
      hoja.id = "ta";
      hoja.value = "Nora";
      document.body.append(hoja);
      await lista({ permiso: { sinHuella: () => false, seOfrece: () => true, pedir: async (a) => pedidos.push(a) > 0 } });
      expect(pedidos).toHaveLength(0);
    });
  });

  it("la línea de lo que se canceló sigue el idioma de la página", async () => {
    let idioma: "es" | "en" = "es";
    const m = await lista({ tocar: () => Promise.resolve({ tipo: "no-se-desbloqueo" }), seguir: async () => ({ tipo: "fallo", fallo: "F1" }), idioma: () => idioma });
    await m.sellarConLlave({}, paginaFalsa());
    idioma = "en";
    m.caminoDelBoton(boton(), () => undefined);
    expect(document.getElementById("seal-status-motivo")?.textContent).toBe(textoDeLaLlave("llHuellaCancelada", "en"));
  });

  it("la línea de lo que se canceló se va cuando cambia la lista", async () => {
    const m = await lista({ tocar: () => Promise.resolve({ tipo: "no-se-desbloqueo" }), seguir: async () => ({ tipo: "fallo", fallo: "F1" }) });
    await m.sellarConLlave({}, paginaFalsa());
    m.pintarElBoton(boton());
    m.avisarQuePideLaHuella(boton());
    expect(document.getElementById("seal-status")?.textContent).not.toBe("");
    const antes = h.nombres;
    h.nombres = [...antes, "Nora"];
    m.caminoDelBoton(boton(), () => undefined);
    expect(document.getElementById("seal-status")?.textContent).toBe("");
    expect(boton().getAttribute("aria-describedby") ?? "").not.toContain("seal-status-motivo");
    h.nombres = antes;
  });
});

describe("el botón de sellar con la llave, vuelta 2 de la revisión", () => {
  /** La huella de la lista de dos que usan estas pruebas, como la calcula el toque. */
  async function huellaDeLaLista(): Promise<string> {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    return bytesToHex(listHash(h.nombres));
  }

  it("un sello retomado se anota con SUS ganadores y SU premio, y los campos vuelven a eso", async () => {
    h.lp = llaveFalsa({
      tocar: () => Promise.resolve({ tipo: "enviado" }),
      seguir: async () => ({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: "C" }, retomado: { ganadores: 3, meta: "Tres mochilas" } }),
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    await m.sellarConLlave({}, p);
    expect(p.sellada).toHaveLength(1);
    expect(p.sellada[0]).toMatchObject({ numWinners: 3, prize: "Tres mochilas", raffleId: 42n });
    expect(p.repuestos).toEqual([["Tres mochilas", 3]]);
  });

  it("en el segundo premio no vuelve a ofrecer preparar el aparato: la persona ya selló", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: (d) => (d.yaSello || d.cuentaDelProveedorActiva ? "proveedor" : "pedir-aparato"), abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    // El primer premio: sin sorteos todavía, se ofrece preparar el aparato.
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(abiertos).toBe(1);
    // Ese premio se selló (por el camino de hoy, por ejemplo): el segundo sigue por el camino de hoy, sin ofrecer nada.
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    expect(abiertos).toBe(1);
  });

  it("el panel de la cuenta sabe si el sorteo no terminó: desde Sellar hasta cerrar el resultado no se saca un aparato (#854)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const dadas: Array<{ enElMomento?: () => boolean } | undefined> = [];
    h.lp = { ...llaveFalsa(), panel: (_lugar: HTMLElement, _acciones: unknown, o?: { enElMomento?: () => boolean }) => void dadas.push(o) } as never;
    const m = await import("./llave-sello");
    const tecla = await import("../ingreso/tecla");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const cuerpo = document.createElement("div");
    m.llaveEnElPanel(cuerpo);
    const [dada] = dadas;
    expect(dada?.enElMomento?.()).toBe(false);
    tecla.anotarSelloEnCurso(true);
    try {
      expect(dada?.enElMomento?.()).toBe(true);
    } finally {
      tecla.anotarSelloEnCurso(false);
    }
  });

  it("sin el ingreso propio, el panel de la cuenta mira la lista sellada: su módulo no viaja en ese armado (#854)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    const dadas: Array<{ enElMomento?: () => boolean } | undefined> = [];
    h.lp = { ...llaveFalsa(), panel: (_lugar: HTMLElement, _acciones: unknown, o?: { enElMomento?: () => boolean }) => void dadas.push(o) } as never;
    const m = await import("./llave-sello");
    const { app } = await import("../state");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.llaveEnElPanel(document.createElement("div"));
    const [dada] = dadas, antes = app.frozen;
    try {
      app.frozen = null;
      expect(dada?.enElMomento?.()).toBe(false);
      app.frozen = {} as never;
      expect(dada?.enElMomento?.()).toBe(true);
    } finally {
      app.frozen = antes;
    }
  });

  it("con el portero que avisa la bolsa única, a quien ya selló con la cuenta del proveedor se le ofrece preparar el aparato en Tu cuenta, no en el toque (#570)", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    h.redLlave = "mainnet";
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    // Ya selló con la cuenta del proveedor.
    h.historia = [{ organizer: "GAAA", listHash: "ab".repeat(32), id: "7", sealedAt: Math.floor(Date.now() / 1000), prize: "Una mochila", numWinners: 1, names: h.nombres, count: 2, round: 7 }];
    const abiertos: Array<{ sinLista?: boolean } | undefined> = [];
    h.lp = llaveFalsa({ camino: () => "proveedor", abrir: (a) => void abiertos.push(a) });
    const panel = (): HTMLElement => {
      const cuerpo = document.createElement("div");
      cuerpo.innerHTML = `<section class="acct-sec"></section>`;
      return cuerpo;
    };
    try {
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await vi.advanceTimersByTimeAsync(0);
      // Sin el aviso (el portero de antes, o uno que volvió atrás), como siempre: nada en Tu cuenta.
      const sin = panel();
      m.llaveEnElPanel(sin);
      expect(sin.querySelector(".ll-preparar")).toBeNull();
      // Con el aviso: Preparar este celular, después de la sección de la red y el saldo. Abre la parte del aparato sin lista.
      localStorage.setItem("tinkazo.llave.mainnet.bolsa", JSON.stringify({ desde: Date.now() }));
      const con = panel();
      m.llaveEnElPanel(con);
      const b = con.querySelector<HTMLButtonElement>(".ll-preparar");
      expect(b?.textContent).toBe("Preparar este celular");
      expect(con.firstElementChild?.nextElementSibling?.contains(b as Node)).toBe(true);
      b?.click();
      expect(abiertos).toHaveLength(1);
      expect(abiertos[0]?.sinLista).toBe(true);
      // El toque de Sellar no abre nada: sigue por el camino de siempre.
      expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
      expect(abiertos).toHaveLength(1);
      // Con este aparato ya preparado, el botón se va sin abrir nada.
      localStorage.setItem("tinkazo.llave.testnet.cuentas", JSON.stringify([{ cuenta: "C", dueno: marcaPara("GAAA") }]));
      b?.click();
      expect(abiertos).toHaveLength(1);
      expect(con.querySelector(".ll-preparar")).toBeNull();
    } finally {
      (network as { name: string }).name = antes;
    }
  });

  it("quien ya usa la cuenta del proveedor no baja la llave sin el aviso de la bolsa: se pregunta sin ella, y vuelve a preguntar antes de que venza (#570)", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    h.redLlave = "mainnet";
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    try {
      // El portero de antes: contesta sin el aviso. No baja nada y la oferta no cambia.
      let pintadas = 0;
      const m = await import("./llave-sello");
      const pintar = deEstaPrueba((): void => {
        pintadas++;
        m.caminoDelBoton(boton(), pintar);
      });
      m.caminoDelBoton(boton(), pintar);
      await vi.advanceTimersByTimeAsync(0);
      expect(h.preguntasDeLaBolsa).toBe(1);
      expect(h.precargas).toEqual([]);
      // El portero nuevo: con el sí, el botón se vuelve a pintar y la precarga baja la llave, con la página quieta, para ofrecerla en
      // Tu cuenta. El botón sigue por el camino de siempre.
      h.bolsa = true;
      await vi.advanceTimersByTimeAsync(9 * 60_000 + 1_000);
      m.caminoDelBoton(boton(), pintar);
      await vi.advanceTimersByTimeAsync(0);
      expect(h.preguntasDeLaBolsa).toBe(2);
      expect(pintadas).toBeGreaterThan(0);
      expect(h.precargas.length).toBeGreaterThan(0);
      expect(h.precargas.every((c) => (c as { camino: string }).camino === "llave")).toBe(true);
      expect(boton().dataset.llaveCamino).toBeUndefined();
      // Un minuto antes de que el aviso venza se pregunta otra vez, así la oferta no se apaga sola con la página abierta.
      const preguntas = h.preguntasDeLaBolsa;
      await vi.advanceTimersByTimeAsync(8 * 60_000);
      m.caminoDelBoton(boton(), pintar);
      expect(h.preguntasDeLaBolsa).toBe(preguntas);
      await vi.advanceTimersByTimeAsync(61_000);
      m.caminoDelBoton(boton(), pintar);
      await vi.advanceTimersByTimeAsync(0);
      expect(h.preguntasDeLaBolsa).toBe(preguntas + 1);
    } finally {
      (network as { name: string }).name = antes;
    }
  });

  it("con la cuenta de este aparato y su cuenta de siempre unida por la bolsa, se pregunta la bolsa: sin el aviso, el camino de siempre (#570)", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    h.redLlave = "mainnet";
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "C", dueno: marcaPara("GAAA") }]));
    localStorage.setItem("tinkazo.llave.mainnet.unir.GAAA", "unida");
    try {
      const m = await import("./llave-sello");
      const pintar = deEstaPrueba((): void => void m.caminoDelBoton(boton(), pintar));
      m.caminoDelBoton(boton(), pintar);
      await vi.advanceTimersByTimeAsync(0);
      // El portero volvió atrás (o todavía no se sabe): se pregunta, y mientras tanto no baja la llave.
      expect(h.preguntasDeLaBolsa).toBe(1);
      expect(h.precargas).toEqual([]);
      // Con el sí, la llave de este aparato.
      h.bolsa = true;
      await vi.advanceTimersByTimeAsync(9 * 60_000 + 1_000);
      m.caminoDelBoton(boton(), pintar);
      await vi.advanceTimersByTimeAsync(0);
      expect(h.preguntasDeLaBolsa).toBe(2);
      expect(h.precargas.length).toBeGreaterThan(0);
      expect(h.precargas.every((c) => (c as { camino: string }).camino === "llave")).toBe(true);
    } finally {
      (network as { name: string }).name = antes;
    }
  });

  it("sin el módulo y con un sello de la llave guardado para esta lista, el toque nunca sigue por el camino de hoy", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const huella = await huellaDeLaLista();
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await vi.advanceTimersByTimeAsync(0);
    const p = paginaFalsa();
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
    await vi.advanceTimersByTimeAsync(m.TOPE_DEL_MODULO_MS + 10);
    // El módulo no llegó: el botón vuelve y dice que todavía no se sabe. El toque siguiente vuelve a probar, no sella por otro lado.
    expect(boton().dataset.llave).toBeUndefined();
    expect(document.getElementById("seal-status")?.textContent).toBe("Todavía no sabemos si se selló. Probá de nuevo en un momento.");
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(boton().textContent).toBe("Revisando…");
  });

  it("con el módulo y una marca de firmando de esta lista, aunque el camino sea el de hoy, el toque pregunta por la llave", async () => {
    const huella = await huellaDeLaLista();
    localStorage.setItem("tinkazo.llave.testnet.firmando", JSON.stringify([marcaDe(huella, "otra-pestana")]));
    let toques = 0;
    h.lp = llaveFalsa({
      camino: () => "proveedor",
      tocar: (_l, _d, alPreguntar) => {
        toques++;
        alPreguntar?.();
        return new Promise(() => undefined);
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(toques).toBe(1);
    expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
  });

  it("con la lista sellada (la espera y el sorteo), la revisión de la llave deja de mirar", async () => {
    let datos: (() => unknown) | null = null;
    h.lp = llaveFalsa({ vigilar: (d) => void (datos = d) });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    expect(datos).not.toBeNull();
    expect((datos as unknown as () => unknown)()).not.toBeNull();
    const { app } = await import("../state");
    app.frozen = { names: ["Ana", "Beto"] } as never;
    try {
      expect((datos as unknown as () => unknown)()).toBeNull();
    } finally {
      app.frozen = null;
    }
  });
});

describe("el botón de sellar con la llave, vuelta 3 de la revisión", () => {
  async function huellaDeLaLista(): Promise<string> {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    return bytesToHex(listHash(h.nombres));
  }

  it("con un sello de la llave guardado para esta lista, Sellar de otra forma tampoco sella por el camino de hoy", async () => {
    const huella = await huellaDeLaLista();
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
    let toques = 0;
    h.lp = llaveFalsa({
      tocar: (_l, _d, alPreguntar) => {
        toques++;
        alPreguntar?.();
        return new Promise(() => undefined);
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(m.sellarConLlave({ sinLlave: true }, paginaFalsa())).not.toBeNull();
    expect(toques).toBe(1);
    // Sin nada sin resolver, otra forma sí sigue por el camino de hoy.
    localStorage.removeItem("tinkazo.llave.testnet.pendiente");
    expect(m.sellarConLlave({ sinLlave: true }, paginaFalsa())).toBeNull();
  });

  it("después de F3-incierto la lista sigue cerrada pero el botón no se apaga: Probar de nuevo, con la línea de qué pasó", async () => {
    const huella = await huellaDeLaLista();
    h.lp = llaveFalsa({
      tocar: () => Promise.resolve({ tipo: "incierto" }),
      seguir: async () => {
        // El sello quedó guardado: lo que pregunta el toque siguiente.
        localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
        return { tipo: "fallo", fallo: "F3-incierto" };
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    const cerradas: boolean[] = [];
    // Como la de verdad: cerrar la lista apaga el botón (`renderNames`).
    p.cerrarLista = (v: boolean) => {
      cerradas.push(v);
      if (v) boton().disabled = true;
    };
    await m.sellarConLlave({}, p);
    expect(cerradas.at(-1)).toBe(true);
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe("Probar de nuevo");
    expect(document.getElementById("seal-status")?.textContent).toContain("Todavía no sabemos si se selló");
    // Otra pintada que lo apague (la lista cerrada) no lo deja apagado.
    boton().disabled = true;
    m.pintarElBoton(boton());
    expect(boton().disabled).toBe(false);
    // Y su toque pregunta por la ruta 9 (no un sello nuevo).
    expect(h.contados.filter(([e]) => e === "seal_failed")).toHaveLength(1);
  });

  describe("si la red tarda en decir si quedó sellada", () => {
    const tarda = textoDeLaLlave("llGrabarTarda", "es");
    /** Toca Sellar y queda preguntándole a la red, que contesta cuando la prueba quiere. */
    async function preguntando() {
      vi.useFakeTimers({ now: 1_800_000_000_000 });
      let contestar: (r: unknown) => void = () => undefined, cortar: (e: Error) => void = () => undefined;
      h.resolver = (paso) => {
        paso?.("verifying");
        return new Promise((bien, mal) => {
          contestar = bien;
          cortar = mal;
        });
      };
      h.lp = {
        ...llaveFalsa({ tocar: () => Promise.resolve({ tipo: "incierto" }) }),
        seguirSello: async (_r: unknown, _l: unknown, resolver: (i: unknown) => Promise<{ estado: string }>) =>
          (await resolver({})).estado === "entro" ? { tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: C_DE_PRUEBA } } : { tipo: "fallo", fallo: "F3-no-entro" },
      };
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await vi.advanceTimersByTimeAsync(0);
      const fin = m.sellarConLlave({}, paginaFalsa());
      await vi.advanceTimersByTimeAsync(0);
      expect(boton().textContent).toBe("verifying");
      return { m, fin, contestar: (r: unknown) => contestar(r), cortar: (e: Error) => cortar(e) };
    }

    it("a los segundos la tecla lo dice en el mismo lugar, y también el lector de pantalla", async () => {
      const { m, fin, contestar } = await preguntando(), linea = document.getElementById("seal-status") as HTMLElement;
      linea.className = "txstatus es-paso";
      await vi.advanceTimersByTimeAsync(m.TARDA_EN_REVISAR_MS - 10);
      expect(boton().textContent).toBe("verifying");
      await vi.advanceTimersByTimeAsync(20);
      expect([boton().textContent, linea.textContent, boton().disabled]).toEqual([tarda, tarda, true]);
      contestar({ estado: "no-entro" });
      await fin;
      expect(boton().textContent).not.toBe(tarda);
      expect(boton().disabled).toBe(false);
    });

    it("sin internet no lo dice: la línea del corte ya cuenta por qué, y serían dos avisos", async () => {
      const { m, fin, contestar } = await preguntando();
      document.body.insertAdjacentHTML("beforeend", '<p id="sello-sin-internet">No tenés internet.</p>');
      await vi.advanceTimersByTimeAsync(m.TARDA_EN_REVISAR_MS + 20);
      expect(boton().textContent).toBe("verifying");
      document.getElementById("sello-sin-internet")?.remove();
      contestar({ estado: "no-entro" });
      await fin;
    });

    it("si internet se corta después de decirlo, la tecla vuelve a lo de antes, y lo dice otra vez cuando vuelve", async () => {
      const { m, fin, contestar } = await preguntando();
      await vi.advanceTimersByTimeAsync(m.TARDA_EN_REVISAR_MS + 20);
      expect(boton().textContent).toBe(tarda);
      document.body.insertAdjacentHTML("beforeend", '<p id="sello-sin-internet">No tenés internet.</p>');
      await vi.advanceTimersByTimeAsync(1_000);
      expect(boton().textContent).toBe("verifying");
      document.getElementById("sello-sin-internet")?.remove();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(boton().textContent).toBe(tarda);
      contestar({ estado: "no-entro" });
      await fin;
    });

    it.each(["entro", "no-entro", "se corta"])("si contesta antes, lo que la tecla diga después no se pisa: %s", async (como) => {
      const { m, fin, contestar, cortar } = await preguntando();
      await vi.advanceTimersByTimeAsync(5_000);
      if (como === "se corta") cortar(new Error("sin red"));
      else contestar({ estado: como });
      await fin;
      // Otra vez el mismo texto, por algo más nuevo: el reloj de antes ya no corre.
      boton().textContent = "verifying";
      await vi.advanceTimersByTimeAsync(m.TARDA_EN_REVISAR_MS * 2);
      expect(boton().textContent).toBe("verifying");
    });
  });

  it("una lista de campaña que se cambió después de pasarla no se sella con la llave: va al camino de hoy y su aviso", async () => {
    h.campanaCambiada = true;
    let toques = 0;
    h.lp = llaveFalsa({ tocar: () => (toques++, new Promise(() => undefined)) });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    expect(toques).toBe(0);
  });

  it("si el camino de hoy dejó un sello de esta lista sin saber si entró, la llave no firma otro: lo averigua el camino de hoy", async () => {
    const { network } = await import("../stellar/config");
    const antes = network.contractId;
    (network as { contractId: string | null }).contractId = antes || "CCONTRATO";
    h.pendienteDeHoy = true;
    let toques = 0;
    h.lp = llaveFalsa({ tocar: () => (toques++, new Promise(() => undefined)) });
    try {
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
      expect(toques).toBe(0);
    } finally {
      (network as { contractId: string | null }).contractId = antes;
    }
  });

  it("un sello retomado se anota con el premio como lo escribió la persona y la hora en que se selló", async () => {
    h.lp = llaveFalsa({
      tocar: () => Promise.resolve({ tipo: "enviado" }),
      seguir: async () => ({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: "C" }, retomado: { ganadores: 3, meta: "Sorteo de comunidad", premio: "", desde: 1_800_000_000_000 } }),
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    await m.sellarConLlave({}, p);
    expect(p.sellada[0]).toMatchObject({ prize: "", numWinners: 3, ts: 1_800_000_000 });
    expect(p.repuestos).toEqual([["", 3]]);
  });

  it("el embudo cuenta el sello que sale y el que falla, como el camino de hoy; una pregunta no cuenta como sello", async () => {
    h.lp = llaveFalsa({ tocar: () => Promise.resolve({ tipo: "rechazado" }), seguir: async () => ({ tipo: "fallo", fallo: "F6" }) });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    await m.sellarConLlave({}, paginaFalsa());
    expect(h.contados.map(([e]) => e)).toEqual(["seal_sent", "seal_failed"]);
    expect(h.contados[1]?.[1]).toMatchObject({ error: "roundTooSoon" });
  });

  it("dos esperas del módulo a la vez: las dos terminan, y la de la lista sin resolver dice que todavía no se sabe", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await vi.advanceTimersByTimeAsync(0);
    // Un toque sin el módulo: espera con tope.
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    // Mientras tanto aparece un sello guardado de esta lista (otra pestaña): el toque siguiente espera también.
    const huella = await huellaDeLaLista();
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
    await vi.advanceTimersByTimeAsync(m.TOPE_DEL_MODULO_MS + 10);
    expect(document.getElementById("seal-status")?.textContent).toBe("Todavía no sabemos si se selló. Probá de nuevo en un momento.");
  });

  /** Un sello que termina bien después de un desbloqueo que tardó más que el gesto (jsdom no tiene `userActivation`). */
  async function selladaSinGesto(): Promise<{ pedidas: () => number }> {
    let pedidas = 0;
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: () => ((pedidas += 1), Promise.resolve()) });
    // Como un navegador sin la pantalla completa puesta (jsdom no la trae).
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });
    h.lp = llaveFalsa({
      tocar: (_l, alDesbloquear) => Promise.resolve().then(() => (alDesbloquear(), { tipo: "enviado" })),
      seguir: async () => ({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: "C" } }),
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    await m.sellarConLlave({}, paginaFalsa());
    return { pedidas: () => pedidas };
  }

  it.each(["0", "1"])("medición local del sello con bandera %s, sin lista ni cuenta", async (bandera) => {
    const mark = vi.fn(), clearMarks = vi.fn();
    vi.stubEnv("VITE_MEDIR_SELLO", bandera);
    vi.stubGlobal("performance", { now: performance.now.bind(performance), mark, clearMarks });
    try {
      await selladaSinGesto();
      // Consumir el gesto pendiente antes de desmontar esta página simulada.
      document.body.insertAdjacentHTML("beforeend", '<div class="espera"><button id="gesto-marca"></button></div>');
      document.getElementById("gesto-marca")?.click();
      expect(mark.mock.calls).toEqual(bandera === "1" ? [["tinkazo:sello", { detail: {
        camino: "huella", desbloqueo: "hasta-20s", desenlaceMs: expect.any(Number), confirmado: true, duda: false,
      } }]] : []);
      expect(clearMarks.mock.calls).toEqual(bandera === "1" ? [["tinkazo:sello"]] : []);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("si el desbloqueo tardó más que el gesto, el primer toque en la espera en grande pide la pantalla completa, una sola vez", async () => {
    sessionStorage.clear();
    const { pedidas } = await selladaSinGesto();
    expect(pedidas()).toBe(0);
    document.body.insertAdjacentHTML("beforeend", `<div class="espera"><button id="elegir">Elegir juego</button></div>`);
    document.getElementById("elegir")?.click();
    expect(pedidas()).toBe(1);
    document.getElementById("elegir")?.click();
    expect(pedidas()).toBe(1);
  });

  /**
   * Un toque que queda en "no se sabe" porque otra pestaña estaba firmando esta lista (su sello guardado), y después esa pestaña
   * lo resuelve: el sello guardado ya no está. Devuelve la página falsa y cuántos toques pidieron el desbloqueo.
   */
  async function sinResolverQueResolvioOtra(): Promise<{ p: ReturnType<typeof paginaFalsa>; toques: () => number; m: typeof import("./llave-sello"); huella: string }> {
    const huella = await huellaDeLaLista();
    let toques = 0;
    h.lp = llaveFalsa({
      tocar: () => {
        toques++;
        return Promise.resolve({ tipo: "incierto" });
      },
      seguir: async () => {
        localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
        return { tipo: "fallo", fallo: "F3-incierto" };
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    p.cerrarLista = (v: boolean) => {
      if (v) boton().disabled = true;
    };
    await m.sellarConLlave({}, p);
    // La otra pestaña preguntó por el sello, quedó sellado y lo anotó en Mis sorteos.
    localStorage.removeItem("tinkazo.llave.testnet.pendiente");
    return { p, toques: () => toques, m, huella };
  }

  it("si otra pestaña resolvió lo que quedó sin resolver, el botón sigue encendido con la lista cerrada (nunca apagado)", async () => {
    const { m } = await sinResolverQueResolvioOtra();
    boton().disabled = true;
    m.pintarElBoton(boton());
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe("Probar de nuevo");
    // Ese toque solo pregunta: la tecla no nombra la huella (#850).
    m.avisarQuePideLaHuella(boton());
    expect(document.getElementById("tecla-huella")?.hidden ?? true).toBe(true);
  });

  it("si otra pestaña la dejó sellada y sin sortear, el toque la retoma como Mis sorteos y no sella otra vez", async () => {
    const { p, toques, m, huella } = await sinResolverQueResolvioOtra();
    h.historia = [{ organizer: "GAAA", listHash: huella, id: "42", sealedAt: Math.floor(Date.now() / 1000), prize: "Una mochila", numWinners: 1, names: h.nombres, count: 2, round: 7 }];
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(p.retomadas).toHaveLength(1);
    expect(p.retomadas[0]).toMatchObject({ id: "42", listHash: huella });
    expect(toques()).toBe(1);
  });

  it("si otra pestaña ya la sorteó, el toque lo dice y no sella; otro toque sella, a propósito", async () => {
    const { p, toques, m, huella } = await sinResolverQueResolvioOtra();
    h.historia = [{ organizer: "GAAA", listHash: huella, id: "42", sealedAt: Math.floor(Date.now() / 1000), prize: "Una mochila", numWinners: 1, names: h.nombres, winners: ["Ana"], count: 2, round: 7 }];
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(p.retomadas).toHaveLength(0);
    expect(toques()).toBe(1);
    expect(boton().disabled).toBe(false);
    expect(document.getElementById("seal-status")?.textContent).toBe("Esta lista ya se sorteó. La ves en Mis sorteos.");
    m.sellarConLlave({}, p);
    expect(toques()).toBe(2);
  });

  it("si en Mis sorteos no hay nada de esta lista, el toque sigue y sella", async () => {
    const { p, toques, m } = await sinResolverQueResolvioOtra();
    h.historia = [];
    m.sellarConLlave({}, p);
    expect(toques()).toBe(2);
    expect(p.retomadas).toHaveLength(0);
  });

  it("la pantalla completa se pide en el mismo toque, justo después de pedir el desbloqueo y con el gesto vivo; una pregunta no la pide", async () => {
    Object.defineProperty(navigator, "userActivation", { configurable: true, value: { isActive: true } });
    try {
      const orden: string[] = [];
      h.lp = llaveFalsa({
        tocar: (_l, _d, alPreguntar, alPedir) => {
          if (orden.includes("get")) {
            alPreguntar?.();
            return new Promise(() => undefined);
          }
          orden.push("get");
          alPedir?.();
          return new Promise(() => undefined);
        },
      });
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      const p = paginaFalsa();
      p.pedirLaGrande = ((c: boolean) => void orden.push(`grande:${c}`)) as never;
      m.sellarConLlave({}, p);
      expect(orden).toEqual(["get", "grande:true"]);
      // Otro toque que solo pregunta por un sello que pudo salir (el primero sigue en curso, así que se prueba con otra página): no
      // pide nada mientras no se sepa en qué quedó.
      const p2 = paginaFalsa();
      p2.pedirLaGrande = ((c: boolean) => (orden.push(`grande2:${c}`), true)) as never;
      vi.resetModules();
      const m2 = await import("./llave-sello");
      m2.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      m2.sellarConLlave({}, p2);
      expect(orden.filter((x) => x.startsWith("grande2"))).toEqual([]);
    } finally {
      Reflect.deleteProperty(navigator, "userActivation");
    }
  });

  it("la primera vez en Oficial en este navegador, la misma confirmación que el camino de hoy: su Sellar es el gesto de la llave", async () => {
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    try {
      let toques = 0;
      h.lp = llaveFalsa({ tocar: () => (toques++, new Promise(() => undefined)) });
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      const p = paginaFalsa();
      p.sellar = () => void m.sellarConLlave({}, p);
      expect(m.sellarConLlave({}, p)).not.toBeNull();
      expect(toques).toBe(0);
      const sellar = document.querySelector<HTMLButtonElement>(".dlg-main");
      expect(sellar?.textContent).toBe("Sellar");
      sellar?.click();
      // El desbloqueo se pidió en el clic de Sellar, y la próxima vez ya no pregunta.
      expect(toques).toBe(1);
      expect(document.querySelector(".dlg-main")).toBeNull();
      expect(localStorage.getItem("tinkazo.oficial.confirmado")).toBe("1");
    } finally {
      (network as { name: string }).name = antes;
    }
  });

  it("si ese primer toque cierra la espera (Volver a la página), no pide la pantalla completa", async () => {
    sessionStorage.clear();
    const { pedidas } = await selladaSinGesto();
    document.body.insertAdjacentHTML("beforeend", `<div class="espera"><button id="volver">Volver a la página</button></div>`);
    document.getElementById("volver")?.addEventListener("click", () => document.querySelector(".espera")?.remove());
    document.getElementById("volver")?.click();
    expect(pedidas()).toBe(0);
  });
});

describe("el botón de sellar con la llave, vuelta 4 de la revisión", () => {
  afterEach(() => {
    // Mis sorteos vuelve a bajar enseguida (esto también saca el que quedó lento: la fábrica de `vi.mock` queda guardada).
    misSorteosBajanAsi(null);
  });

  async function huellaDeLaLista(): Promise<string> {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    return bytesToHex(listHash(h.nombres));
  }

  /** Un toque que queda en "no se sabe" (F3-incierto, con su sello guardado), y después otra pestaña lo resuelve. */
  async function quedoSinResolverYOtraLoResolvio(): Promise<{ p: ReturnType<typeof paginaFalsa>; toques: () => number; m: typeof import("./llave-sello"); huella: string }> {
    const huella = await huellaDeLaLista();
    let toques = 0;
    h.lp = llaveFalsa({
      tocar: () => {
        toques++;
        return Promise.resolve({ tipo: "incierto" });
      },
      seguir: async () => {
        localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
        return { tipo: "fallo", fallo: "F3-incierto" };
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    p.cerrarLista = (v: boolean) => {
      if (v) boton().disabled = true;
    };
    await m.sellarConLlave({}, p);
    localStorage.removeItem("tinkazo.llave.testnet.pendiente");
    return { p, toques: () => toques, m, huella };
  }

  /** La pantalla completa de verdad no está en jsdom: se cuenta cada pedido. */
  function contarPantallaCompleta(): () => number {
    let pedidas = 0;
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: () => ((pedidas += 1), Promise.resolve()) });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });
    return () => pedidas;
  }

  it.each([
    ["la página espera a internet", true, []],
    ["la página no espera", false, [["F3-incierto", {}]]],
  ])("cuando no se sabe si el sello entró y %s, la pantalla del fallo sale solo si hace falta", async (_que, si, pantallas) => {
    const huella = await huellaDeLaLista();
    const fallos: Array<[string, unknown]> = [];
    h.lp = llaveFalsa({
      fallos,
      tocar: () => Promise.resolve({ tipo: "incierto" }),
      seguir: async () => {
        localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
        return { tipo: "fallo", fallo: "F3-incierto" };
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const soltar = vi.fn();
    let antesDeSaber = -1;
    const esperaInternet = async (): Promise<boolean> => {
      antesDeSaber = soltar.mock.calls.length;
      return si;
    };
    await m.sellarConLlave({}, { ...paginaFalsa(), pedirLaGrande: () => false, soltarLoPedido: soltar, esperaInternet });
    expect(fallos).toEqual(pantallas);
    // Si va a seguir sola, la pantalla completa del toque se queda: volver a pedirla necesitaría otro toque, en plena espera.
    expect([antesDeSaber, soltar.mock.calls.length]).toEqual([0, si ? 0 : 1]);
    // La lista sigue cerrada y la tecla pregunta, espere o no.
    expect(boton().textContent).toBe("Probar de nuevo");
  });

  /** Deja la página con un sello en duda de esta lista, como después de un F3-incierto. */
  async function enDuda(p: Partial<ReturnType<typeof paginaFalsa>> & { esperaInternet?: () => Promise<boolean> } = {}) {
    const huella = await huellaDeLaLista();
    h.lp = llaveFalsa({
      tocar: () => Promise.resolve({ tipo: "incierto" }),
      seguir: async () => {
        localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
        return { tipo: "fallo", fallo: "F3-incierto" };
      },
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const pagina = { ...paginaFalsa(), pedirLaGrande: () => false, ...p };
    return { m, pagina, fin: m.sellarConLlave({}, pagina) as Promise<void> };
  }
  const linea = (): string => document.getElementById("seal-status")?.textContent ?? "";

  it("mientras se comprueba si se cortó internet la tecla sigue apagada, sin decir Probar de nuevo, y el cambio de modo sigue esperando", async () => {
    let contesta: (si: boolean) => void = () => undefined;
    const mandando: boolean[] = [];
    const { m, fin } = await enDuda({ marcarMandando: ((v: boolean) => void mandando.push(v)) as () => undefined, esperaInternet: () => new Promise<boolean>((r) => (contesta = r)) });
    await new Promise((r) => setTimeout(r, 0));
    m.pintarElBoton(boton());
    expect([boton().disabled, boton().textContent === "Probar de nuevo", mandando.includes(false)]).toEqual([true, false, false]);
    contesta(false);
    await fin;
    expect([boton().disabled, boton().textContent, mandando.at(-1)]).toEqual([false, "Probar de nuevo", false]);
  });

  it("si deja de esperar a internet, la línea dice que ya no sigue sola, también al volver a pintar la tecla, hasta el toque siguiente", async () => {
    const { m, pagina, fin } = await enDuda();
    await fin;
    expect(linea()).toContain("Todavía no sabemos si se selló");
    m.yaNoSigueSola();
    for (let i = 0; i < 2; i++) m.pintarElBoton(boton());
    expect([boton().textContent, linea()]).toEqual(["Probar de nuevo", textoDeLaLlave("llNoSigoSolo", "es")]);
    await m.sellarConLlave({}, pagina);
    expect(linea()).toContain("Todavía no sabemos si se selló");
  });

  it("si entra otra persona, el sello en duda de la de antes no le deja la tecla, la línea ni la lista cerrada", async () => {
    const { m, fin } = await enDuda();
    await fin;
    h.cerrada = true;
    h.lineaAfuera = 0;
    h.quien = "GBBB";
    boton().textContent = "Sortear";
    m.pintarElBoton(boton());
    expect([boton().textContent, h.cerrada, h.lineaAfuera]).toEqual(["Sortear", false, 1]);
    // El sello guardado sigue siendo de quien lo pidió: no se toca.
    expect(localStorage.getItem("tinkazo.llave.testnet.pendiente")).toContain(C_DE_PRUEBA);
  });

  it("al volver internet solo pregunta: sin un sello en duda no toca la llave, y con uno se lo dice", async () => {
    const huella = await huellaDeLaLista();
    const toques: unknown[] = [];
    h.lp = llaveFalsa({
      tocar: ((...a: unknown[]) => {
        toques.push(a[5]);
        return Promise.resolve({ tipo: "incierto" });
      }) as never,
      seguir: async () => ({ tipo: "fallo", fallo: "F3-incierto" }),
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = { ...paginaFalsa(), pedirLaGrande: () => false };
    expect(m.sellarConLlave({ soloPreguntar: true }, p)).toBeNull();
    expect(toques).toEqual([]);
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
    await m.sellarConLlave({ soloPreguntar: true }, p);
    expect(toques).toEqual([true]);
  });

  it("con un sello guardado de esta lista no se firma otro: el toque solo pregunta por el guardado y lo retoma con su número", async () => {
    const huella = await huellaDeLaLista();
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
    let preguntas = 0;
    let desbloqueos = 0;
    h.lp = llaveFalsa({
      tocar: (_lista, alDesbloquear, alPreguntar) => {
        if (alPreguntar) {
          preguntas++;
          alPreguntar();
          return Promise.resolve({ tipo: "sellado" });
        }
        desbloqueos++;
        alDesbloquear();
        return Promise.resolve({ tipo: "enviado" });
      },
      seguir: async () => ({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: C_DE_PRUEBA }, retomado: { ganadores: 1, meta: "Una mochila", premio: "Una mochila", desde: Date.now() } }),
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    p.pedirLaGrande = () => false;
    await m.sellarConLlave({}, p);
    expect([desbloqueos, preguntas, h.contados.filter(([e]) => e === "seal_sent").length]).toEqual([0, 1, 0]);
    expect(p.sellada).toHaveLength(1);
    expect(p.retomadas).toHaveLength(0);
  });

  it("si la página no quiere la espera en grande (el stand, el ensayo o la grande apagada), el primer toque en la espera no pide la pantalla completa", async () => {
    sessionStorage.clear();
    const pedidas = contarPantallaCompleta();
    h.lp = llaveFalsa({
      tocar: (_l, alDesbloquear) => Promise.resolve().then(() => (alDesbloquear(), { tipo: "enviado" })),
      seguir: async () => ({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: "C" } }),
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    p.pedirLaGrande = () => false;
    await m.sellarConLlave({}, p);
    document.body.insertAdjacentHTML("beforeend", `<div class="espera"><button id="elegir-sin-grande">Elegir juego</button></div>`);
    document.getElementById("elegir-sin-grande")?.click();
    expect(pedidas()).toBe(0);
  });

  it("al retomar un sello guardado (un toque que solo pregunta), la espera en grande se abre al quedar sellada, y sin gesto la pantalla completa la pide el primer toque", async () => {
    sessionStorage.clear();
    const pedidas = contarPantallaCompleta();
    const grandes: boolean[] = [];
    h.lp = llaveFalsa({
      tocar: (_l, _d, alPreguntar) => {
        alPreguntar?.();
        return Promise.resolve({ tipo: "sellado" });
      },
      seguir: async () => ({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: "C" }, retomado: { ganadores: 1, meta: "Una mochila", premio: "Una mochila", desde: Date.now() } }),
    });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = paginaFalsa();
    p.pedirLaGrande = (c: boolean) => (grandes.push(c), true);
    await m.sellarConLlave({}, p);
    // Sin `userActivation` (jsdom), el toque ya no vale como gesto: la espera en grande sí, la pantalla completa después.
    expect(grandes).toEqual([false]);
    expect(p.sellada).toHaveLength(1);
    document.body.insertAdjacentHTML("beforeend", `<div class="espera"><button id="elegir-retomada">Elegir juego</button></div>`);
    document.getElementById("elegir-retomada")?.click();
    expect(pedidas()).toBe(1);
  });

  it("con el gesto vivo, una pregunta pide la pantalla completa recién cuando se sabe que quedó sellada, y si sigue sin saberse no la pide", async () => {
    sessionStorage.clear();
    Object.defineProperty(navigator, "userActivation", { configurable: true, value: { isActive: true } });
    contarPantallaCompleta();
    try {
      const casos: Array<[unknown, string[]]> = [
        [{ tipo: "fallo", fallo: "F3-incierto" }, ["preguntó", "supo"]],
        [{ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: "C" }, retomado: { ganadores: 1, meta: "Una mochila", premio: "Una mochila", desde: Date.now() } }, ["preguntó", "supo", "grande:true", "sellada"]],
      ];
      for (const [fin, esperado] of casos) {
        vi.resetModules();
        const orden: string[] = [];
        h.lp = llaveFalsa({
          tocar: (_l, _d, alPreguntar) => {
            alPreguntar?.();
            orden.push("preguntó");
            return Promise.resolve({ tipo: "x" });
          },
          seguir: async () => (orden.push("supo"), fin),
        });
        const m = await import("./llave-sello");
        m.caminoDelBoton(boton(), () => undefined);
        await new Promise((r) => setTimeout(r, 0));
        const p = paginaFalsa();
        p.pedirLaGrande = (c: boolean) => (orden.push(`grande:${c}`), true);
        p.alQuedarSellada = () => void orden.push("sellada");
        await m.sellarConLlave({}, p);
        expect(orden).toEqual(esperado);
      }
    } finally {
      Reflect.deleteProperty(navigator, "userActivation");
    }
  });

  it("si lo de la llave llega después del tope, la línea de que todavía no se sabe se va (el toque siguiente pregunta)", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    let llegar: (v: unknown) => void = () => undefined;
    const carga = new Promise((r) => (llegar = r));
    h.cargar = () => carga;
    const huella = await huellaDeLaLista();
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella)]));
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    await vi.advanceTimersByTimeAsync(m.TOPE_DEL_MODULO_MS + 10);
    expect(document.getElementById("seal-status")?.textContent).toBe("Todavía no sabemos si se selló. Probá de nuevo en un momento.");
    h.lp = llaveFalsa();
    llegar({});
    await vi.advanceTimersByTimeAsync(0);
    expect(document.getElementById("seal-status")?.textContent).toBe("");
  });

  it("si otra pestaña la selló con otro premio u otros ganadores, el toque la retoma con los de esa entrada y no sella otra vez", async () => {
    const { p, toques, m, huella } = await quedoSinResolverYOtraLoResolvio();
    h.historia = [{ organizer: "GAAA", listHash: huella, id: "42", sealedAt: Math.floor(Date.now() / 1000), prize: "Dos mochilas", numWinners: 2, names: h.nombres, count: 2, round: 7 }];
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(p.retomadas).toHaveLength(1);
    expect(p.retomadas[0]).toMatchObject({ id: "42", prize: "Dos mochilas", numWinners: 2 });
    expect(toques()).toBe(1);
  });

  it("si Mis sorteos todavía no bajó, el toque espera a que baje antes de reabrir la lista: nunca firma a ciegas", async () => {
    let bajar: () => void = () => undefined;
    const lenta = new Promise<void>((r) => (bajar = r));
    misSorteosBajanAsi(async () => {
      await lenta;
      return { historyOf: () => h.historia };
    });
    const { p, toques, m } = await quedoSinResolverYOtraLoResolvio();
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(toques()).toBe(1);
    expect(boton().textContent).toBe("Revisando…");
    expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
    // Baja sin nada de esta lista: la lista se abre y el botón vuelve. El toque siguiente sella, con su propio gesto.
    h.historia = [];
    bajar();
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).not.toBe("Revisando…");
    m.sellarConLlave({}, p);
    expect(toques()).toBe(2);
  });

  it("una fila del sello guardado que el módulo no toma no salta las guardas del sello: la lista de campaña cambiada va al camino de hoy", async () => {
    const huella = await huellaDeLaLista();
    // La forma de antes, sin lo firmado ni lo sellado y con una cuenta que no es una C: el módulo no la toma.
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([{ cuenta: "C", huella, nonce: "1", desde: Date.now() }]));
    h.campanaCambiada = true;
    let toques = 0;
    h.lp = llaveFalsa({ tocar: () => (toques++, new Promise(() => undefined)) });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    expect(toques).toBe(0);
  });

  it("F3-incierto con hasta cuándo ese sello todavía puede entrar: la línea de la página y la pantalla dicen cuánto falta", async () => {
    const fallos: Array<[string, unknown]> = [];
    const hasta = Date.now() + 40_000;
    h.lp = llaveFalsa({ fallos, tocar: () => Promise.resolve({ tipo: "incierto" }), seguir: async () => ({ tipo: "fallo", fallo: "F3-incierto", hasta }) });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    await m.sellarConLlave({}, paginaFalsa());
    expect(document.getElementById("seal-status")?.textContent).toBe("Todavía no sabemos si se selló. En unos segundos vamos a poder saberlo. Probá de nuevo entonces. No vamos a sellar dos veces.");
    expect(fallos).toEqual([["F3-incierto", { hasta }]]);
    expect(boton().textContent).toBe("Probar de nuevo");
  });

  it.each([
    ["contando por evento, el tope de la persona trae cuándo vuelve y la tecla vuelve a leer su cuenta", Date.now() + 3_600_000, 1],
    ["sin la hora, como siempre: no se lee nada", undefined, 0],
  ])("%s", async (_que, hasta, lecturas) => {
    const fallos: Array<[string, unknown]> = [];
    const releer = vi.fn();
    // La lectura la pone el ingreso propio: sin su bandera, ese código no viaja.
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    h.lp = llaveFalsa({ fallos, tocar: () => Promise.resolve({ tipo: "enviado" }), seguir: async () => ({ tipo: "fallo", fallo: "F4b-mes", ...(hasta ? { hasta } : {}) }) });
    const m = await import("./llave-sello");
    const tecla = await import("../ingreso/tecla");
    tecla.ponerAcciones({ releer });
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    // Como en la página (`freeze.ts`): mientras corre el toque hay un sello en curso, y leer ahí no hace nada.
    tecla.anotarSelloEnCurso(true);
    await m.sellarConLlave({}, paginaFalsa());
    expect(releer).not.toHaveBeenCalled();
    tecla.anotarSelloEnCurso(false);
    expect(fallos).toEqual([["F4b-mes", hasta ? { hasta } : {}]]);
    expect(releer).toHaveBeenCalledTimes(lecturas);
    vi.unstubAllEnvs();
  });

  it("al quedar sellada con la llave, se anota en este navegador: su sorteo no pasa por las compuertas de la cuenta del proveedor", async () => {
    const { network } = await import("../stellar/config");
    const antes = network.contractId;
    (network as { contractId: string | null }).contractId = antes || "CCONTRATO";
    try {
      h.lp = llaveFalsa({ tocar: () => Promise.resolve({ tipo: "enviado" }), seguir: async () => ({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: "C" } }) });
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      await m.sellarConLlave({}, paginaFalsa());
      const { selladoConLlave } = await import("../llave/sin-resolver");
      expect(selladoConLlave("testnet", network.contractId ?? "", "42", Date.now(), localStorage)).toBe(true);
      expect(selladoConLlave("testnet", network.contractId ?? "", "43", Date.now(), localStorage)).toBe(false);
    } finally {
      (network as { contractId: string | null }).contractId = antes;
    }
  });
});

describe("el primer toque nunca queda mudo", () => {
  /** La línea pegada al botón: lo siguiente que se lee en la página es ella (el dibujo de la huella va escondido para quien escucha). */
  const estado = (): string => document.querySelector("#btn-freeze + #llave-espera, #btn-freeze + .tecla-huella[aria-hidden] + #llave-espera")?.textContent ?? "";
  const PREPARANDO = "Un momento. Enseguida confirmás que sos vos.";
  const OTRA_VEZ = "Ya está. Tocá Sellar otra vez.";
  const COMO_SIEMPRE = "No pudimos preparar tu desbloqueo. Tocá Sellar y sellás como siempre.";
  /** El gesto de la persona, vivo o ya gastado. */
  function gesto(activo: boolean): void {
    Object.defineProperty(navigator, "userActivation", { value: { isActive: activo }, configurable: true });
  }
  afterEach(() => void Reflect.deleteProperty(navigator, "userActivation"));
  const calma = async (): Promise<void> => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  };

  /** Un toque con el módulo todavía sin bajar. Devuelve cómo hacer que llegue, y cuántas veces siguió solo ese toque. */
  async function toqueApurado() {
    let llegar: () => void = () => undefined;
    h.cargar = () => new Promise<unknown>((r) => (llegar = () => r({})));
    const m = await import("./llave-sello");
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    pintar();
    await calma();
    const p = { ...paginaFalsa(), siguio: 0, sellar: () => void p.siguio++ };
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    const llega = async (lp: unknown): Promise<void> => {
      h.lp = lp;
      llegar();
      await calma();
    };
    return { m, p, pintar, llega };
  }

  it("dice qué está pasando, y cuando llega sigue solo si el toque todavía vale", async () => {
    const { p, llega } = await toqueApurado();
    expect(boton().textContent).toBe("Revisando…");
    expect(estado()).toBe(PREPARANDO);
    gesto(true);
    await llega(llaveFalsa());
    expect(p.siguio).toBe(1);
    expect(estado()).toBe("");
    expect(boton().disabled).toBe(false);
  });

  it("si el toque ya no vale, pide otro; y mientras corre la revisión previa la línea sigue diciendo que espere", async () => {
    let revision: "revisando" | "listo" = "revisando";
    const { p, pintar, llega } = await toqueApurado();
    gesto(false);
    await llega(llaveFalsa({ estado: () => revision }));
    expect(estado()).toBe(PREPARANDO);
    revision = "listo";
    pintar();
    await calma();
    expect(estado()).toBe(OTRA_VEZ);
    expect(p.siguio).toBe(0);
    expect(boton().disabled).toBe(false);
  });

  it("si mientras tanto la persona tocó otra cosa, no se le pide la huella de golpe: pide otro toque", async () => {
    const { p, llega } = await toqueApurado();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    gesto(true);
    await llega(llaveFalsa());
    expect(p.siguio).toBe(0);
    expect(estado()).toBe(OTRA_VEZ);
  });

  it("si hay que preparar el aparato, sigue solo aunque el toque ya no valga: eso no pide la huella", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    const { p, llega } = await toqueApurado();
    gesto(false);
    await llega(llaveFalsa({ camino: () => "pedir-aparato" }));
    expect(p.siguio).toBe(1);
  });

  it("si por la conexión no baja, lo dice, y el toque siguiente sella como siempre", async () => {
    vi.useFakeTimers();
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(estado()).toBe(PREPARANDO);
    await vi.advanceTimersByTimeAsync(m.TOPE_DEL_MODULO_MS + 10);
    expect(estado()).toBe(COMO_SIEMPRE);
    expect(boton().disabled).toBe(false);
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    expect(estado()).toBe("");
  });

  it("un toque antes de saber si el aparato puede no se va callado a la cuenta de siempre: espera y sigue", async () => {
    let mirado: (a: unknown) => void = () => undefined;
    h.aparato = () => new Promise((r) => (mirado = r));
    h.lp = llaveFalsa();
    gesto(true);
    const m = await import("./llave-sello");
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    pintar();
    const p = { ...paginaFalsa(), siguio: 0, sellar: () => void p.siguio++ };
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(estado()).toBe(PREPARANDO);
    mirado({ enApp: false, puedeSellar: true, tipo: "celular" });
    await calma();
    expect(p.siguio).toBe(1);
  });

  it("si el aparato no se puede mirar, el botón no queda en Revisando: vuelve, y el toque sigue como siempre", async () => {
    let mirado: (a: unknown) => void = () => undefined;
    h.aparato = () => new Promise((r) => (mirado = r));
    h.lp = llaveFalsa({ camino: () => "proveedor" });
    gesto(false);
    const m = await import("./llave-sello");
    const pintar = deEstaPrueba((): void => {
      m.caminoDelBoton(boton(), pintar);
      m.pintarElBoton(boton());
    });
    pintar();
    const p = { ...paginaFalsa(), siguio: 0, sellar: () => void p.siguio++ };
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(boton().disabled).toBe(true);
    // Lo que contesta `revisarAparato` pasado su tope.
    mirado({ enApp: false, puedeSellar: false, tipo: "celular" });
    await calma();
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).not.toBe("Revisando…");
    expect(p.siguio).toBe(1);
    expect(m.sellarConLlave({}, p)).toBeNull();
  });
});

describe("en una compu compartida", () => {
  it("con la cuenta de sellar de otra persona guardada, quien entra no baja ni espera nada: sella como siempre", async () => {
    h.quien = "GBBB";
    h.historia = [{ id: "1" }];
    let bajadas = 0;
    h.cargar = () => (bajadas++, new Promise(() => undefined));
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 5));
    m.caminoDelBoton(boton(), () => undefined);
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    expect(bajadas).toBe(0);
  });

  it("un sello que termina cuando ya entró otra persona queda para quien lo pidió, con su cuenta de sellar", async () => {
    let terminar: (r: unknown) => void = () => undefined;
    h.lp = llaveFalsa({ tocar: () => Promise.resolve({ tipo: "enviado" }), seguir: () => new Promise((r) => (terminar = r)) });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = { ...paginaFalsa(), cerrada: null as boolean | null, cerrarLista: (c: boolean) => void (p.cerrada = c) };
    const fin = m.sellarConLlave({}, p);
    await new Promise((r) => setTimeout(r, 0));
    expect(p.cerrada).toBe(true);
    h.quien = "GBBB";
    terminar({ tipo: "sellado", raffleId: 42n, sello: { ronda: 7, cuenta: C_DE_PRUEBA }, retomado: { ganadores: 3, meta: "De Ana", desde: 1 } });
    await fin;
    // Solo se anota: la pantalla de quien está ahora queda con su lista abierta, su botón y sus campos.
    expect(p.sellada[0]).toMatchObject({ quien: "GAAA", cuenta: C_DE_PRUEBA, soloAnotar: true });
    expect(p.cerrada).toBe(false);
    expect(p.repuestos).toEqual([]);
    expect(boton().disabled).toBe(false);
    expect(boton().dataset.i).toBe("freeze");
    const { misCuentas } = await import("../llave/sin-resolver");
    expect(misCuentas("testnet", "GBBB", localStorage).cuentas).toEqual([]);
    expect(misCuentas("testnet", "GAAA", localStorage).cuentas).toContain(C_DE_PRUEBA);
  });

  it("un sello que no salió, o del que no se sabe, cuando ya entró otra persona: no se le muestra ni le cierra la lista", async () => {
    for (const final of [{ tipo: "fallo", fallo: "F3-incierto" }, { tipo: "fallo", fallo: "F1" }, { tipo: "revisando" }]) {
      vi.resetModules();
      h.quien = "GAAA";
      const fallos: Array<[string, unknown]> = [];
      let terminar: (r: unknown) => void = () => undefined;
      h.lp = llaveFalsa({ tocar: () => Promise.resolve({ tipo: "enviado" }), seguir: () => new Promise((r) => (terminar = r)), fallos });
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      const p = { ...paginaFalsa(), cerrada: null as boolean | null, cerrarLista: (c: boolean) => void (p.cerrada = c) };
      const fin = m.sellarConLlave({}, p);
      await new Promise((r) => setTimeout(r, 0));
      h.quien = "GBBB";
      terminar(final);
      await fin;
      expect(p.cerrada).toBe(false);
      expect(fallos).toEqual([]);
      expect(p.sellada).toEqual([]);
      expect(boton().disabled).toBe(false);
      expect(boton().textContent).not.toBe(textoDeLaLlave("llProbarDeNuevo", "es"));
    }
  });

  it("el sello que dejó sin resolver otra persona no frena su lista", async () => {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    const huella = bytesToHex(listHash(h.nombres));
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([{ ...filaDelSello(huella), dueno: marcaPara("GAAA") }]));
    h.quien = "GBBB";
    h.historia = [{ id: "1" }];
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 5));
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    h.quien = "GAAA";
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
  });
});

describe("el cupón y la compra con la llave (#552)", () => {
  it("con el camino de la llave, la página pregunta de fondo lo que atiende el portero, una sola vez", async () => {
    h.lp = llaveFalsa();
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.adelantos).toBe(1);
  });

  it("con otro camino no pregunta nada", async () => {
    h.lp = llaveFalsa({ camino: () => "proveedor" });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.adelantos).toBe(0);
  });

  it("Usar un cupón desde F8 dice Revisando en el botón mientras averigua, y otro toque no arranca nada", async () => {
    let acciones: { otraForma: (o?: { cupon?: boolean }) => void } | null = null;
    h.lp = {
      ...llaveFalsa({ camino: () => "salir-de-la-app" }),
      mostrarFallo: (_f: string, a: unknown) => void (acciones = a as typeof acciones),
    };
    let contestar: (v: unknown) => void = () => undefined;
    h.loComprado = () => new Promise((r) => (contestar = r));
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = { ...paginaFalsa(), sellos: [] as unknown[], sellar: (o?: unknown) => void p.sellos.push(o ?? null) };
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(acciones).not.toBeNull();
    const a = acciones as unknown as { otraForma: (o?: { cupon?: boolean }) => void };
    a.otraForma({ cupon: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toBe(textoDeLaLlave("llRevisando", "es"));
    a.otraForma({ cupon: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(h.pedidosDeLoComprado).toBe(1);
    // El portero tiene el cupón con la llave: se abre su ventana y el botón vuelve.
    contestar({ ofrece: { cupon: true, venta: false }, canjear: async () => ({ ok: false }) });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.cupones).toBe(1);
    expect(boton().dataset.llave).toBeUndefined();
    expect(boton().disabled).toBe(false);
    expect(p.sellos).toEqual([]);
    // Ya terminó: otro toque vuelve a averiguar. Sin el cupón en el portero, como antes: el camino de siempre con la caja del cupón.
    h.loComprado = async () => null;
    a.otraForma({ cupon: true });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.pedidosDeLoComprado).toBe(2);
    expect(p.sellos).toEqual([{ sinLlave: true, cupon: true }]);
    expect(boton().dataset.llave).toBeUndefined();
  });

  it("si averiguar no termina, al tope sigue como antes con la caja del cupón, y lo que llega tarde no abre nada", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    let acciones: { otraForma: (o?: { cupon?: boolean }) => void } | null = null;
    h.lp = {
      ...llaveFalsa({ camino: () => "salir-de-la-app" }),
      mostrarFallo: (_f: string, a: unknown) => void (acciones = a as typeof acciones),
    };
    let contestar: (v: unknown) => void = () => undefined;
    h.loComprado = () => new Promise((r) => (contestar = r));
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await vi.advanceTimersByTimeAsync(0);
    const p = { ...paginaFalsa(), sellos: [] as unknown[], sellar: (o?: unknown) => void p.sellos.push(o ?? null) };
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    const a = acciones as unknown as { otraForma: (o?: { cupon?: boolean }) => void };
    a.otraForma({ cupon: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(boton().disabled).toBe(true);
    expect(p.sellos).toEqual([]);
    // Nunca Revisando para siempre: pasado el tope, el camino de siempre con la caja del cupón, y el botón vuelve.
    await vi.advanceTimersByTimeAsync(m.TOPE_DEL_CUPON_MS + 10);
    expect(p.sellos).toEqual([{ sinLlave: true, cupon: true }]);
    expect(boton().dataset.llave).toBeUndefined();
    // Lo que contesta tarde ya no abre la ventana del cupón con la llave ni sella otra vez: un solo camino.
    contestar({ ofrece: { cupon: true, venta: false }, canjear: async () => ({ ok: true }) });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.cupones).toBe(0);
    expect(p.sellos).toEqual([{ sinLlave: true, cupon: true }]);
  });
});

describe("con el ingreso propio, el toque de Sellar no abre nada nuevo (#557)", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_LLAVE", "1");
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    // La herramienta a la vista, como al abrirla: la portada la ponen las pruebas que la miran.
    document.body.dataset.vista = "app";
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete document.body.dataset.vista;
  });

  it("con la cuenta del proveedor y la portada a la vista, preparar el aparato no se ofrece: espera a que se abra la herramienta", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    document.body.dataset.vista = "home";
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(0);
    // Al abrir la herramienta, la tecla se vuelve a pintar y ahí sí se ofrece, una vez.
    document.body.dataset.vista = "app";
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(1);
  });

  it("preparar el aparato no se ofrece en el toque: sella por el camino que ya tiene", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    // Lo que se ofreció con la página quieta no cuenta: el toque no abre nada.
    const antes = abiertos;
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    expect(abiertos).toBe(antes);
  });

  it("con la cuenta del proveedor, preparar el aparato se ofrece con la página quieta, una sola vez", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(1);
  });

  it("con la ventana de entrar abierta, la oferta espera a que se cierre", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    document.body.insertAdjacentHTML("beforeend", '<div class="ent-velo in-ventana"></div>');
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(0);
    document.querySelector(".ent-velo")?.remove();
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(1);
  });

  it("después de cancelar o fallar al preparar, la oferta con la página quieta descansa unas horas: no vuelve en cada carga (#792)", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    const { anotarDescanso } = await import("../llave/sin-resolver");
    anotarDescanso("testnet", h.quien, null, localStorage, Date.now());
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(0);
  });

  it("a quien siguió por la cuenta del proveedor desde el ingreso propio no se le ofrece preparar otra llave", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    localStorage.setItem("tinkazo.ingreso.por-el-proveedor.testnet", "1");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(0);
  });

  it("con la cuenta del proveedor, la oferta no cae durante un sorteo ni con la lista a medio armar", async () => {
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const tecla = await import("../ingreso/tecla");
    const m = await import("./llave-sello");
    tecla.anotarSelloEnCurso(true);
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    tecla.anotarSelloEnCurso(false);
    expect(abiertos).toBe(0);
    document.body.insertAdjacentHTML("beforeend", '<textarea id="ta">Ana</textarea>');
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(0);
    (document.getElementById("ta") as HTMLTextAreaElement).value = "";
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(abiertos).toBe(1);
  });

  it("sin la bandera, como hoy, se ofrece en el toque", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(abiertos).toBe(1);
  });

  it("sin la bandera, Ahora no en lo que abrió el toque de Sellar no pierde el toque: sella con la cuenta con que entró (#792)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    const abiertos: Array<{ ahoraNo?: () => void } | undefined> = [];
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: (a) => void abiertos.push(a) });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    const p = { ...paginaFalsa(), sellos: [] as unknown[], sellar: (o?: unknown) => void p.sellos.push(o ?? null) };
    expect(m.sellarConLlave({}, p)).not.toBeNull();
    expect(p.sellos).toEqual([]);
    abiertos[0]?.ahoraNo?.();
    expect(p.sellos).toEqual([{ sinLlave: true }]);
  });

  it("sin la bandera, después de una falla al preparar el toque de Sellar no la abre otra vez: sella (#792)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    localStorage.removeItem("tinkazo.llave.testnet.cuentas");
    const { anotarDescanso, DESCANSO_MS } = await import("../llave/sin-resolver");
    let abiertos = 0;
    h.lp = llaveFalsa({ camino: () => "pedir-aparato", abrir: () => void abiertos++ });
    const m = await import("./llave-sello");
    m.caminoDelBoton(boton(), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    anotarDescanso("testnet", h.quien, null, localStorage, Date.now());
    expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
    expect(abiertos).toBe(0);
    // Pasadas unas horas se ofrece de nuevo: una falla no es un Ahora no.
    anotarDescanso("testnet", h.quien, null, localStorage, Date.now() - DESCANSO_MS - 1);
    expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
    expect(abiertos).toBe(1);
  });

  it("con la cuenta del proveedor, la primera vez en Oficial pregunta Este sorteo cuenta como siempre: no lo aceptó en la ventana propia", async () => {
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    h.redLlave = "mainnet";
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "C", dueno: marcaPara("GAAA") }]));
    try {
      let toques = 0;
      h.lp = llaveFalsa({ tocar: () => (toques++, new Promise(() => undefined)) });
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
      expect(document.querySelector(".dlg-main")).not.toBeNull();
      expect(toques).toBe(0);
    } finally {
      (network as { name: string }).name = antes;
    }
  });

  it("la primera vez en Oficial no pregunta Este sorteo cuenta: se aceptó al entrar, y el toque pide solo el desbloqueo", async () => {
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    h.redLlave = "mainnet";
    h.etiqueta = "Tinkazo";
    localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "C", dueno: marcaPara("GAAA") }]));
    try {
      let toques = 0;
      h.lp = llaveFalsa({ tocar: () => (toques++, new Promise(() => undefined)) });
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      expect(m.sellarConLlave({}, paginaFalsa())).not.toBeNull();
      expect(document.querySelector(".dlg-main")).toBeNull();
      expect(toques).toBe(1);
    } finally {
      (network as { name: string }).name = antes;
    }
  });

  it("en Oficial, la sesión propia no espera ni lee la cuenta del proveedor: el camino la toma como nueva", async () => {
    const { network } = await import("../stellar/config");
    const antes = network.name;
    (network as { name: string }).name = "mainnet";
    h.redLlave = "mainnet";
    h.etiqueta = "Tinkazo";
    try {
      const vistos: Array<{ yaSello: boolean; cuentaDelProveedorActiva: boolean }> = [];
      h.lp = llaveFalsa({ camino: (d) => (vistos.push(d), "proveedor") });
      const m = await import("./llave-sello");
      m.caminoDelBoton(boton(), () => undefined);
      await new Promise((r) => setTimeout(r, 0));
      expect(m.sellarConLlave({}, paginaFalsa())).toBeNull();
      expect(vistos.at(-1)).toMatchObject({ yaSello: false, cuentaDelProveedorActiva: false });
    } finally {
      (network as { name: string }).name = antes;
    }
  });
});

describe("lo que baja antes del toque (`bajar-antes.ts`)", () => {
  afterEach(() => void ((h.etiqueta = "google"), vi.unstubAllEnvs()));
  it("la cuenta de Tinkazo pide también el módulo, y si no baja se sabe: así se ofrece recargar. Con otra cuenta no se pide", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { moduloDeLaCuentaPropia } = await import("./llave-sello"), cargar = vi.fn(async (): Promise<unknown> => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
    h.cargar = cargar;
    h.etiqueta = "Google";
    await expect(moduloDeLaCuentaPropia()).resolves.toBeUndefined();
    expect(cargar).not.toHaveBeenCalled();
    h.etiqueta = "Tinkazo";
    await expect(moduloDeLaCuentaPropia()).rejects.toThrow("Failed to fetch");
    cargar.mockResolvedValue({});
    await expect(moduloDeLaCuentaPropia()).resolves.toBeUndefined();
    expect(cargar).toHaveBeenCalledTimes(2);
  });
});

describe("con el ingreso propio, un toque que espera para seguir solo", () => {
  it("sigue siendo el momento del sorteo mientras espera, y cuando ya no sigue la página queda quieta", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = await import("./llave-sello");
      const tecla = await import("../ingreso/tecla");
      m.esperarElToque(() => undefined);
      expect(tecla.enElMomento()).toBe(true);
      // Sin la bandera, la llave no anota nada: como hoy.
      tecla.anotarToqueQueEspera(null);
      vi.stubEnv("VITE_INGRESO_PROPIO", "");
      m.esperarElToque(() => undefined);
      expect(tecla.enElMomento()).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("la lectura del estado de la llave con la cuenta del proveedor (#608)", () => {
  it("sin ingreso propio tampoco olvida entre el toque, la espera y el resultado hasta la lista siguiente", async () => {
    const { app } = await import("../state");
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    const { marcarToqueQueEspera, marcarQueEsperaALaRed } = await import("./toque-que-espera");
    h.lp = llaveFalsa();
    (await import("./llave-sello")).laLlave();
    expect(h.alCrear).toHaveBeenCalledOnce();
    const { enElMomento, alQuedarQuieta } = h.alCrear.mock.calls[0]![0];
    const olvidar = vi.fn();
    expect(enElMomento()).toBe(false);
    marcarTocoSellar(true);
    expect(enElMomento()).toBe(true);
    alQuedarQuieta(olvidar);
    marcarToqueQueEspera(Date.now() + 11_000);
    marcarTocoSellar(false);
    await Promise.resolve();
    expect(enElMomento()).toBe(true);
    marcarToqueQueEspera(null);
    marcarQueEsperaALaRed(true);
    await Promise.resolve();
    expect(enElMomento()).toBe(true);
    app.frozen = {} as never;
    app.drawn = {} as never;
    marcarQueEsperaALaRed(false);
    document.dispatchEvent(new Event("tinkazo:paso"));
    await Promise.resolve();
    expect(enElMomento()).toBe(true);
    expect(olvidar).not.toHaveBeenCalled();
    app.drawn = app.frozen = null;
    document.dispatchEvent(new Event("tinkazo:paso"));
    await Promise.resolve();
    document.dispatchEvent(new Event("tinkazo:paso"));
    await Promise.resolve();
    expect(olvidar).toHaveBeenCalledTimes(1);
  });

  it("si la lectura falla, se vuelve a intentar con la página quieta pasado un rato, y la que salió no se repite", async () => {
    let lecturas = 0;
    let sale = false;
    h.lp = { ...llaveFalsa(), refrescarMisCuentas: async () => (lecturas++, sale) };
    let ahora = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => ahora);
    try {
      const m = await import("./llave-sello");
      const mirar = async (): Promise<void> => {
        m.caminoDelBoton(boton(), () => undefined);
        await new Promise((r) => setTimeout(r, 0));
      };
      await mirar();
      await mirar();
      expect(lecturas).toBe(1);
      // Falló: enseguida no se vuelve a pedir, pero pasado el freno sí.
      await mirar();
      expect(lecturas).toBe(1);
      ahora += m.REINTENTO_DEL_ESTADO_MS + 1;
      sale = true;
      await mirar();
      expect(lecturas).toBe(2);
      // Salió: no se vuelve a leer en esta página.
      ahora += m.REINTENTO_DEL_ESTADO_MS + 1;
      await mirar();
      expect(lecturas).toBe(2);
    } finally {
      vi.mocked(Date.now).mockRestore();
    }
  });
});

describe("otra pestaña olvida la cuenta de este aparato (#608)", () => {
  it("repinta sin interrumpir a quien escribe la lista", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = await import("./llave-sello");
      const texto = document.createElement("textarea");
      document.body.append(texto);
      texto.focus();
      const repintar = deEstaPrueba(() => { boton().dataset.momento = "preparar"; });
      m.caminoDelBoton(boton(), repintar);
      const key = "tinkazo.llave.testnet.cuentas";
      const oldValue = localStorage.getItem(key);
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue: null }));
      expect(boton().dataset.momento).toBe("preparar");
      expect(document.getElementById("llave-espera")?.textContent ?? "").toBe("");
      expect(document.activeElement).toBe(texto);
      // Al salir del campo la dice, pero no en el acto: si salió para tocar la tecla, nada se mueve bajo el dedo.
      texto.blur();
      expect(document.getElementById("llave-espera")?.textContent ?? "").toBe("");
      await vi.waitFor(() => expect(document.getElementById("llave-espera")?.textContent).toContain("ya no puede sellar"), 3_000);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("la que se olvidó al quedar quieta también dice por qué, junto con la tecla, y nunca con la portada ni con una lista sellada a la vista", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    const { app } = await import("../state");
    try {
      h.lp = llaveFalsa();
      (await import("./llave-sello")).laLlave();
      const { alPerderLaCuenta } = h.alCrear.mock.calls[0]![0] as { alPerderLaCuenta: () => void };
      const linea = (): string => document.getElementById("llave-espera")?.textContent ?? "";
      boton().dataset.momento = "preparar";
      // Todavía tiene su cuenta: no hay nada que decir.
      alPerderLaCuenta();
      expect(linea()).toBe("");
      localStorage.removeItem("tinkazo.llave.testnet.cuentas");
      document.body.dataset.vista = "portada";
      alPerderLaCuenta();
      expect(linea()).toBe("");
      document.body.dataset.vista = "app";
      app.frozen = {} as never;
      alPerderLaCuenta();
      expect(linea()).toBe("");
      app.frozen = null;
      alPerderLaCuenta();
      expect(linea()).toMatch(/ya no puede sellar\. Podés preparar(lo|la) otra vez\.$/);
    } finally {
      app.frozen = null;
      delete document.body.dataset.vista;
      vi.unstubAllEnvs();
    }
  });

  it("la tecla de esta pestaña se vuelve a pintar enseguida y, si pasó a Preparar, la línea junto a ella dice por qué", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const m = await import("./llave-sello");
      let pintadas = 0;
      // La página de verdad repinta la tecla con lo que dice el aparato: sin la cuenta, Preparar.
      const repintar = deEstaPrueba(() => {
        pintadas++;
        if (!localStorage.getItem("tinkazo.llave.testnet.cuentas")) boton().dataset.momento = "preparar";
      });
      m.caminoDelBoton(boton(), repintar);
      const antes = localStorage.getItem("tinkazo.llave.testnet.cuentas");
      const pintadasAntes = pintadas;
      localStorage.removeItem("tinkazo.llave.testnet.cuentas");
      window.dispatchEvent(new StorageEvent("storage", { key: "tinkazo.llave.testnet.cuentas", oldValue: antes, newValue: null }));
      expect(pintadas).toBeGreaterThan(pintadasAntes);
      expect(boton().dataset.momento).toBe("preparar");
      expect(document.getElementById("llave-espera")?.textContent).toMatch(/ya no puede sellar\. Podés preparar(lo|la) otra vez\.$/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
