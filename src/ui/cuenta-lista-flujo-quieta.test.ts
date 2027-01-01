// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que el toque de Sellar necesita de la cuenta se baja y se lee con la página quieta (#576, `docs/ux.md`, principio 9):
 * `adelantarLoDelSello` baja las piezas del paso de la cuenta y lee su estado, y el toque usa eso sin pedir ninguna pieza nueva ni
 * preguntar a la red. Cada pieza anota cuándo se pidió: al resolver `import()` el motor lee `then` del módulo, y ahí se anota (como
 * en `cuenta-lista-flujo.test.ts`). El navegador baja una pieza la primera vez que se pide: lo que se pide otra vez ya está. Una
 * pieza que el toque pide y que no se había pedido antes del toque es una descarga entre el toque y la espera.
 */

type Local = { activacion: "lista" | "falta" | "no-se-sabe"; proteccion: "lista" | "no-se-sabe" };

const h = vi.hoisted(() => ({
  red: "mainnet" as "mainnet" | "testnet",
  sinGrabar: false,
  app: { frozen: null as unknown, drawn: null as unknown },
  billetera: null as unknown,
  estado: vi.fn(),
  abrir: vi.fn(),
  /** Las piezas que se pidieron con `import()`, en orden. */
  pedidas: [] as string[],
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => h.sinGrabar, enPractica: () => false }));
vi.mock("../state", () => ({ app: h.app }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
vi.mock("./cuenta-lista", () => ({
  get then() {
    h.pedidas.push("cuenta-lista");
    return undefined;
  },
  abrirCuentaLista: (...a: unknown[]) => h.abrir(...a),
}));
vi.mock("../stellar/wallet-pollar", () => ({
  get then() {
    h.pedidas.push("wallet-pollar");
    return undefined;
  },
  pollarWallet: { label: "Google" },
  puedeUsarDesbloqueo: async () => false,
}));
vi.mock("./wallet-ui", () => ({
  get then() {
    h.pedidas.push("wallet-ui");
    return undefined;
  },
  currentSession: () => ({ address: "GAAA", mail: "ana@example.org" }),
  cerrarSesion: async () => undefined,
  entrar: async () => undefined,
  openPicker: async () => undefined,
}));
vi.mock("./modo-ui", () => ({
  get then() {
    h.pedidas.push("modo-ui");
    return undefined;
  },
  pasarAModo: () => true,
  practicarEnPrueba: () => undefined,
  puedeCambiarDeModo: () => true,
  haceFaltaConfirmar: () => false,
  yaConfirmoPrimerOficial: () => true,
  marcarPrimerOficial: () => undefined,
}));
vi.mock("./cuenta-lista-acceso", () => ({
  get then() {
    h.pedidas.push("cuenta-lista-acceso");
    return undefined;
  },
  fuenteDelAcceso: () => null,
}));
vi.mock("./participants", () => ({ parseNames: () => [] }));
vi.mock("./freeze", () => ({ freeze: async () => undefined }));
vi.mock("./contadores", () => ({ contarPasoOficial: () => undefined }));
vi.mock("@stellar/stellar-sdk", () => ({}));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => undefined }));

const pollar = (local: Local, address = "GAAA") => ({
  submitsItself: true,
  address,
  label: "Google",
  estadoOficialLocal: () => local,
  estadoOficial: (...a: unknown[]) => h.estado(...a),
});
const TODO = { activacion: "lista", proteccion: "lista", correoConfirmado: false, tieneLlaves: false, unicoNavegador: false, correoDeLaCuenta: null };
const CREADA: Local = { activacion: "lista", proteccion: "no-se-sabe" };
const LISTA: Local = { activacion: "lista", proteccion: "lista" };
const PIEZAS = ["cuenta-lista", "wallet-pollar", "wallet-ui", "modo-ui", "cuenta-lista-acceso"];

const flujo = () => import("./cuenta-lista-flujo");

/** La página quieta: adelanta lo del sello y espera a que se pidan las piezas y a que conteste la lectura. */
async function conLaPaginaQuieta(f: Awaited<ReturnType<typeof flujo>>): Promise<void> {
  f.adelantarLoDelSello();
  await vi.waitFor(() => expect(h.estado).toHaveBeenCalledTimes(1));
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect([...new Set(h.pedidas)].sort()).toEqual([...PIEZAS].sort()));
  // La lectura ya contestó: lo que hace con la respuesta corre en las vueltas que siguen.
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** La lista del cuadro, con `n` renglones (como `#names` en la página). */
function conLista(n: number): void {
  const viejo = document.getElementById("names");
  viejo?.remove();
  const ul = document.createElement("ul");
  ul.id = "names";
  for (let i = 0; i < n; i++) ul.appendChild(document.createElement("li"));
  document.body.appendChild(ul);
}

/** Lo que se pidió después de `desde` y no se había pedido antes: lo que el navegador bajaría en ese tramo. */
const nuevasDesde = (desde: number): string[] => {
  const antes = new Set(h.pedidas.slice(0, desde));
  return h.pedidas.slice(desde).filter((p) => !antes.has(p));
};

/** Lo que cada prueba dejó escuchando en la página: el flujo se importa de nuevo en cada una, y el de una no contesta en la siguiente. */
let soltarEscuchas: Array<() => void> = [];
function anotarEscuchas(donde: EventTarget): void {
  const poner = donde.addEventListener.bind(donde);
  vi.spyOn(donde, "addEventListener").mockImplementation((tipo, fn, o) => {
    soltarEscuchas.push(() => donde.removeEventListener(tipo, fn, o));
    poner(tipo, fn, o);
  });
}

beforeEach(() => {
  anotarEscuchas(document);
  anotarEscuchas(window);
  vi.resetModules();
  vi.useRealTimers();
  // El reloj que renueva lo leído (`mantenerAlDia`) es de mentira: el de una prueba no lee en medio de la siguiente.
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  vi.unstubAllEnvs();
  h.red = "mainnet";
  h.sinGrabar = false;
  h.app.frozen = null;
  h.app.drawn = null;
  h.pedidas = [];
  h.abrir.mockReset();
  h.abrir.mockResolvedValue(true);
  h.estado.mockReset();
  h.estado.mockResolvedValue({ ...TODO });
  h.billetera = pollar(CREADA);
  document.body.innerHTML = "";
  sessionStorage.clear();
  localStorage.clear();
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

afterEach(() => {
  for (const soltar of soltarEscuchas) soltar();
  soltarEscuchas = [];
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("con la página quieta se baja y se lee lo que el toque necesita", () => {
  it("con la cuenta lista según la lectura, el toque de Sellar sigue sin bajar nada, sin preguntar a la red y sin Revisando", async () => {
    const f = await flujo();
    await conLaPaginaQuieta(f);
    const antes = h.pedidas.length;
    h.estado.mockClear();
    const alRevisar = vi.fn();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(nuevasDesde(antes)).toEqual([]);
    expect(alRevisar).not.toHaveBeenCalled();
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("si la lectura dice que falta algo, el toque abre el paso con eso, sin preguntar otra vez ni bajar ninguna pieza", async () => {
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    const antes = h.pedidas.length;
    h.estado.mockClear();
    h.abrir.mockResolvedValue(false);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).not.toHaveBeenCalled();
    expect(nuevasDesde(antes)).toEqual([]);
    expect(h.abrir).toHaveBeenCalledTimes(1);
    const op = h.abrir.mock.calls[0]?.[2] as { para: string; inicial: { proteccion: string } };
    expect(op.para).toBe("sello");
    expect(op.inicial.proteccion).toBe("falta");
  });

  it("con el paso antes del primer sello oficial, el toque tampoco espera: con la cuenta lista sigue enseguida", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    const f = await flujo();
    await conLaPaginaQuieta(f);
    const antes = h.pedidas.length;
    h.estado.mockClear();
    const alRevisar = vi.fn();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(nuevasDesde(antes)).toEqual([]);
    expect(alRevisar).not.toHaveBeenCalled();
  });

  it("con el paso antes del primer sello oficial y algo que falta, abre el paso con lo leído, sin preguntar otra vez ni bajar nada", async () => {
    vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1");
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    const antes = h.pedidas.length;
    h.estado.mockClear();
    h.abrir.mockResolvedValue(false);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).not.toHaveBeenCalled();
    expect(nuevasDesde(antes)).toEqual([]);
    const op = h.abrir.mock.calls[0]?.[2] as { inicial: { proteccion: string }; aPedido?: string };
    expect(op.inicial.proteccion).toBe("falta");
    expect(op.aPedido).toBe("sorteo");
  });

  it("la cuenta lista vale también para el toque siguiente: un toque frenado por otra cosa no deja al otro sin lectura", async () => {
    const f = await flujo();
    await conLaPaginaQuieta(f);
    h.estado.mockClear();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
  });

  it("lo que dice que falta un paso vale para un solo toque: después del paso, el siguiente revisa como siempre", async () => {
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    h.estado.mockClear();
    h.abrir.mockResolvedValue(false);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).not.toHaveBeenCalled();
    h.estado.mockResolvedValue({ ...TODO });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["la activación que se está preparando", { activacion: "preparando" }],
    ["la activación que falta", { activacion: "falta", proteccion: "falta" }],
    ["la activación que falló", { activacion: "fallo" }],
  ])("%s cambia sola del lado del proveedor: no se guarda, y el toque lee como siempre", async (_, e) => {
    h.estado.mockResolvedValue({ ...TODO, ...e });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    h.estado.mockClear();
    // Mientras tanto la cuenta quedó lista (en otra pestaña, o el proveedor terminó de crearla).
    h.estado.mockResolvedValue({ ...TODO });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("con la página quieta lo leído se renueva solo: seis minutos después el toque no pregunta a la red ni dice Revisando", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    const f = await flujo();
    await conLaPaginaQuieta(f);
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    const n = h.estado.mock.calls.length;
    expect(n).toBeGreaterThan(1);
    const alRevisar = vi.fn();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(n);
    expect(alRevisar).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("desde el toque de Sellar el reloj no lee ni pide piezas, y vuelve a leer al soltarlo", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    const f = await flujo();
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    await conLaPaginaQuieta(f);
    const pedidos = h.pedidas.length;
    marcarTocoSellar(true);
    try {
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      expect(h.estado).toHaveBeenCalledTimes(1);
      expect(h.pedidas).toHaveLength(pedidos);
      expect(h.abrir).not.toHaveBeenCalled();
    } finally {
      marcarTocoSellar(false);
    }
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(h.estado.mock.calls.length).toBeGreaterThan(1);
  });

  it("el reloj tampoco lee mientras el toque espera la llave para seguir solo", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    const f = await flujo();
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    const { marcarToqueQueEspera } = await import("./toque-que-espera");
    await conLaPaginaQuieta(f);
    await vi.advanceTimersByTimeAsync(39_000);
    const pedidos = h.pedidas.length;
    marcarTocoSellar(true);
    marcarToqueQueEspera(Date.now() + 11_000);
    marcarTocoSellar(false);
    try {
      await vi.advanceTimersByTimeAsync(1_000);
      expect(h.estado).toHaveBeenCalledTimes(1);
      expect(h.pedidas).toHaveLength(pedidos);
      expect(h.abrir).not.toHaveBeenCalled();
    } finally {
      marcarToqueQueEspera(null);
    }
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.estado).toHaveBeenCalledTimes(2);
  });

  /** Las dos señales del toque: en curso, o esperando la llave para seguir solo. Devuelve con qué soltarlo. */
  const TOQUES: ReadonlyArray<readonly [string, () => Promise<() => void>]> = [
    [
      "en curso",
      async () => {
        const { marcarTocoSellar } = await import("./logo-a-tiempo");
        marcarTocoSellar(true);
        return () => marcarTocoSellar(false);
      },
    ],
    [
      "que espera la llave",
      async () => {
        const { marcarToqueQueEspera } = await import("./toque-que-espera");
        marcarToqueQueEspera(Date.now() + 10 * 60_000);
        return () => marcarToqueQueEspera(null);
      },
    ],
  ];

  it.each(TOQUES)("con el toque %s, el aviso de otra pestaña y volver a esta borran lo leído sin leer por debajo, y al soltarlo se lee", async (_, tocar) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    let avisar: (origen: "canal" | "kit" | "vista") => void = () => undefined;
    h.billetera = { ...pollar(CREADA), alCambiarLaCuenta: (cb: typeof avisar) => ((avisar = cb), () => undefined) };
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    const soltar = await tocar();
    try {
      avisar("canal");
      window.dispatchEvent(new Event("online"));
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      expect(h.estado).toHaveBeenCalledTimes(1);
    } finally {
      soltar();
    }
    // En otra pestaña la cuenta quedó lista: el toque siguiente no abre el paso con lo de antes.
    h.estado.mockResolvedValue({ ...TODO });
    await vi.advanceTimersByTimeAsync(f.CADA_RELECTURA_MS);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("la lectura que un aviso dejó vieja con el toque puesto no lanza otra por debajo", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    let avisar: (origen: "canal" | "kit" | "vista") => void = () => undefined;
    h.billetera = { ...pollar(CREADA), alCambiarLaCuenta: (cb: typeof avisar) => ((avisar = cb), () => undefined) };
    let contestar: (v: unknown) => void = () => undefined;
    h.estado.mockImplementationOnce(() => new Promise((r) => (contestar = r)));
    const f = await flujo();
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    await conLaPaginaQuieta(f);
    marcarTocoSellar(true);
    try {
      avisar("canal");
      contestar({ ...TODO, proteccion: "falta" });
      for (let i = 0; i < 20; i++) await Promise.resolve();
      expect(h.estado).toHaveBeenCalledTimes(1);
    } finally {
      marcarTocoSellar(false);
    }
    await vi.advanceTimersByTimeAsync(f.CADA_RELECTURA_MS);
    expect(h.estado).toHaveBeenCalledTimes(2);
  });

  it("si con el toque puesto se corta la sesión y entra otra cuenta, al soltarlo se lee la nueva", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    const f = await flujo();
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    await conLaPaginaQuieta(f);
    marcarTocoSellar(true);
    try {
      h.billetera = null;
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
      await vi.advanceTimersByTimeAsync(2 * f.CADA_RELECTURA_MS);
      h.billetera = pollar(CREADA, "GBBB");
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GBBB" }));
      expect(h.estado).toHaveBeenCalledTimes(1);
    } finally {
      marcarTocoSellar(false);
    }
    // Sin que se pinte la tecla: el reloj no se apagó mientras la cuenta faltaba.
    await vi.advanceTimersByTimeAsync(f.CADA_RELECTURA_MS);
    expect(h.estado).toHaveBeenCalledTimes(2);
  });

  it("sin una lista para sellar no se vuelve a leer: lo de al abrir la herramienta es una sola lectura", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(1);
    const f = await flujo();
    await conLaPaginaQuieta(f);
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(h.estado).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("si la lista deja de alcanzar, se deja de leer, y vuelve a leerse cuando la tecla se pinta con la lista otra vez", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    const f = await flujo();
    await conLaPaginaQuieta(f);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(h.estado.mock.calls.length).toBeGreaterThan(1);
    conLista(0);
    // La vuelta que ya estaba agendada se entera de que no hay lista y se apaga.
    await vi.advanceTimersByTimeAsync(30_000);
    const n = h.estado.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(h.estado).toHaveBeenCalledTimes(n);
    conLista(3);
    f.adelantarLoDelSello();
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(h.estado.mock.calls.length).toBeGreaterThan(n);
    vi.useRealTimers();
  });

  it("el aviso de otra pestaña de que la cuenta cambió borra lo leído y se vuelve a leer: el toque no abre el paso con algo viejo", async () => {
    let avisar: (origen: "canal" | "kit" | "vista") => void = () => undefined;
    h.billetera = { ...pollar(CREADA), alCambiarLaCuenta: (cb: typeof avisar) => ((avisar = cb), () => undefined) };
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    // En otra pestaña protegió la cuenta.
    h.estado.mockResolvedValue({ ...TODO });
    avisar("canal");
    await vi.waitFor(() => expect(h.estado).toHaveBeenCalledTimes(2));
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("olvidar lo leído no avisa que la cuenta está lista: la tecla de la mesa sigue diciendo lo que falta hasta que se sepa que ya no", async () => {
    let avisar: (origen: "canal" | "kit" | "vista") => void = () => undefined;
    let local = CREADA;
    h.billetera = { ...pollar(CREADA), estadoOficialLocal: () => local, alCambiarLaCuenta: (cb: typeof avisar) => ((avisar = cb), () => undefined) };
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const avisos: boolean[] = [];
    const oir = (e: Event): void => void avisos.push((e as CustomEvent<{ falta: boolean }>).detail.falta);
    document.addEventListener("tinkazo:cuenta-leida", oir);
    try {
      const f = await flujo();
      await conLaPaginaQuieta(f);
      expect(avisos).toEqual([true]);
      // Otra pestaña cambió la cuenta y la lectura nueva no contesta: no se sabe, y no se dice nada.
      h.estado.mockRejectedValue(new Error("sin red"));
      avisar("canal");
      await vi.waitFor(() => expect(h.estado).toHaveBeenCalledTimes(2));
      for (let i = 0; i < 20; i++) await Promise.resolve();
      expect(avisos).toEqual([true]);
      // La memoria ya la da por lista (se preparó en otra pestaña): ahí sí se avisa, una sola vez y sin leer la red.
      local = LISTA;
      f.adelantarLoDelSello();
      f.adelantarLoDelSello();
      expect(avisos).toEqual([true, false]);
      expect(h.estado).toHaveBeenCalledTimes(2);
    } finally {
      document.removeEventListener("tinkazo:cuenta-leida", oir);
    }
  });

  it("si entra otra cuenta con una lectura en vuelo, la nueva se lee enseguida y la vieja no se guarda ni la frena", async () => {
    let soltarA: (v: unknown) => void = () => undefined;
    h.estado.mockImplementationOnce(() => new Promise((r) => (soltarA = r)));
    const f = await flujo();
    f.adelantarLoDelSello();
    await vi.waitFor(() => expect(h.estado).toHaveBeenCalledTimes(1));
    h.billetera = pollar(CREADA, "GBBB");
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GBBB" }));
    f.adelantarLoDelSello();
    await vi.waitFor(() => expect(h.estado).toHaveBeenCalledTimes(2));
    // La de la cuenta de antes vuelve tarde, y dice que le falta algo.
    soltarA({ ...TODO, proteccion: "falta" });
    for (let i = 0; i < 20; i++) await Promise.resolve();
    h.estado.mockClear();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("lo leído de otra cuenta no vale: si entró otra persona, el toque revisa la suya", async () => {
    const f = await flujo();
    await conLaPaginaQuieta(f);
    h.estado.mockClear();
    h.billetera = pollar(CREADA, "GBBB");
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
  });

  it("una lectura que no supo no cuenta: el toque revisa como siempre", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "no-se-sabe", proteccion: "no-se-sabe" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    h.estado.mockClear();
    h.estado.mockResolvedValue({ ...TODO });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
  });

  it("con la página quieta, una sola lectura aunque la tecla se pinte varias veces", async () => {
    const f = await flujo();
    f.adelantarLoDelSello();
    f.adelantarLoDelSello();
    await conLaPaginaQuieta(f);
    f.adelantarLoDelSello();
    await vi.dynamicImportSettled();
    expect(h.estado).toHaveBeenCalledTimes(1);
  });
});

describe("donde no hace falta, no se baja ni se lee nada", () => {
  it.each([
    ["en Prueba", () => (h.red = "testnet")],
    ["en la demo o el ensayo", () => (h.sinGrabar = true)],
    ["con Freighter", () => (h.billetera = { submitsItself: false, address: "GAAA" })],
    ["sin sesión", () => (h.billetera = null)],
    ["con la cuenta lista en la memoria", () => (h.billetera = pollar(LISTA))],
    ["con un sorteo sellado sin sortear", () => (h.app.frozen = { round: 1 })],
  ])("%s", async (_, armar) => {
    armar();
    const f = await flujo();
    f.adelantarLoDelSello();
    await vi.dynamicImportSettled();
    expect(h.estado).not.toHaveBeenCalled();
    expect(h.pedidas).toEqual([]);
  });
});

/**
 * Lo leído no queda viejo ni se lee por debajo del toque (#576): volver a la pestaña borra lo que decía que faltaba un paso aunque
 * no haya lista armada, la lectura que el toque dejó vieja no lanza otra mientras el paso está abierto, y una cuenta que tarda en
 * prepararse no se lee cada 20 segundos sin fin.
 */
describe("lo leído no queda viejo ni se lee por debajo del toque", () => {
  it.each(["protección", "fallo del sello"])("tras %s no usa lo leído hace un instante ni la memoria local lista", async (caso) => {
    const f = await flujo();
    let local = CREADA;
    const olvidar = vi.fn(() => { local = CREADA; });
    h.billetera = { ...pollar(CREADA), estadoOficialLocal: () => local, olvidarQueEstaLista: olvidar };
    await conLaPaginaQuieta(f);
    local = LISTA;
    h.abrir.mockResolvedValue(false);
    const { protegerLaCuenta } = await import("./proteger-flujo");
    if (caso === "protección") {
      await protegerLaCuenta(null, "draw-status");
      expect(olvidar).not.toHaveBeenCalled();
      h.abrir.mock.calls[0]![2].alProteger();
    } else {
      await protegerLaCuenta(null, "seal-status");
    }
    expect(olvidar).toHaveBeenCalledOnce();
    expect(h.estado).toHaveBeenCalledTimes(1); // La lectura del paso no se duplica por debajo.
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(h.estado).toHaveBeenLastCalledWith(true);
  });

  /** Lo que hace la página con las respuestas corre en las vueltas que siguen. */
  const vueltas = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  it("si el sello falló por la cuenta, la lectura anterior en vuelo no se guarda ni lanza otra debajo del paso", async () => {
    const f = await flujo();
    let resolver!: (estado: typeof TODO) => void;
    h.estado.mockReturnValueOnce(new Promise<typeof TODO>((r) => { resolver = r; }));
    await conLaPaginaQuieta(f);
    const { protegerLaCuenta } = await import("./proteger-flujo");
    h.abrir.mockResolvedValue(false);
    await protegerLaCuenta(null, "seal-status");
    resolver(TODO);
    await vueltas();
    expect(h.estado).toHaveBeenCalledTimes(1);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).toHaveBeenCalledTimes(2);
  });

  it("si el reintento volvió a fallar por la cuenta, se olvida lo leído de esa cuenta sin abrir nada ni leer, y el toque siguiente lee (#663)", async () => {
    const f = await flujo();
    await conLaPaginaQuieta(f);
    expect(h.estado).toHaveBeenCalledTimes(1);
    const { olvidarLoLeidoDeLaCuenta } = await import("./proteger-flujo");
    // De otra cuenta no toca nada.
    await olvidarLoLeidoDeLaCuenta("GOTRA");
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
    await olvidarLoLeidoDeLaCuenta("GAAA");
    await vueltas();
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.estado).toHaveBeenCalledTimes(1);
    h.abrir.mockResolvedValue(false);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(h.abrir).toHaveBeenCalledTimes(1);
  });

  it("la protección de una sesión anterior no descarta lo adelantado para la siguiente", async () => {
    const f = await flujo();
    await f.abrirParaElError("sorteo", null);
    const olvidar = vi.fn();
    h.billetera = { ...pollar(CREADA, "GBBB"), olvidarQueEstaLista: olvidar };
    await conLaPaginaQuieta(f);
    h.abrir.mock.calls[0]![2].alProteger();
    expect(olvidar).not.toHaveBeenCalled();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
  });

  it("sin lista para sellar, volver a la pestaña borra lo que decía que faltaba un paso: el toque no abre el paso con algo viejo", async () => {
    conLista(1);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    // En otro aparato protegió la cuenta, y vuelve a esta pestaña.
    h.estado.mockResolvedValue({ ...TODO });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vueltas();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("la lectura en vuelo que el toque dejó vieja no lanza otra por debajo del paso", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(1);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    // Pasó la mitad de la vida de lo leído: la pintada siguiente lo vuelve a leer, y esa lectura tarda.
    await vi.advanceTimersByTimeAsync(f.VIDA_DE_LO_LEIDO_MS / 2 + 1_000);
    let soltar: (v: unknown) => void = () => undefined;
    h.estado.mockImplementationOnce(() => new Promise((r) => (soltar = r)));
    f.adelantarLoDelSello();
    expect(h.estado).toHaveBeenCalledTimes(2);
    // El toque abre el paso con lo leído, que todavía vale.
    h.abrir.mockImplementation(() => new Promise(() => undefined));
    void f.cuentaListaParaGrabar("sello");
    await vi.waitFor(() => expect(h.abrir).toHaveBeenCalledTimes(1));
    // La lectura de antes vuelve con el paso abierto: no se guarda ni lanza otra.
    soltar({ ...TODO, proteccion: "falta" });
    await vueltas();
    await vi.dynamicImportSettled();
    expect(h.estado).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("una cuenta que tarda en prepararse se vuelve a leer cada vez más espaciado, no cada 20 segundos", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    conLista(2);
    h.estado.mockResolvedValue({ ...TODO, activacion: "preparando" });
    const f = await flujo();
    await conLaPaginaQuieta(f);
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    // Cada 40 segundos serían treinta lecturas en veinte minutos. Espaciadas hasta cinco minutos, menos de diez.
    expect(h.estado.mock.calls.length).toBeLessThanOrEqual(10);
    expect(h.estado.mock.calls.length).toBeGreaterThan(2);
    vi.useRealTimers();
  });
});
