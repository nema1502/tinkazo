// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_INVITADA } from "../campana/invitada";
import { guardarCupon } from "../stellar/cupon-guardado";
import { CLAVE_PASO_CUPON } from "../stellar/cupon-paso-guardado";

/**
 * Cuándo se abre «Dejá tu cuenta lista» con `VITE_CUENTA_AL_SORTEO` (`cuenta-lista-flujo.ts`). Prendida: al entrar y al
 * retomar no se abre nada ni se baja la pantalla del paso, salvo el pedido de cupón hecho con un toque y el cupón guardado
 * al entrar. Al sellar, el paso se baja mientras se lee la cuenta, el botón dice «Revisando tu cuenta…» hasta que se abre, y
 * no se abre dos veces para la cuenta que ya lo terminó. Apagada (sin definir o con otro valor): las mismas escenas dan
 * las llamadas y las opciones de siempre, sin la clave `aPedido`.
 */

type Local = { activacion: "lista" | "falta" | "no-se-sabe"; proteccion: "lista" | "no-se-sabe" };

const h = vi.hoisted(() => ({
  red: "mainnet" as "mainnet" | "testnet",
  app: { frozen: null as unknown, drawn: null as unknown },
  nombres: [] as string[],
  cargoPaso: false,
  pasoRoto: false,
  abrir: vi.fn(),
  billetera: null as unknown,
  estado: vi.fn(),
  contar: vi.fn(),
  eventos: [] as string[],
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
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enPractica: () => false }));
vi.mock("../state", () => ({ app: h.app }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
/** El paso, como en `cuenta-lista-flujo.test.ts`: cada importación que termina anota que se bajó, y rota se rechaza. */
vi.mock("./cuenta-lista", () => ({
  get then() {
    h.cargoPaso = true;
    if (h.pasoRoto) throw new TypeError("Failed to fetch dynamically imported module");
    return undefined;
  },
  abrirCuentaLista: (...a: unknown[]) => h.abrir(...a),
}));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { label: "Google" }, puedeUsarDesbloqueo: async () => false }));
vi.mock("./wallet-ui", () => ({
  currentSession: () => ({ address: "GAAA", mail: "ana@mail.com" }),
  cerrarSesion: async () => undefined,
  entrar: async () => undefined,
  openPicker: async () => undefined,
}));
vi.mock("./modo-ui", () => ({ pasarAModo: () => true, puedeCambiarDeModo: () => true, haceFaltaConfirmar: () => false, yaConfirmoPrimerOficial: () => true, marcarPrimerOficial: () => undefined }));
vi.mock("./participants", () => ({ parseNames: () => h.nombres }));
vi.mock("./freeze", () => ({ freeze: async () => undefined }));
vi.mock("./contadores", () => ({ contarPasoOficial: (...a: unknown[]) => h.contar(...a) }));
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
const NUEVA: Local = { activacion: "falta", proteccion: "no-se-sabe" };
const CREADA: Local = { activacion: "lista", proteccion: "no-se-sabe" };
const LISTA: Local = { activacion: "lista", proteccion: "lista" };
const SIN_SABER: Local = { activacion: "no-se-sabe", proteccion: "no-se-sabe" };

/** Las opciones que recibió el paso en la llamada `n`. */
const opciones = (n = 0): Record<string, unknown> => h.abrir.mock.calls[n]?.[2] as Record<string, unknown>;
const flujo = () => import("./cuenta-lista-flujo");
/** Deja correr lo que está en vuelo (las importaciones del flujo y sus lecturas). */
const asentar = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  h.red = "mainnet";
  h.app.frozen = null;
  h.app.drawn = null;
  h.nombres = [];
  h.cargoPaso = false;
  h.pasoRoto = false;
  h.abrir.mockReset();
  h.abrir.mockImplementation(async () => {
    h.eventos.push("abrir");
    return true;
  });
  h.estado.mockReset();
  h.estado.mockResolvedValue({ ...TODO });
  h.contar.mockReset();
  h.eventos = [];
  h.billetera = pollar(NUEVA);
  document.body.innerHTML = "";
  sessionStorage.clear();
  localStorage.clear();
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const alRevisar = (revisando: boolean): void => void h.eventos.push(revisando ? "revisando" : "listo");

describe("prendida, al entrar y al retomar no se abre nada", () => {
  beforeEach(() => vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1"));

  it.each([
    ["nueva", NUEVA],
    ["sin saber cómo está", SIN_SABER],
  ])("una cuenta %s: ni el paso, ni su descarga, ni una lectura", async (_, local) => {
    for (const origen of ["entrada", "retomar"] as const) {
      h.billetera = pollar(local);
      const f = await flujo();
      expect(await f.revisarCuentaOficial(origen), origen).toBe(false);
      await asentar();
      expect(f.vaAAbrirseAlEntrar(), origen).toBe(false);
    }
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.cargoPaso).toBe(false);
    expect(h.estado).not.toHaveBeenCalled();
  });

  it("con lista para sellar, tampoco: el paso espera a que toque Sellar la lista", async () => {
    h.nombres = ["Ana", "Beto"];
    const f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("con la cuenta creada y sin saber si está protegida, la lectura de fondo, que no abre nada aunque diga que falta", async () => {
    h.billetera = pollar(CREADA);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(false);
    await asentar();
    expect(h.estado).toHaveBeenCalledTimes(1);
    expect(h.estado).toHaveBeenCalledWith(true);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.cargoPaso).toBe(false);
  });

  it("la lectura de fondo que falla no abre nada ni lanza", async () => {
    h.billetera = pollar(CREADA);
    h.estado.mockRejectedValue(new Error("sin red"));
    const f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    await asentar();
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("con la cuenta lista en la memoria, nada: ni lectura ni paso", async () => {
    h.billetera = pollar(LISTA);
    const f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    await asentar();
    expect(h.estado).not.toHaveBeenCalled();
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("el pedido de cupón hecho con un toque abre como siempre, en el campo, con Volver", async () => {
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    const f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(true);
    expect(opciones()).toMatchObject({ para: "entrada", cupon: "escribir", aPedido: "sorteo" });
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBeNull();
  });

  it("el cupón guardado en la pestaña abre el paso al entrar, con Volver, y al retomar no", async () => {
    expect(guardarCupon("K7M29QXA4HTR")).toBe(true);
    let f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
    vi.resetModules();
    f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(true);
    expect(opciones()).toMatchObject({ para: "entrada", aPedido: "sorteo", inicial: { activacion: "falta" } });
  });

  it("la entrada del premio, la marca de quien participó y la sala a la vista mandan como siempre", async () => {
    guardarCupon("K7M29QXA4HTR");
    // La sala a la vista.
    document.body.innerHTML = `<div class="espera"></div>`;
    let f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    document.body.innerHTML = "";
    // Quien participó en una campaña.
    vi.stubEnv("VITE_CAMPANAS", "1");
    localStorage.setItem(CLAVE_INVITADA, String(Date.now() + 60_000));
    vi.resetModules();
    f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    localStorage.clear();
    // La pestaña espera a quien ganó.
    vi.resetModules();
    f = await flujo();
    f.esperarAQuienGano();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.cargoPaso).toBe(false);
  });
});

describe("prendida, al sellar", () => {
  beforeEach(() => vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1"));

  it("lee con tope, baja el paso mientras lee y el botón dice Revisando hasta que el paso se abre", async () => {
    let contestar: (e: unknown) => void = () => undefined;
    h.estado.mockReturnValue(new Promise((r) => (contestar = r)));
    const f = await flujo();
    const alAbrir = vi.fn();
    const alSeguir = vi.fn();
    const p = f.cuentaListaParaGrabar("sello", { alRevisar, alAbrir, alSeguir });
    await asentar();
    // Todavía leyendo: el paso ya se está bajando.
    expect(h.cargoPaso).toBe(true);
    expect(h.eventos).toEqual(["revisando"]);
    contestar({ ...TODO, activacion: "falta", proteccion: "falta" });
    expect(await p).toBe(true);
    expect(h.eventos).toEqual(["revisando", "abrir", "listo"]);
    expect(h.estado).toHaveBeenCalledWith(true);
    expect(opciones()).toMatchObject({ para: "sello", aPedido: "sorteo", inicial: { activacion: "falta", proteccion: "falta" } });
    expect(opciones().alAbrir).toBe(alAbrir);
    expect(opciones().alSeguir).toBe(alSeguir);
    await asentar();
    expect(h.contar).toHaveBeenCalledWith("abrio", "mainnet");
  });

  it("si no se sabe en 4 segundos, abre el paso igual, como siempre", async () => {
    vi.useFakeTimers();
    h.estado.mockReturnValue(new Promise(() => undefined));
    const f = await flujo();
    const p = f.cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(4_100);
    expect(await p).toBe(true);
    expect(opciones().inicial).toBeNull();
    expect(h.eventos).toEqual(["revisando", "abrir", "listo"]);
  });

  it("con la cuenta ya lista en la lectura, sigue sin abrir nada y el botón vuelve a su texto", async () => {
    h.billetera = pollar(CREADA);
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(h.contar).not.toHaveBeenCalled();
  });

  it("con la cuenta lista en la memoria, sigue sin leer", async () => {
    h.billetera = pollar(LISTA);
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
    expect(h.eventos).toEqual([]);
  });

  it("si el paso no se pudo bajar, no se sella y el botón vuelve a su texto", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    h.pasoRoto = true;
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(false);
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(h.contar).not.toHaveBeenCalled();
  });

  it("Volver deja la lista y el próximo Sellar vuelve a mirar la cuenta", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    h.abrir.mockResolvedValue(false);
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(h.abrir).toHaveBeenCalledTimes(2);
  });

  it("el paso no se abre dos veces: después del final, la misma cuenta sigue sin leer aunque la lectura no conteste", async () => {
    h.estado.mockResolvedValueOnce({ ...TODO, activacion: "falta" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    h.estado.mockReturnValue(new Promise(() => undefined));
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
    expect(h.abrir).toHaveBeenCalledTimes(1);
    expect(h.eventos).toEqual(["abrir"]);
    // Otra cuenta en la misma página vuelve a leer.
    h.billetera = pollar(NUEVA, "GBBB");
    h.estado.mockResolvedValue({ ...TODO });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(2);
  });

  it("cerrar la sesión olvida la cuenta que terminó el paso: al volver a entrar, Sellar vuelve a leer", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    await asentar();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(h.abrir).toHaveBeenCalledTimes(2);
  });

  it("el mismo evento con la misma cuenta no lo olvida", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    await asentar();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GAAA" }));
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(1);
    expect(h.abrir).toHaveBeenCalledTimes(1);
  });

  it("un cambio de sesión de otra cuenta lo olvida", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    await asentar();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GBBB" }));
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).toHaveBeenCalledTimes(2);
    expect(h.abrir).toHaveBeenCalledTimes(2);
  });

  it("Usar un cupón al sellar abre el paso en el campo del cupón", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello", { cupon: "escribir" })).toBe(true);
    expect(opciones()).toMatchObject({ para: "sello", cupon: "escribir", aPedido: "sorteo" });
  });

  it("sin pedir el cupón, el paso se abre sin el campo del cupón", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(opciones().cupon).toBeUndefined();
  });

  it("si la cuenta que terminó el paso falla al sellar y sale sin seguir, el siguiente toque vuelve a leer", async () => {
    const f = await flujo();
    expect(await f.abrirParaElError("sello", null)).toBe(true);
    await asentar();
    h.abrir.mockResolvedValue(false);
    expect(await f.abrirParaElError("sello", null, { falloDelSello: true })).toBe(false);
    expect(h.estado).not.toHaveBeenCalled();
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    expect(await f.cuentaListaParaGrabar("sello")).toBe(false);
    expect(h.estado).toHaveBeenCalledTimes(1);
  });

  it("también recuerda la cuenta que terminó el paso abierto por el error del sello", async () => {
    const f = await flujo();
    expect(await f.abrirParaElError("sello", null)).toBe(true);
    expect(opciones()).toMatchObject({ para: "sello", aPedido: "sorteo" });
    await asentar();
    h.estado.mockReturnValue(new Promise(() => undefined));
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.estado).not.toHaveBeenCalled();
  });
});

describe("prendida, los otros caminos", () => {
  beforeEach(() => vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1"));

  it("el sorteo con la memoria diciendo que falta: el paso con Volver", async () => {
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sorteo")).toBe(true);
    expect(opciones()).toMatchObject({ para: "sorteo", aPedido: "sorteo" });
  });

  it("el error del sello con el cupón: el campo del cupón y Volver", async () => {
    const f = await flujo();
    await f.abrirParaElError("sello", null, { cupon: "escribir" });
    expect(opciones()).toMatchObject({ para: "sello", cupon: "escribir", aPedido: "sorteo" });
  });

  it("el pago del servicio de una campaña no cambia: sin aPedido", async () => {
    h.billetera = pollar(CREADA);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    await f.cuentaListaParaGrabar("pago", { alRevisar });
    expect(opciones().para).toBe("pago");
    expect("aPedido" in opciones()).toBe(false);
    expect(h.eventos).toEqual(["revisando", "listo", "abrir"]);
  });

  it("Tus dólares lleva otro, y con el permiso del premio, nada", async () => {
    let f = await flujo();
    await f.abrirDesdeTusDolares();
    expect(opciones()).toMatchObject({ para: "entrada", aPedido: "otro" });
    vi.resetModules();
    f = await flujo();
    f.permitirPasoDelPremio("GAAA");
    await f.abrirDesdeTusDolares();
    expect(opciones(1).para).toBe("premio");
    expect("aPedido" in opciones(1)).toBe(false);
  });

  it("en Prueba no vale aunque diga 1: no aplica nada, como siempre", async () => {
    h.red = "testnet";
    const f = await flujo();
    expect(await f.revisarCuentaOficial("entrada")).toBe(false);
    expect(await f.cuentaListaParaGrabar("sello")).toBe(true);
    expect(h.abrir).not.toHaveBeenCalled();
  });
});

describe.each([
  ["sin definir", undefined],
  ["con 0", "0"],
  ["con true", "true"],
])("apagada (%s), las mismas escenas de siempre", (_, valor) => {
  beforeEach(() => {
    if (valor !== undefined) vi.stubEnv("VITE_CUENTA_AL_SORTEO", valor);
  });

  it("al entrar con una cuenta nueva, el paso enseguida y sin aPedido", async () => {
    const f = await flujo();
    expect(f.vaAAbrirseAlEntrar()).toBe(true);
    expect(await f.revisarCuentaOficial("entrada")).toBe(true);
    expect(opciones().para).toBe("entrada");
    expect("aPedido" in opciones()).toBe(false);
    expect(h.estado).not.toHaveBeenCalled();
  });

  it("al retomar con el cupón guardado, el paso como siempre", async () => {
    guardarCupon("K7M29QXA4HTR");
    const f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(true);
    expect("aPedido" in opciones()).toBe(false);
  });

  it("al retomar con la cuenta creada, la lectura de 8 segundos y el paso si falta algo", async () => {
    h.billetera = pollar(CREADA);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    const f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(true);
    expect(opciones()).toMatchObject({ para: "entrada", inicial: { proteccion: "falta" } });
    expect("aPedido" in opciones()).toBe(false);
  });

  it("el pedido de cupón, sin aPedido", async () => {
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    const f = await flujo();
    expect(await f.revisarCuentaOficial("retomar")).toBe(true);
    expect(opciones()).toMatchObject({ para: "entrada", cupon: "escribir" });
    expect("aPedido" in opciones()).toBe(false);
  });

  it("al sellar, el botón vuelve a su texto antes de abrir el paso, que va sin aPedido, y no se cuenta nada", async () => {
    h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
    const f = await flujo();
    expect(await f.cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(h.eventos).toEqual(["revisando", "listo", "abrir"]);
    expect("aPedido" in opciones()).toBe(false);
    await asentar();
    expect(h.contar).not.toHaveBeenCalled();
    // Sin el recuerdo: el sello siguiente vuelve a leer.
    await f.cuentaListaParaGrabar("sello");
    expect(h.estado).toHaveBeenCalledTimes(2);
  });

  it("el sorteo, el error, el pago y Tus dólares van sin aPedido", async () => {
    const f = await flujo();
    await f.cuentaListaParaGrabar("sorteo");
    await f.abrirParaElError("sello", null);
    await f.abrirParaElError("sorteo", null, { cupon: "escribir" });
    await f.abrirDesdeTusDolares();
    h.billetera = pollar(CREADA);
    h.estado.mockResolvedValue({ ...TODO, proteccion: "falta" });
    await f.cuentaListaParaGrabar("pago");
    expect(h.abrir).toHaveBeenCalledTimes(5);
    for (let n = 0; n < 5; n++) expect("aPedido" in opciones(n), String(n)).toBe(false);
  });
});
