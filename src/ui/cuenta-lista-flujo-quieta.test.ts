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

/** Lo que se pidió después de `desde` y no se había pedido antes: lo que el navegador bajaría en ese tramo. */
const nuevasDesde = (desde: number): string[] => {
  const antes = new Set(h.pedidas.slice(0, desde));
  return h.pedidas.slice(desde).filter((p) => !antes.has(p));
};

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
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

  it("lo leído vale para un solo toque: el siguiente, si no se volvió a leer, revisa como siempre", async () => {
    const f = await flujo();
    await conLaPaginaQuieta(f);
    h.estado.mockClear();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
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
