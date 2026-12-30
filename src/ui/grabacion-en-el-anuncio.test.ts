// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { errorDeRespuesta } from "../stellar/patrocinador";

/**
 * El momento del sorteo no se interrumpe (docs/ux.md, principio 9, issue 573). El sorteo se graba aparte mientras la sala
 * mira el show, y lo que la grabación tiene para decir no habla encima de quien ganó:
 *
 * - Un error de grabación durante el show o el anuncio en grande se dice con una línea calma, sin alerta y sin Guardar el
 *   sorteo en la pantalla grande. El motivo y el botón van a la página cuando quien organiza la cierra.
 * - Con una billetera propia, la ventana para aprobar la grabación no se abre sola al terminar el show: la abre el toque
 *   de Guardar el sorteo, en la página, después del anuncio. Y un sorteo no se graba dos veces.
 * - Los reintentos y la otra cuenta tampoco hablan en grande, el motivo espera a que la página quede quieta, y si al
 *   cerrar ya se pasó a otro sorteo, un aviso lleva a Mis sorteos. Con un lector de pantalla, nada se anuncia mientras la
 *   sala mira. Con celulares mirando, la sala marca su enlace al coronar (`corona-de-la-sala.ts`).
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};

const h = vi.hoisted(() => ({
  drawOnChain: vi.fn(),
  juego: vi.fn(),
  verError: vi.fn(),
  fin: null as null | (() => void),
  sesion: { address: "GAAA" } as { address: string; aMano?: boolean; name?: string },
  reintento: false,
  espectadores: false,
  corona: vi.fn(),
  todosMarcados: false,
  coronaListo: Promise.resolve() as Promise<void>,
  /** El resultado de la página falla una vez al mostrarse. */
  logoFalla: false,
  entradas: [] as { listHash: string; round: number; porGrabar?: boolean }[],
  /** El almacenamiento del navegador está lleno: Mis sorteos no anota nada. */
  memoriaLlena: false,
  /**
   * Cuántas veces se preguntó a Mis sorteos por un sorteo con la sala sin mirar el estadio. Los módulos de las pruebas
   * anteriores siguen escuchando a Mis sorteos y también preguntan, pero solo cuando Mis sorteos anota algo.
   */
  lecturasSinLaSala: 0,
  cambiarDeCuenta: vi.fn(),
  openPicker: vi.fn(),
  avisarError: vi.fn(),
  abrir: vi.fn(),
  /** El estado de la página de esta prueba: el `unfreeze` de mentira suelta su sello. */
  estado: null as null | { app: { frozen: unknown } },
  /** Lo que pasa justo antes de cada intento de mandar el sorteo (el paso que pide la firma). */
  antesDeIntentar: null as null | (() => void),
  pideProteger: vi.fn(),
  proteger: vi.fn(),
  /** La red de la página: sin decir nada, la de siempre. */
  red: null as null | "mainnet" | "testnet",
  /** La memoria dice que a la cuenta le falta activarse (modo Oficial). */
  falta: false,
  /** Lo que pasa cuando la grabación mira la memoria de la cuenta. */
  alMirarLaCuenta: null as null | (() => void),
  gate: vi.fn(),
  /** Lo que espera a que termine el momento de otro sorteo (`alSalirDelMomento`): se vuelve a mirar con `mirarElMomento`. */
  momentos: [] as { en: () => boolean; hacer: () => void; viva: boolean }[],
}));

// La espera del momento del sorteo, la misma de la página, pero la prueba dice cuándo se vuelve a mirar (`mirarElMomento`): sin
// los segundos de verdad entre una mirada y otra.
vi.mock("./al-salir-del-momento", async (orig) => ({
  ...(await orig<typeof import("./al-salir-del-momento")>()),
  alSalirDelMomento: (en: () => boolean, hacer: () => void) => {
    const espera = { en, hacer, viva: true };
    h.momentos.push(espera);
    return () => void (espera.viva = false);
  },
}));

/** Una mirada de cada espera del momento: lo que esperaba y ya no está en el momento, sigue. */
function mirarElMomento(): void {
  for (const m of h.momentos) {
    if (!m.viva || m.en()) continue;
    m.viva = false;
    m.hacer();
  }
}

vi.mock("./anchor", () => ({
  // El motivo que se lee: el de un error con motivo propio, y si no, la frase de siempre de que no se pudo guardar.
  anchorErrorText: async (e: unknown) => {
    const { getLang, t } = await import("../i18n");
    const m = e instanceof Error ? e.message : "";
    return m.startsWith("motivo: ") ? `${m}${getLang() === "en" ? " [en]" : ""}` : t("grabNoSePudo");
  },
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  existenciaDelSorteo: async () => "existe",
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async (o: { intentar: () => Promise<unknown>; alReintentar?: (i: number, n: number, e: unknown) => void }) => {
    // La red no contestó la primera vez: el reintento lo dice en la página.
    if (h.reintento) o.alReintentar?.(2, 12, new Error("la red no contestó"));
    try {
      h.antesDeIntentar?.();
      return { ok: true, valor: await o.intentar(), yaEstaba: false };
    } catch (error) {
      return { ok: false, error };
    }
  },
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./proteger-flujo", () => ({
  pideProtegerLaCuenta: async (...a: unknown[]) => (await h.pideProteger(...a)) === true,
  protegerLaCuenta: async (...a: unknown[]) => (await h.proteger(...a)) === true,
}));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return h.red ? { ...o.network, name: h.red } : o.network;
    },
  };
});
vi.mock("./cuenta-lista-flujo", () => ({
  faltaEnLaMemoria: () => {
    h.alMirarLaCuenta?.();
    return h.falta;
  },
  cuentaListaParaGrabar: (...a: unknown[]) => h.gate(...a),
}));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: (...a: unknown[]) => h.verError(...a) }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: async () => ({ round: V.quicknet.round, signature: V.quicknet.signature }),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("../errores/aviso", async (orig) => {
  const real = await orig<typeof import("../errores/aviso")>();
  return {
    ...real,
    avisarError: (...a: Parameters<typeof real.avisarError>) => {
      h.avisarError(...a);
      real.avisarError(...a);
    },
  };
});
// Pasar a otro sorteo abre la lista: como la de verdad, `unfreeze` suelta el sello. El módulo de mentira queda de una prueba
// a la otra, y el estado de la página no: se suelta el de la prueba que corre.
vi.mock("./freeze", () => {
  return {
    rotarJuego: () => undefined,
    secondsToRound: () => 0,
    unfreeze: () => {
      if (h.estado) h.estado.app.frozen = null;
    },
    alElegirDespuesDelResultado: () => undefined,
    irAlSelectorParaOtro: () => undefined,
    juegoParaVerDeNuevo: () => undefined,
    marcarShow: () => undefined,
    pintarNotaDelJuego: () => undefined,
  };
});
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion, openPicker: async (...a: unknown[]) => void h.openPicker(...a) }));
vi.mock("./campana-comision-real", () => ({
  cambiarDeCuentaReal: async (abrir: () => Promise<void>) => {
    h.cambiarDeCuenta();
    await abrir();
  },
}));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({
  pintarLogoEnElResultado: () => {
    if (!h.logoFalla) return;
    h.logoFalla = false;
    throw new Error("el resultado no se pudo mostrar");
  },
  quitarLogoDelResultado: () => undefined,
  piezaEnGrande: () => null,
}));
vi.mock("./history", () => ({
  // Mis sorteos de mentira: lo que se anota, y si sigue por guardar.
  remember: (e: { listHash: string; round: number; porGrabar?: boolean }) => {
    if (h.memoriaLlena) return;
    const i = h.entradas.findIndex((x) => x.listHash === e.listHash && x.round === e.round);
    if (i >= 0) h.entradas[i] = { ...h.entradas[i], ...e };
    else h.entradas.push({ ...e });
    document.dispatchEvent(new CustomEvent("tinkazo:mis-sorteos"));
  },
  renderHistory: () => undefined,
  sigueSinGuardar: (listHash: string, round: number) => h.entradas.some((x) => x.listHash === listHash && x.round === round && x.porGrabar === true),
  estadoEnMisSorteos: (listHash: string, round: number) => {
    if (document.getElementById("stadium")?.style.display !== "block") h.lecturasSinLaSala++;
    const fila = h.entradas.find((x) => x.listHash === listHash && x.round === round);
    return fila?.porGrabar === true ? "por-guardar" : fila?.porGrabar === false ? "guardado" : "sin-fila";
  },
}));
vi.mock("./espectadores-de-la-sala", async (orig) => {
  const real = await orig<typeof import("./espectadores-de-la-sala")>();
  return { ...real, hayEspectadores: (...a: Parameters<typeof real.hayEspectadores>) => h.espectadores || real.hayEspectadores(...a) };
});
vi.mock("./corona-de-la-sala", () => ({
  seguirMarcando: (...a: unknown[]) => {
    h.corona(...a);
    return { todos: () => h.todosMarcados, listo: h.coronaListo };
  },
}));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  // El show de mentira hace lo que hace el de verdad: muestra el estadio mientras juega y lo esconde antes de su final.
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void) => {
    const estadio = document.getElementById("stadium");
    if (estadio) estadio.style.display = "block";
    h.juego([...winners]);
    h.fin = () => {
      if (estadio) estadio.style.display = "none";
      fin();
    };
    return true;
  },
}));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({
  acortar: async () => null,
  alAcortar: () => undefined,
  cortoGuardado: () => null,
  enlaceParaElQr: async (l: string) => ({ ahora: l, despues: Promise.resolve(null) }),
  ponerLogoDeRuta: () => undefined,
  rutaDe: () => "",
}));

/** Deja correr lo que está pendiente (promesas y una vuelta de la cola) sin esperar un tiempo fijo. */
async function dejarCorrer(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const TX = "cd".repeat(32);
const ESPERADOS = V.cases.find((c) => c.k === 1)?.winners ?? [];
const lineaGrande = (): HTMLElement | null => document.querySelector<HTMLElement>(".pantalla .pantalla-grab");
const grab = (): HTMLElement => document.getElementById("grab-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;
const laEquis = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>(".pantalla [data-cerrar]");
/** Si todavía no salió, falla ahí mismo: cerrar lo que no está no cierra nada, y sale después encima de lo que mira la prueba. */
const cerrarLaGrande = (): void => {
  expect(laEquis(), "la pantalla grande").not.toBeNull();
  laEquis()?.click();
};
/**
 * Lo que se veía en la pantalla grande con una alarma: una alerta, un botón de volver a probar, o la línea con el estado de
 * la página tal cual (el motivo de no haberlo guardado, aprobar en la billetera, otra cuenta) en vez de la línea calma.
 */
const alarmaEnGrande = (): Element[] => [
  ...document.querySelectorAll(
    '.pantalla [role=alert], .pantalla .pantalla-grab button, .pantalla .pantalla-grab:is([data-grabacion="error"], [data-grabacion="recuperar"], [data-grabacion="aprobar"], [data-grabacion="otra-cuenta"])',
  ),
];
/** Las llamadas a `verError` que llevan la caja de la grabación (el motivo de no haber guardado, con su botón). */
const avisosDeLaGrabacion = (): unknown[] => h.verError.mock.calls.filter(([caja]) => caja === grab());

/** Un sello confirmado, con la espera en grande abierta: el resultado va a salir en grande. */
async function sellarEnGrande(): Promise<typeof import("./draw")> {
  const state = await import("../state");
  h.estado = state;
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
  const espera = document.createElement("div");
  espera.className = "espera";
  document.body.appendChild(espera);
  const d = await import("./draw");
  boton().addEventListener("click", () => void d.draw());
  return d;
}

/** Arranca el sorteo y espera a que el show esté en marcha. La espera en grande se va cuando el show la tapa (`espera.ts`). */
async function arrancarElShow(d: typeof import("./draw")): Promise<void> {
  void d.draw();
  await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
  document.querySelector(".espera")?.remove();
}

/**
 * Los relojes largos que deja andando cada prueba. El módulo de una prueba que ya terminó sigue vivo: si el archivo pasaba del
 * minuto en una máquina lenta, su reintento solo de cada minuto mandaba un sorteo en medio de otra prueba.
 */
const relojesLargos = new Set<number>();
const setTimeoutDeSiempre = globalThis.setTimeout as unknown as (fn: () => void, espera?: number, ...a: unknown[]) => number;

beforeEach(() => {
  globalThis.setTimeout = ((fn: () => void, espera?: number, ...a: unknown[]) => {
    const reloj = setTimeoutDeSiempre(fn, espera, ...a);
    if ((espera ?? 0) >= 30_000) relojesLargos.add(reloj);
    return reloj;
  }) as unknown as typeof setTimeout;
  vi.resetModules();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  h.drawOnChain.mockReset();
  h.juego.mockReset();
  h.verError.mockReset();
  h.fin = null;
  h.sesion = { address: "GAAA" };
  h.reintento = false;
  h.espectadores = false;
  h.corona.mockReset();
  h.todosMarcados = false;
  h.coronaListo = Promise.resolve();
  h.logoFalla = false;
  h.entradas = [];
  h.memoriaLlena = false;
  h.lecturasSinLaSala = 0;
  h.cambiarDeCuenta.mockReset();
  h.openPicker.mockReset();
  h.avisarError.mockReset();
  h.abrir.mockReset();
  h.estado = null;
  h.antesDeIntentar = null;
  h.pideProteger.mockReset();
  h.proteger.mockReset();
  h.red = null;
  h.falta = false;
  h.alMirarLaCuenta = null;
  h.gate.mockReset();
  h.momentos = [];
  location.hash = "";
  vi.stubGlobal("CompressionStream", undefined);
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const reloj of relojesLargos) clearTimeout(reloj);
  relojesLargos.clear();
  globalThis.setTimeout = setTimeoutDeSiempre as unknown as typeof setTimeout;
});

describe("un error de la grabación durante el show y el anuncio", () => {
  it("con el show en marcha no dice el motivo ni ofrece Guardar el sorteo: la pantalla grande lo dice con calma y, al cerrarla, la página trae el motivo y el botón", async () => {
    let fallar: (e: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j))).mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    // Falla con la sala mirando el juego.
    fallar(new Error("la red no contestó"));
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    expect(grab().textContent).not.toMatch(/la red no contestó/);
    expect(boton().textContent).not.toBe(T.es.grabReintentar);
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    // Termina el show y sale el resultado en grande: una línea calma, sin alerta y sin botón.
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(lineaGrande()?.getAttribute("role")).toBe("status");
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    // Quien organiza cierra la pantalla grande: el motivo y Guardar el sorteo, en la página.
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    expect(grab().textContent).toMatch(/la red no contestó/);
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(T.es.grabReintentar);
    // El aviso sale después de escribir el motivo y de mirar si la cuenta puede pagar: se lo espera.
    await vi.waitFor(() => expect(avisosDeLaGrabacion()).toHaveLength(1));
    // Y ese botón lo guarda, sin otro show.
    boton().click();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    expect(h.juego).toHaveBeenCalledTimes(1);
  });

  it("si falla con el resultado ya en grande, tampoco hay alerta ni botón encima de quien ganó", async () => {
    let fallar: (e: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardando/));
    fallar(new Error("la red no contestó"));
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(lineaGrande()?.getAttribute("role")).toBe("status");
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(grab().dataset.grabacion).toBe("en-la-pagina");
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    expect(grab().textContent).toMatch(/la red no contestó/);
    expect(boton().textContent).toBe(T.es.grabReintentar);
  });

  it("con el motivo ya en la página, volver a mostrarlo en grande lo dice con la misma calma", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).not.toBeNull());
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    const { mostrarResultado } = await import("./pantalla");
    void mostrarResultado("https://tinkazo.app/verificar.html");
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(alarmaEnGrande()).toHaveLength(0);
  });
});

describe("con una billetera propia", () => {
  it("la ventana para aprobar no se abre en el show ni en el anuncio: la abre Guardar el sorteo, en la página, una sola vez", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    let soltar: (v: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValue(new Promise((r) => (soltar = r)));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    // El anuncio en grande: una línea calma, y nada pide aprobar.
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(grab().dataset.grabacion).toBe("aprobar");
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // Al cerrar, la página lo pide con su botón. Cerrar no lo pide solo.
    cerrarLaGrande();
    await vi.waitFor(() => expect(boton().disabled).toBe(false));
    expect(boton().textContent).toBe(T.es.grabReintentar);
    expect(grab().textContent).toBe(T.es.grabAprobar);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // El toque abre la aprobación. Un segundo toque mientras va no manda otra.
    boton().click();
    boton().click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    soltar({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("mientras falta el toque que lo guarda, la principal es Compartir. Al quedar guardado, Otro sorteo vuelve solo a serlo", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("aprobar"));
    const clases = (): string[] => ["btn-proof", "btn-again-sin"].map((id) => document.getElementById(id)?.className ?? "");
    await vi.waitFor(() => expect(clases()).toEqual(["primary", "ghost"]));
    await vi.waitFor(() => expect(laEquis()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(boton().disabled).toBe(false));
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    boton().click();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    await vi.waitFor(() => expect(clases()).toEqual(["ghost", "primary otro-sorteo"]));
  });
});

describe("los botones de lo que sigue, mientras se guarda (#854)", () => {
  const clases = (): string[] => ["btn-proof", "btn-again-sin"].map((id) => document.getElementById(id)?.className ?? "");
  const primero = (): string => document.getElementById("again-acciones")?.firstElementChild?.id ?? "";
  const sinGuardar = (): boolean => document.getElementById("again-acciones")?.hasAttribute("data-sin-guardar") === true;

  it("si falla con quien ganó a la vista no se mueven: Compartir pasa a ser la principal al cerrar", async () => {
    let fallar: (e: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardando/));
    await vi.waitFor(() => expect(clases()).toEqual(["ghost", "primary otro-sorteo"]));
    const movidas: string[] = [], ojo = new MutationObserver(() => void movidas.push(primero()));
    ojo.observe(document.getElementById("again-acciones") as HTMLElement, { childList: true });
    fallar(new Error("la red no contestó"));
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect([movidas, clases(), primero()]).toEqual([[], ["ghost", "primary otro-sorteo"], "btn-again-sin"]);
    ojo.disconnect();
    // El color ya es de Compartir (`show/despues.css`): empezar otro sorteo no queda como lo que más se ve.
    expect(sinGuardar()).toBe(true);
    cerrarLaGrande();
    await vi.waitFor(() => expect(clases()).toEqual(["primary", "ghost"]));
    expect([primero(), sinGuardar()]).toEqual(["btn-proof", false]);
  });

  it("si se arregla solo con quien ganó a la vista, el color vuelve a Otro sorteo, y mientras se reintenta no parpadea", async () => {
    let fallar: (e: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardando/));
    await vi.waitFor(() => expect(clases()).toEqual(["ghost", "primary otro-sorteo"]));
    expect(sinGuardar()).toBe(false);
    fallar(new Error("la red no contestó"));
    await vi.waitFor(() => expect(sinGuardar()).toBe(true));
    const pasa = async (estado: string): Promise<boolean> => {
      grab().dataset.grabacion = estado;
      await new Promise((r) => setTimeout(r, 0));
      return sinGuardar();
    };
    expect([await pasa("guardando"), await pasa("pendiente"), await pasa("error"), await pasa("guardado")]).toEqual([true, true, true, false]);
    expect(clases()).toEqual(["ghost", "primary otro-sorteo"]);
  });

  it("volver a intentarlo no le devuelve el lugar a Otro sorteo hasta que queda guardado", async () => {
    let guardar: (v: unknown) => void = () => undefined;
    h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó")).mockReturnValueOnce(new Promise((r) => (guardar = r)));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    await vi.waitFor(() => expect(clases()).toEqual(["primary", "ghost"]));
    const vistas: string[] = [], ojo = new MutationObserver(() => void vistas.push(clases().join()));
    ojo.observe(document.getElementById("btn-proof") as HTMLElement, { attributes: true, attributeFilter: ["class"] });
    await vi.waitFor(() => expect(boton().disabled).toBe(false));
    boton().click();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardando"));
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
    expect([vistas, clases()]).toEqual([[], ["primary", "ghost"]]);
    ojo.disconnect();
    guardar({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    await vi.waitFor(() => expect(clases()).toEqual(["ghost", "primary otro-sorteo"]));
  });
});

describe("con un premio en dinero por pagar (#854)", () => {
  const clases = (): string[] => ["btn-proof", "btn-again-sin"].map((id) => document.getElementById(id)?.className ?? "");
  /** El panel de siempre, que lee de la red cómo va cada pago: llega después del resultado. */
  const pagos = (estado: string): void => {
    const caja = document.getElementById("pagos-box") as HTMLElement;
    caja.innerHTML = `<span class="gan-est ${estado}"></span>`;
    caja.style.display = "block";
  };

  it("la principal es Compartir hasta que se paga: Otro sorteo suelta el único lugar para pagarlo", async () => {
    // jsdom no tiene diseño: todo lo que está en la página se ve, y la pantalla grande ofrece los mismos botones.
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(() => document.body);
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    await vi.waitFor(() => expect(document.querySelector(".pantalla [data-siguiente]")).not.toBeNull());
    const enGrande = (): string[] => ["[data-compartir]", "[data-siguiente]"].map((q) => document.querySelector(`.pantalla ${q}`)?.className ?? "");
    expect(enGrande()).toEqual(["ghost", "primary pantalla-otro"]);
    // Todavía no se sabe si está pagado: el color pasa a Compartir (`ficha.css`), y ningún botón cambia de tamaño ni de lugar.
    const esCompartir = (): boolean => document.querySelector(".pantalla .sala-top")?.hasAttribute("data-sin-guardar") === true;
    expect(esCompartir()).toBe(false);
    pagos("cargando");
    await vi.waitFor(() => expect(esCompartir()).toBe(true));
    pagos("pendiente");
    await dejarCorrer();
    expect([esCompartir(), enGrande()]).toEqual([true, ["ghost", "primary pantalla-otro"]]);
    // El orden de la página cambia recién al cerrar: nadie toca lo que se movió.
    expect(clases()).toEqual(["ghost", "primary otro-sorteo"]);
    cerrarLaGrande();
    await vi.waitFor(() => expect(clases()).toEqual(["primary", "ghost"]));
    pagos("pagado");
    await vi.waitFor(() => expect(clases()).toEqual(["ghost", "primary otro-sorteo"]));
    pagos("vencido");
    await vi.waitFor(() => expect(clases()).toEqual(["primary", "ghost"]));
    pagos("pagado");
    await vi.waitFor(() => expect(clases()).toEqual(["ghost", "primary otro-sorteo"]));
    // No se pudo mirar, o salió sin confirmar: tampoco se da por hecho.
    pagos("sin-consulta");
    await vi.waitFor(() => expect(clases()).toEqual(["primary", "ghost"]));
  });
});

describe("lo que tampoco habla en grande (issue 573, vuelta 2)", () => {
  it("los reintentos: la pantalla grande dice solo que se está guardando, y el motivo de cada uno queda en la página", async () => {
    h.reintento = true;
    h.drawOnChain.mockReturnValue(new Promise(() => undefined));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    const motivo = T.es.drawTry(2, 12);
    expect(grab().textContent).toBe(motivo);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    expect(lineaGrande()?.textContent).toBe(T.es.grabGuardando);
    expect(alarmaEnGrande()).toHaveLength(0);
    // La página lo sigue diciendo con el detalle.
    expect(grab().textContent).toBe(motivo);
  });

  it("con un lector de pantalla, el motivo de un reintento y la línea calma no se anuncian mientras la sala mira, y al cerrar se vuelve a oír", async () => {
    h.reintento = true;
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    expect(grab().getAttribute("aria-live")).toBe("polite");
    await arrancarElShow(d);
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    // El motivo del reintento se escribió con la sala mirando: la región viva estaba callada.
    expect(grab().getAttribute("aria-live")).toBe("off");
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    expect(grab().getAttribute("aria-live")).toBe("off");
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().getAttribute("aria-live")).toBe("polite"));
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
  });

  it("otra cuenta con la sala mirando: una línea calma, sin alarma, sin aviso ni salto de página, y el motivo al cerrar", async () => {
    // Con celulares mirando y la sala que no va a la par, la grabación sale recién con quien ganó a la vista: ahí ya entró
    // otra cuenta.
    h.espectadores = true;
    // Los saltos de la página hacia la línea de la grabación (el resultado tiene el suyo, al aparecer).
    const saltos: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      saltos.push(this);
    };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.sesion = { address: "GBBB" };
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(grab().classList.contains("bad")).toBe(false);
    expect(lineaGrande()?.dataset.grabacion).toBe("en-la-pagina");
    // Ni el aviso que la espera muestra en grande ni el salto de página: los dos salen de `verError`.
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    expect(saltos).not.toContain(grab());
    expect(h.drawOnChain).not.toHaveBeenCalled();
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("otra-cuenta"));
    expect(grab().textContent).toBe(T.es.grabOtraCuenta);
    // El aviso sale después de escribir el motivo y de mirar si la cuenta puede pagar: se lo espera.
    await vi.waitFor(() => expect(avisosDeLaGrabacion()).toHaveLength(1));
    expect(boton().textContent).not.toBe(T.es.grabReintentar);
  });

  it("si al cerrar ya se pasó a otro sorteo, el motivo no se calla: un aviso arriba de la lista lo guarda y, si no se puede, lo dice", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    // Otro sorteo: la lista se vuelve a armar y el sorteo de antes ya no está en pantalla.
    const state = await import("../state");
    state.app.frozen = null;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect(aviso.textContent).toContain(T.es.grabAnterior);
    expect(aviso.closest("#sec-participants")).not.toBeNull();
    // El motivo no se escribió en el sorteo nuevo.
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    const ir = aviso.querySelector("button") as HTMLButtonElement;
    expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    ir.click();
    // Lo guarda ahí mismo: no se va a Mis sorteos, y el aviso se queda hasta saber cómo salió.
    expect(location.hash).not.toBe("#mis-sorteos");
    expect(document.getElementById("grab-anterior")).toBe(aviso);
    await vi.waitFor(() => expect(aviso.dataset.estado).toBe("fallo"));
    expect(aviso.textContent).toContain(T.es.grabNoSePudo);
    expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    expect(ir.getAttribute("aria-disabled")).toBeNull();
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
  });

  it("con la billetera propia, lo mismo: si al cerrar ya se pasó a otro sorteo, el aviso lleva a Mis sorteos", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    const state = await import("../state");
    state.app.frozen = null;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")?.textContent).toContain(T.es.grabAnterior));
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("con la billetera propia y un lector de pantalla: la línea de la página no cambia mientras la sala mira, y al cerrar se dice y el foco va a Guardar el sorteo", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    const dichos: string[] = [];
    const oido = new MutationObserver(() => dichos.push(grab().textContent ?? ""));
    oido.observe(grab(), { childList: true, characterData: true, subtree: true });
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    await new Promise((r) => setTimeout(r, 400));
    expect(dichos.filter((x) => x.trim() !== "")).toEqual([]);
    expect(grab().textContent).toBe("");
    // La pantalla grande nació con su línea: no cambió con la sala mirando.
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(boton().disabled).toBe(false);
    expect(document.activeElement).toBe(boton());
    oido.disconnect();
  });

  it("con la billetera propia, el foco no se mueve si la persona ya está en otra cosa", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    const otra = document.createElement("input");
    document.body.appendChild(otra);
    otra.focus();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(document.activeElement).toBe(otra);
  });

  it("con la billetera propia y celulares mirando, la sala marca su enlace al coronar, no antes", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await new Promise((r) => setTimeout(r, 50));
    expect(h.corona).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(h.corona).toHaveBeenCalledTimes(1));
    const state = await import("../state");
    expect(h.corona.mock.calls[0]?.[0]).toBe(state.app.frozen);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // Sigue probando mientras no se guarde.
    const { seguir } = h.corona.mock.calls[0]?.[1] as { seguir: () => boolean };
    expect(seguir()).toBe(true);
  });

  it("si al cerrar algún celular todavía no se enteró, la línea de la página dice que lo ven al guardarlo", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobarCelulares));
    expect(boton().disabled).toBe(false);
  });

  it("si todos los celulares ya se enteraron, la línea de siempre", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    h.todosMarcados = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
  });

  it("sin celulares mirando, no toca ningún enlace", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(h.corona).not.toHaveBeenCalled();
  });
});

describe("los huecos que quedaban (issue 573, vuelta 3)", () => {
  it("con un error al cerrar, el motivo aparece y el foco va a Guardar el sorteo", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    await vi.waitFor(() => expect(document.activeElement).toBe(boton()));
    expect(boton().textContent).toBe(T.es.grabReintentar);
  });

  it("con otra cuenta mientras la sala miraba y la que sorteó de vuelta al cerrar, el foco va a Guardar el sorteo", async () => {
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.sesion = { address: "GBBB" };
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    h.sesion = { address: "GAAA" };
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabFaltaGuardar));
    await vi.waitFor(() => expect(document.activeElement).toBe(boton()));
  });

  it("con un lector de pantalla, Guardando y Guardado no se dicen mientras la sala mira, y al cerrar se oye que quedó guardado", async () => {
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(grab().getAttribute("aria-live")).toBe("off");
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    expect(grab().getAttribute("aria-live")).toBe("off");
    const dichos: string[] = [];
    const oido = new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) dichos.push(n.textContent ?? "");
    });
    oido.observe(grab(), { childList: true, subtree: true });
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().getAttribute("aria-live")).toBe("polite"));
    await vi.waitFor(() => expect(dichos).toContain(T.es.grabGuardado));
    expect(grab().textContent).toContain(T.es.grabGuardado);
    oido.disconnect();
  });

  it("uno que se siguió y ya estaba guardado tampoco lo dice encima de quien ganó, y al cerrar se oye (#744)", async () => {
    const d = await sellarEnGrande();
    Object.assign(h.estado?.app.frozen ?? {}, { yaGuardado: { drawTx: TX } });
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(grab().getAttribute("aria-live")).toBe("off");
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().getAttribute("aria-live")).toBe("polite"));
    expect(grab().textContent).toContain(T.es.grabGuardado);
  });

  it("uno que se siguió se guarda después de mostrar quién gana: los celulares que miraban de antes no se enteran primero (#744)", async () => {
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    const d = await sellarEnGrande();
    Object.assign(h.estado?.app.frozen ?? {}, { seSigue: true });
    await arrancarElShow(d);
    await dejarCorrer();
    await dejarCorrer();
    expect(h.drawOnChain).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
  });

  it("con un lector de pantalla, que quedó por guardar tampoco se dice mientras la sala mira", async () => {
    h.drawOnChain.mockRejectedValue(new TypeError("Failed to fetch"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"));
    expect(grab().getAttribute("aria-live")).toBe("off");
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().getAttribute("aria-live")).toBe("polite"));
    expect(grab().textContent).toBe(T.es.grabPendiente);
  });

  it("con la billetera propia, si el resultado falla al mostrarse, lo que falta se dice una sola vez", async () => {
    // Un Amigo secreto sale sin show: si el resultado falla al mostrarse, el sorteo lo vuelve a mostrar y pide el toque de
    // Guardar el sorteo otra vez. No es otra espera del mismo sorteo, que lo diría dos veces.
    h.sesion = { address: "GAAA", aMano: true };
    h.logoFalla = true;
    const state = await import("../state");
    state.app.drawn = null;
    state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Amigo secreto", round: V.quicknet.round, numWinners: V.list.length, raffleId: 7n } as never;
    const d = await import("./draw");
    const dichos: string[] = [];
    const oido = new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) dichos.push(n.textContent ?? "");
    });
    oido.observe(grab(), { childList: true, subtree: true });
    await d.draw();
    await vi.waitFor(() => expect(boton().disabled).toBe(false));
    await new Promise((r) => setTimeout(r, 600));
    oido.disconnect();
    expect(h.logoFalla).toBe(false);
    expect(dichos.filter((x) => x === T.es.grabAprobar)).toHaveLength(1);
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("el aviso del sorteo de antes se va si Mis sorteos lo guarda, y cambia de idioma con la página", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    state.app.frozen = null;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    // Cambia el idioma: el aviso se repinta como el resto de la página.
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect([...aviso.querySelectorAll<HTMLElement>("[data-i]")].map((n) => n.dataset.i)).toEqual(["grabAnterior", "grabAnteriorIr"]);
    // Mis sorteos lo guarda con Guardarlo ahora, sin pasar por el aviso: el aviso se va.
    await vi.waitFor(() => expect(h.entradas.some((x) => x.listHash === antes.listHash && x.porGrabar === true)).toBe(true));
    const { remember } = await import("./history");
    const { hayAlgoPorGuardar } = await import("./grabacion-en-curso");
    expect(hayAlgoPorGuardar()).toBe(true);
    remember({ listHash: antes.listHash, round: antes.round, porGrabar: false } as never);
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).toBeNull());
    // Y ya no retiene la cuenta de quien salió en otra pestaña (#718).
    expect(hayAlgoPorGuardar()).toBe(false);
  });

  it("si Mis sorteos ya no lo tiene por guardar cuando se crea el aviso (lo guardó otra pestaña), el aviso no sale", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    await vi.waitFor(() => expect(h.entradas.some((x) => x.listHash === antes.listHash && x.porGrabar === true)).toBe(true));
    // Otra pestaña lo guarda mientras la sala mira, y esta pasa a otro premio.
    const { remember } = await import("./history");
    remember({ listHash: antes.listHash, round: antes.round, porGrabar: false } as never);
    state.app.frozen = null;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).toBeNull());
    await new Promise((r) => setTimeout(r, 700));
    expect(document.getElementById("grab-anterior")).toBeNull();
  });
});

describe("con la billetera propia, pasar a otro sorteo sin guardarlo", () => {
  /** El show, el anuncio y su cierre, con la billetera propia: la página espera el toque de Guardar el sorteo. */
  async function esperandoElToque(): Promise<typeof import("./draw")> {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(boton().textContent).toBe(T.es.grabReintentar);
    return d;
  }

  for (const [nombre, pasar] of [
    ["Siguiente premio", (d: typeof import("./draw")) => d.siguientePremio()],
    ["Otro sorteo con otra lista", (d: typeof import("./draw")) => d.newDraw("otraLista")],
  ] as const) {
    it(`${nombre} avisa que el de antes quedó sin guardar, con la acción para guardarlo`, async () => {
      const d = await esperandoElToque();
      pasar(d);
      await vi.waitFor(() => expect(document.getElementById("grab-anterior")?.textContent).toContain(T.es.grabAnterior));
      const ir = document.querySelector<HTMLButtonElement>("#grab-anterior button");
      expect(ir?.textContent).toBe(T.es.grabAnteriorIr);
      expect(h.drawOnChain).not.toHaveBeenCalled();
    });
  }

  it("si ya se guardó, pasar a otro sorteo no avisa nada", async () => {
    const d = await esperandoElToque();
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    boton().click();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    d.newDraw("otraLista");
    await new Promise((r) => setTimeout(r, 300));
    expect(document.getElementById("grab-anterior")).toBeNull();
  });
});

describe("la línea de la billetera con celulares mirando (issue 621)", () => {
  it("se repinta cuando terminan de marcarse los enlaces: deja de decir que los celulares esperan", async () => {
    let resolver: () => void = () => undefined;
    h.coronaListo = new Promise<void>((r) => (resolver = r));
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    await vi.waitFor(() => expect(h.corona).toHaveBeenCalledTimes(1));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobarCelulares));
    h.todosMarcados = true;
    resolver();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
  });

  it("con el show de Siguiente premio en marcha, la línea no cambia ni se anuncia, y al cerrar se repinta", async () => {
    let resolver: () => void = () => undefined;
    h.coronaListo = new Promise<void>((r) => (resolver = r));
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    await vi.waitFor(() => expect(h.corona).toHaveBeenCalledTimes(1));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobarCelulares));
    // La sala vuelve a mirar un show (el del premio que sigue): la línea no se repinta ni se anuncia.
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    h.todosMarcados = true;
    resolver();
    await dejarCorrer();
    expect(grab().textContent).toBe(T.es.grabAprobarCelulares);
    expect(grab().getAttribute("aria-live")).toBe("off");
    // Al cerrar el show, la línea dice lo que pasa ahora y la región vuelve a hablar.
    estadio.style.display = "none";
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(grab().getAttribute("aria-live")).toBe("polite");
  });
});

describe("textos del aviso del sorteo anterior (issue 621)", () => {
  it("el botón del aviso y el de Mis sorteos dicen lo mismo en español y en inglés", () => {
    expect(T.es.grabAnteriorIr).toBe(T.es.pendienteGrabarBtn);
    expect(T.en.grabAnteriorIr).toBe(T.en.pendienteGrabarBtn);
  });
});

describe("el aviso del sorteo de antes, de una vez (issue 690)", () => {
  const GUARDADO = { winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX };
  const aviso = (): HTMLElement | null => document.getElementById("grab-anterior");

  /** Espera a que el aviso tenga su botón con este texto, y lo devuelve. */
  async function botonDelAviso(texto: unknown): Promise<HTMLButtonElement> {
    await vi.waitFor(() => expect(document.querySelector("#grab-anterior button")?.textContent).toBe(texto));
    return document.querySelector("#grab-anterior button") as HTMLButtonElement;
  }

  /** El show y el anuncio con la grabación que falla una vez: al cerrar, el motivo y Guardar el sorteo en la página. */
  async function conErrorEnLaPagina(): Promise<typeof import("./draw")> {
    h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    return d;
  }

  it("aprobar: Siguiente premio avisa, Guardarlo ahora lo guarda ahí mismo con el foco en su botón, y Listo cierra el aviso", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    d.siguientePremio();
    const ir = await botonDelAviso(T.es.grabAnteriorIr);
    h.drawOnChain.mockResolvedValue(GUARDADO);
    // Una billetera que se abre en su ventana la aparta en este mismo toque, y al terminar no queda ninguna abierta.
    const { ponerEnElToque } = await import("../stellar/billeteras/en-el-toque"), apartar = vi.fn(() => 1), soltar = vi.fn();
    ponerEnElToque({ apartar, apartada: () => false, soltar });
    ir.focus();
    ir.click();
    expect([apartar.mock.calls.length, soltar.mock.calls.length]).toEqual([1, 0]);
    expect(ir.textContent).toBe(T.es.grabGuardando);
    expect(ir.getAttribute("aria-disabled")).toBe("true");
    expect(aviso()?.textContent).toContain(T.es.grabAnterior);
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
    expect(soltar).toHaveBeenCalledTimes(1);
    ponerEnElToque(undefined);
    expect(aviso()?.textContent).toContain(T.es.grabAnteriorGuardado);
    expect(ir.textContent).toBe(T.es.grabAnteriorListo);
    expect(document.activeElement).toBe(ir);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    ir.click();
    expect(aviso()).toBeNull();
  });

  it("error y sin fila en Mis sorteos: Otro sorteo avisa igual, y Guardarlo ahora no manda a Mis sorteos sino que lo guarda", async () => {
    h.memoriaLlena = true;
    const d = await conErrorEnLaPagina();
    d.newDraw("otraLista");
    const ir = await botonDelAviso(T.es.grabAnteriorIr);
    expect(h.entradas).toEqual([]);
    expect(aviso()?.textContent).toContain(T.es.grabAnterior);
    h.drawOnChain.mockResolvedValue(GUARDADO);
    ir.click();
    expect(location.hash).not.toBe("#mis-sorteos");
    expect(aviso()?.dataset.estado).toBe("guardando");
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
    expect(ir.textContent).toBe(T.es.grabAnteriorListo);
  });

  it("si Guardarlo ahora falla, el aviso deja de decir Guardando y dice el motivo con el botón para probar de nuevo", async () => {
    const d = await conErrorEnLaPagina();
    d.newDraw("otraLista");
    const ir = await botonDelAviso(T.es.grabAnteriorIr);
    let fallar: (e: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
    ir.click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
    // Un segundo toque mientras se guarda no manda otro.
    ir.click();
    expect(aviso()?.dataset.estado).toBe("guardando");
    fallar(new Error("la red no contestó"));
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("fallo"));
    expect(aviso()?.textContent).toContain(T.es.grabNoSePudo);
    expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    expect(ir.getAttribute("aria-disabled")).toBeNull();
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
  });

  it("otra cuenta sin fila: pide la cuenta que lo sorteó, Cambiar de cuenta abre la ventana sin borrar el aviso y con ella lo guarda", async () => {
    h.memoriaLlena = true;
    const d = await conErrorEnLaPagina();
    h.sesion = { address: "GBBB" };
    boton().click();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("otra-cuenta"));
    d.siguientePremio();
    const ir = await botonDelAviso(T.es.grabAnteriorCambiar);
    expect(aviso()?.textContent).toContain(T.es.grabAnteriorCuenta);
    ir.focus();
    ir.click();
    await vi.waitFor(() => expect(h.openPicker).toHaveBeenCalledTimes(1));
    // Sin cerrar la sesión que hay: la persona elige con qué cuenta entra.
    expect(h.cambiarDeCuenta).not.toHaveBeenCalled();
    expect((h.openPicker.mock.calls[0]?.[0] as { volverA?: unknown } | undefined)?.volverA).toBe(ir);
    expect(aviso()).not.toBeNull();
    expect(location.hash).not.toBe("#mis-sorteos");
    // Entra la cuenta que lo sorteó: el mismo botón ofrece guardarlo, sin perder el foco.
    h.sesion = { address: "GAAA" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion"));
    expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    expect(aviso()?.textContent).toContain(T.es.grabAnterior);
    expect(document.activeElement).toBe(ir);
    h.drawOnChain.mockResolvedValue(GUARDADO);
    ir.click();
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
  });

  it("recuperar: Otro sorteo avisa, y Guardarlo ahora vuelve a probar y dice que quedó guardado", async () => {
    h.drawOnChain.mockRejectedValueOnce(new Error("Error(Contract, #1)"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("recuperar"));
    d.newDraw("otraLista");
    const ir = await botonDelAviso(T.es.grabAnteriorIr);
    h.drawOnChain.mockResolvedValue(GUARDADO);
    ir.click();
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
    expect(aviso()?.textContent).toContain(T.es.grabAnteriorGuardado);
  });

  it("el Guardando del aviso cambia de idioma con la página", async () => {
    const d = await conErrorEnLaPagina();
    d.newDraw("otraLista");
    const ir = await botonDelAviso(T.es.grabAnteriorIr);
    h.drawOnChain.mockReturnValue(new Promise(() => undefined));
    ir.click();
    expect(ir.textContent).toBe(T.es.grabGuardando);
    const { setLang } = await import("../i18n");
    try {
      setLang("en");
      expect(ir.textContent).toBe(T.en.grabGuardando);
      expect(aviso()?.textContent).toContain(T.en.grabAnterior);
    } finally {
      setLang("es");
    }
  });

  it("con la sala mirando otra vez, el aviso no aparece encima: sale cuando se cierra", async () => {
    const d = await conErrorEnLaPagina();
    const estadio = document.getElementById("stadium") as HTMLElement;
    let encima = false;
    const mira = new MutationObserver(() => {
      if (aviso() && estadio.style.display === "block") encima = true;
    });
    mira.observe(document.body, { childList: true, subtree: true });
    estadio.style.display = "block";
    d.newDraw("otraLista");
    await dejarCorrer();
    expect(aviso()).toBeNull();
    estadio.style.display = "none";
    await botonDelAviso(T.es.grabAnteriorIr);
    mira.disconnect();
    expect(encima).toBe(false);
  });

  it("con el sorteo siguiente en marcha, el aviso espera a que termine", async () => {
    const d = await conErrorEnLaPagina();
    const marcha = await import("./sorteo-en-marcha");
    const siguiente = {};
    let conElSorteoEnMarcha = false;
    const mira = new MutationObserver(() => {
      if (aviso() && marcha.sorteoEnMarcha()) conElSorteoEnMarcha = true;
    });
    mira.observe(document.body, { childList: true, subtree: true });
    marcha.marcarEnMarcha(siguiente);
    try {
      d.newDraw("otraLista");
      await dejarCorrer();
      expect(aviso()).toBeNull();
    } finally {
      // Se suelta siempre: si no, la espera del aviso seguiría mirando después de la prueba.
      marcha.soltarLaMarcha(siguiente);
    }
    await botonDelAviso(T.es.grabAnteriorIr);
    mira.disconnect();
    expect(conElSorteoEnMarcha).toBe(false);
  });

  it("al salir del anuncio vuelve a mirar Mis sorteos: si mientras tanto quedó guardado, el aviso no sale", async () => {
    const d = await conErrorEnLaPagina();
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    d.newDraw("otraLista");
    // Otra pestaña lo guarda mientras la sala mira, sin que esta se entere: se sabe recién al volver a mirar Mis sorteos.
    const fila = h.entradas.find((x) => x.listHash === antes.listHash && x.round === antes.round);
    expect(fila?.porGrabar).toBe(true);
    if (fila) fila.porGrabar = false;
    await dejarCorrer();
    // Desde acá solo pregunta la espera del aviso: nadie más anota en Mis sorteos.
    h.lecturasSinLaSala = 0;
    estadio.style.display = "none";
    await vi.waitFor(() => expect(h.lecturasSinLaSala).toBeGreaterThan(0));
    await dejarCorrer();
    expect(aviso()).toBeNull();
    expect((await import("./grabacion-en-curso")).hayAlgoPorGuardar()).toBe(false);
  });

  describe("vuelta 2: fuera del momento del sorteo, de a uno y sin cerrar ninguna cuenta", () => {
    /** Un sorteo que se guarda pero con otros ganadores que los que vio la sala. */
    const OTROS = { winners: [(ESPERADOS[0] ?? 0) + 1], randomness: V.quicknet.randomness, txHash: TX };
    /** El botón del aviso está a la vista: el aviso no está escondido. */
    const aLaVista = (): boolean => aviso() !== null && aviso()?.hidden !== true;

    /** Con el aviso a la vista, otro sorteo de la misma página que también queda con su error en la página. */
    async function otroSorteoConError(raffleId: bigint): Promise<void> {
      h.juego.mockReset();
      h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó"));
      const state = await import("../state");
      state.app.drawn = null;
      const ronda = V.quicknet.round;
      const lista = [...V.list];
      state.app.frozen = { names: lista, listHash: V.list_hash, ts: 2, at: "", prize: "Una torta", round: ronda, numWinners: 1, raffleId } as never;
      const espera = document.createElement("div");
      espera.className = "espera";
      document.body.appendChild(espera);
      const d = await import("./draw");
      await arrancarElShow(d);
      h.fin?.();
      await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
      cerrarLaGrande();
      await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    }

    it("se esconde cuando arranca otro sorteo, su botón no hace nada mientras tanto y vuelve cuando termina", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const marcha = await import("./sorteo-en-marcha");
      const otro = {};
      marcha.marcarEnMarcha(otro);
      try {
        expect(aviso()?.hidden).toBe(true);
        ir.click();
        await dejarCorrer();
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
        expect(aviso()?.dataset.estado).toBe("ofrece");
      } finally {
        marcha.soltarLaMarcha(otro);
      }
      await vi.waitFor(() => expect(aLaVista()).toBe(true));
      expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    });

    it("con el sorteo siguiente sellado y sin sortear, se esconde, y vuelve cuando ese sorteo termina", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      await botonDelAviso(T.es.grabAnteriorIr);
      const state = await import("../state");
      const anterior = state.app.frozen;
      expect(anterior).toBeNull();
      // Toca Sellar: la lista queda sellada y espera su número.
      const ronda = V.quicknet.round;
      const lista = [...V.list];
      state.app.frozen = { names: lista, listHash: V.list_hash, ts: 3, at: "", prize: "Otra", round: ronda, numWinners: 1, raffleId: 11n } as never;
      document.body.click();
      expect(aviso()?.hidden).toBe(true);
      // El sorteo de ese sello sale y su resultado queda en la página.
      state.app.drawn = { beacon: { round: V.quicknet.round, signature: V.quicknet.signature }, winners: ESPERADOS } as never;
      document.body.click();
      await vi.waitFor(() => expect(aLaVista()).toBe(true));
    });

    it("lo que llega con la sala mirando espera: el fallo de Guardarlo ahora se pinta recién al terminar, y no se avisa dos veces", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      let fallar: (e: unknown) => void = () => undefined;
      h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
      ir.click();
      await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
      const avisosAntes = h.avisarError.mock.calls.length;
      const estadio = document.getElementById("stadium") as HTMLElement;
      estadio.style.display = "block";
      await vi.waitFor(() => expect(aviso()?.hidden).toBe(true));
      fallar(new Error("la red no contestó"));
      for (let i = 0; i < 5; i++) await dejarCorrer();
      // Terminó con la sala mirando: el aviso sigue igual hasta que la sala deja de mirar.
      expect(aviso()?.hidden).toBe(true);
      expect(ir.textContent).toBe(T.es.grabGuardando);
      estadio.style.display = "none";
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("fallo"));
      expect(aLaVista()).toBe(true);
      expect(aviso()?.textContent).toContain(T.es.grabNoSePudo);
      // El motivo lo dice el aviso: no sale además otro aviso aparte.
      expect(h.avisarError.mock.calls.length).toBe(avisosAntes);
    });

    it("si el toque de Sortear se cruza con Guardarlo ahora, no pide nada ni abre nada: espera a que termine y recién ahí lo guarda", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const marcha = await import("./sorteo-en-marcha");
      const otro = {};
      h.drawOnChain.mockResolvedValue(GUARDADO);
      ir.click();
      marcha.marcarEnMarcha(otro);
      try {
        for (let i = 0; i < 5; i++) await dejarCorrer();
        mirarElMomento();
        for (let i = 0; i < 5; i++) await dejarCorrer();
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
      } finally {
        marcha.soltarLaMarcha(otro);
      }
      await vi.waitFor(() => expect(aLaVista()).toBe(true));
      expect(ir.textContent).toBe(T.es.grabGuardando);
      mirarElMomento();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    });

    it("con una billetera que se abre en su ventana, no se lo pide sola cuando termina el otro: queda el aviso con su botón", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const marcha = await import("./sorteo-en-marcha"), { ponerEnElToque } = await import("../stellar/billeteras/en-el-toque");
      ponerEnElToque({ apartar: () => 1, apartada: () => false, soltar: () => undefined });
      const otro = {};
      h.drawOnChain.mockResolvedValue(GUARDADO);
      try {
        ir.click();
        marcha.marcarEnMarcha(otro);
        for (let i = 0; i < 5; i++) await dejarCorrer();
        mirarElMomento();
        marcha.soltarLaMarcha(otro);
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
        mirarElMomento();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("ofrece"));
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
        // Con el toque de la persona, sí.
        ir.click();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        expect(h.drawOnChain).toHaveBeenCalledTimes(2);
      } finally {
        marcha.soltarLaMarcha(otro);
        ponerEnElToque(undefined);
      }
    });

    it("con dos sorteos sin guardar, el aviso habla del más viejo y, cuando queda guardado, del siguiente", async () => {
      h.memoriaLlena = true;
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      await botonDelAviso(T.es.grabAnteriorIr);
      await otroSorteoConError(9n);
      d.newDraw("otraLista");
      await botonDelAviso(T.es.grabAnteriorIr);
      for (let i = 0; i < 5; i++) await dejarCorrer();
      expect(document.querySelectorAll("#grab-anterior")).toHaveLength(1);
      h.drawOnChain.mockResolvedValue(GUARDADO);
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      // El primero que quedó sin guardar es el que se guardó.
      expect(h.drawOnChain.mock.calls.at(-1)?.[0]).toBe(7n);
      ir.focus();
      ir.click();
      // Listo: ahora habla del otro, que no se perdió.
      const siguiente = await botonDelAviso(T.es.grabAnteriorIr);
      await vi.waitFor(() => expect(document.activeElement).toBe(siguiente));
      expect(aviso()?.dataset.estado).toBe("ofrece");
      siguiente.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      expect(h.drawOnChain.mock.calls.at(-1)?.[0]).toBe(9n);
    });

    it("el botón que guarda es el de un sorteo de la cuenta entrada: si el primero es de otra, el suyo pasa adelante (#718)", async () => {
      h.memoriaLlena = true;
      const g = await import("./grabacion-en-curso");
      expect(g.botonQueGuarda()).toBeNull();
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      await botonDelAviso(T.es.grabAnteriorIr);
      h.sesion = { address: "GBBB" };
      await otroSorteoConError(9n);
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorCambiar);
      await vi.waitFor(() => expect(aviso()?.querySelector(".grab-despues")).not.toBeNull());
      expect(g.botonQueGuarda()).toBe(ir);
      expect(ir.textContent).toBe(T.es.grabAnteriorIr);
      h.drawOnChain.mockResolvedValue(GUARDADO);
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      expect(h.drawOnChain.mock.calls.at(-1)?.[0]).toBe(9n);
      // Lo que queda es de otra cuenta: no hay ningún botón que lo guarde con esta.
      expect(g.botonQueGuarda()).toBeNull();
      ir.click();
      await botonDelAviso(T.es.grabAnteriorCambiar);
      expect(g.botonQueGuarda()).toBeNull();
    });

    it("con el primero ya guardado y su aviso sin cerrar, el botón que guarda es el del siguiente (#718)", async () => {
      h.memoriaLlena = true;
      const g = await import("./grabacion-en-curso");
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      await botonDelAviso(T.es.grabAnteriorIr);
      await otroSorteoConError(9n);
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      await vi.waitFor(() => expect(aviso()?.querySelector(".grab-despues")).not.toBeNull());
      h.drawOnChain.mockResolvedValue(GUARDADO);
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      expect(ir.textContent).toBe(T.es.grabAnteriorListo);
      g.botonQueGuarda()?.click();
      await vi.waitFor(() => expect(h.drawOnChain.mock.calls.at(-1)?.[0]).toBe(9n));
    });

    it("Cambiar de cuenta no cierra ninguna sesión: abre el panel de la cuenta, y el aviso dice con qué cuenta se sorteó", async () => {
      h.sesion = { address: "GAAA", name: "Ana" };
      const d = await conErrorEnLaPagina();
      h.sesion = { address: "GBBB" };
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorCambiar);
      expect(aviso()?.textContent).toContain("Ana");
      const chip = document.createElement("button");
      chip.className = "cuenta-chip";
      const panel = vi.fn();
      chip.addEventListener("click", panel);
      document.getElementById("wallet-box")?.append(chip);
      ir.click();
      expect(panel).toHaveBeenCalledTimes(1);
      expect(h.cambiarDeCuenta).not.toHaveBeenCalled();
      expect(h.openPicker).not.toHaveBeenCalled();
      expect(aviso()).not.toBeNull();
    });

    it("si quien sorteó ya había salido en otra pestaña, el aviso no dice su nombre: dice su cuenta en corto (#718)", async () => {
      const { mirarSiLaCuentaYaSalio } = await import("./cuenta-tapada");
      h.sesion = { address: "GAAA", name: "Ana" };
      mirarSiLaCuentaYaSalio(() => true);
      const d = await conErrorEnLaPagina().finally(() => mirarSiLaCuentaYaSalio(() => false));
      h.sesion = { address: "GBBB" };
      d.newDraw("otraLista");
      await botonDelAviso(T.es.grabAnteriorCambiar);
      expect(aviso()?.querySelector("strong")?.textContent?.trim()).toBe("GAAA");
      expect(aviso()?.textContent).not.toContain("Ana");
    });

    it("si Guardarlo ahora falla y ahora hay otra cuenta, el aviso pide la que lo sorteó, también en inglés", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó"));
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("fallo"));
      h.sesion = { address: "GBBB" };
      document.dispatchEvent(new CustomEvent("tinkazo:sesion"));
      await vi.waitFor(() => expect(ir.textContent).toBe(T.es.grabAnteriorCambiar));
      expect(aviso()?.textContent).toContain(T.es.grabAnteriorCuenta);
      expect(aviso()?.textContent).toContain("GAAA");
      const { setLang } = await import("../i18n");
      try {
        setLang("en");
        expect(ir.textContent).toBe(T.en.grabAnteriorCambiar);
        expect(aviso()?.textContent).toContain(T.en.grabAnteriorCuenta);
      } finally {
        setLang("es");
      }
    });

    it("el aviso que dice que quedó guardado cambia de idioma, y se cierra solo cuando arranca el sorteo siguiente", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      h.drawOnChain.mockResolvedValue(GUARDADO);
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      const { setLang } = await import("../i18n");
      try {
        setLang("en");
        expect(ir.textContent).toBe(T.en.grabAnteriorListo);
        expect(aviso()?.textContent).toContain(T.en.grabAnteriorGuardado);
      } finally {
        setLang("es");
      }
      const marcha = await import("./sorteo-en-marcha");
      const otro = {};
      marcha.marcarEnMarcha(otro);
      marcha.soltarLaMarcha(otro);
      expect(aviso()).toBeNull();
    });

    it("si lo grabado no coincide, el aviso se va y lo dice el aviso grave", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      h.drawOnChain.mockResolvedValue(OTROS);
      ir.click();
      await vi.waitFor(() => expect(aviso()).toBeNull());
      expect(h.avisarError.mock.calls.some(([clave]) => clave === "grabNoCoincide")).toBe(true);
    });

    it("Listo con el botón de sortear apagado lleva el foco a la lista", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      h.drawOnChain.mockResolvedValue(GUARDADO);
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      boton().disabled = true;
      ir.focus();
      ir.click();
      expect(aviso()).toBeNull();
      expect(document.activeElement).toBe(document.getElementById("ta"));
    });

    it("recuperar: si Guardarlo ahora vuelve a dar que no lo encuentra, el aviso ofrece ver su comprobante en otra pestaña", async () => {
      const abre = vi.spyOn(window, "open").mockImplementation((...a: unknown[]) => {
        h.abrir(...a);
        return null;
      });
      h.drawOnChain.mockRejectedValueOnce(new Error("Error(Contract, #1)"));
      const d = await sellarEnGrande();
      await arrancarElShow(d);
      h.fin?.();
      await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
      cerrarLaGrande();
      await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("recuperar"));
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      h.drawOnChain.mockRejectedValueOnce(new Error("Error(Contract, #1)"));
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("ver"));
      expect(aviso()?.textContent).toContain(T.es.grabAnteriorVer);
      // Solo queda mirarlo: no hay nada que guardar acá, y no retiene la cuenta de quien salió en otra pestaña (#718).
      await vi.waitFor(async () => expect((await import("./grabacion-en-curso")).hayAlgoPorGuardar()).toBe(false));
      expect(ir.textContent).toBe(T.es.histSeeProof);
      ir.click();
      expect(h.abrir).toHaveBeenCalledTimes(1);
      abre.mockRestore();
      expect(String(h.abrir.mock.calls[0]?.[0])).toContain("verificar");
      expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    });

    it("si queda para guardarse solo, el aviso lo dice en vez de decir que no se pudo", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      h.drawOnChain.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("pendiente"));
      expect(aviso()?.textContent).toContain(T.es.grabAnteriorSolo);
      expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    });
  });

  describe("vuelta 3: lo que dice el aviso es lo que pasó, y nada se cruza con el sorteo siguiente", () => {
    /** El motivo de un error que no se arregla esperando (el simulacro de `anchorErrorText` lo dice tal cual). */
    const SIN_SALDO = "motivo: la cuenta no tiene saldo";
    /** El botón del aviso está a la vista: el aviso no está escondido. */
    const aLaVista = (): boolean => aviso() !== null && aviso()?.hidden !== true;

    /**
     * Los reintentos solos de cada minuto, a mano: el reloj de ese minuto no corre solo y `correr` lo dispara. Los demás
     * relojes siguen como siempre.
     */
    function relojDeLosReintentos(ms: number): { correr: () => void; cuantos: () => number; soltar: () => void } {
      const relojes: (() => void)[] = [];
      const real = globalThis.setTimeout;
      const espia = vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, espera?: number, ...a: unknown[]) => {
        if (espera === ms) {
          relojes.push(fn);
          return 0;
        }
        return real(fn, espera, ...a);
      }) as unknown as typeof setTimeout);
      return {
        correr: () => {
          for (const fn of relojes.splice(0)) fn();
        },
        cuantos: () => relojes.length,
        soltar: () => espia.mockRestore(),
      };
    }

    it("si prometía que se guarda solo y el reintento termina sin guardar, deja de prometerlo y dice el motivo", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const reloj = relojDeLosReintentos(d.REINTENTO_DE_LA_GRABACION_MS);
      try {
        h.drawOnChain.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        ir.click();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("pendiente"));
        expect(reloj.cuantos()).toBe(1);
        h.drawOnChain.mockRejectedValueOnce(new Error(SIN_SALDO));
        reloj.correr();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("fallo"));
      } finally {
        reloj.soltar();
      }
      expect(aviso()?.textContent).toContain(SIN_SALDO);
      expect(aviso()?.textContent).not.toContain(T.es.grabAnteriorSolo);
      expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    });

    it("si se eligió seguir sin guardarlo, no se prueba más solo y el aviso deja de prometerlo (#718)", async () => {
      const g = await import("./grabacion-en-curso");
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const reloj = relojDeLosReintentos(d.REINTENTO_DE_LA_GRABACION_MS);
      const soltados = vi.spyOn(globalThis, "clearTimeout");
      try {
        h.drawOnChain.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        ir.click();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("pendiente"));
        expect(reloj.cuantos()).toBe(1);
        await vi.waitFor(() => expect(g.sePuedeSeguirSinGuardar("GAAA")).toBe(true));
        soltados.mockClear();
        g.seguirSinGuardar("GAAA");
        // El reloj de mentira de ese minuto es el 0.
        expect(soltados).toHaveBeenCalledWith(0);
      } finally {
        reloj.soltar();
        soltados.mockRestore();
      }
      expect(aviso()?.dataset.estado).toBe("ofrece");
      expect(aviso()?.textContent).not.toContain(T.es.grabAnteriorSolo);
      expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    });

    it("si Guardarlo ahora falla por algo que no se arregla esperando, el aviso dice ese motivo, sin otro aviso aparte, y en inglés", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const avisosAntes = h.avisarError.mock.calls.length;
      h.drawOnChain.mockRejectedValueOnce(new Error(SIN_SALDO));
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("fallo"));
      expect(aviso()?.textContent).toContain(SIN_SALDO);
      expect(aviso()?.textContent).not.toContain(T.es.grabNoSePudo);
      expect(h.avisarError.mock.calls.length).toBe(avisosAntes);
      const { setLang } = await import("../i18n");
      try {
        setLang("en");
        await vi.waitFor(() => expect(aviso()?.textContent).toContain(`${SIN_SALDO} [en]`));
        expect(ir.textContent).toBe(T.en.grabAnteriorIr);
      } finally {
        setLang("es");
      }
    });

    it("si se pasa a otro sorteo mientras se guarda y después no se puede, el aviso sale igual", async () => {
      const d = await conErrorEnLaPagina();
      let fallar: (e: unknown) => void = () => undefined;
      h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
      boton().click();
      await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
      expect(grab().dataset.grabacion).toBe("guardando");
      d.newDraw("otraLista");
      await dejarCorrer();
      // Todavía se está guardando: no hay nada que avisar.
      expect(aviso()).toBeNull();
      fallar(new Error(SIN_SALDO));
      await botonDelAviso(T.es.grabAnteriorIr);
      expect(aviso()?.textContent).toContain(T.es.grabAnterior);
    });

    it("si quedaba para guardarse solo, se pasa a otro sorteo y el reintento da con otra cuenta, el aviso pide la que lo sorteó", async () => {
      const d = await conErrorEnLaPagina();
      const reloj = relojDeLosReintentos(d.REINTENTO_DE_LA_GRABACION_MS);
      try {
        h.drawOnChain.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        boton().click();
        await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"));
        d.newDraw("otraLista");
        // Dejarlo así ya no es irse callado: el aviso dice que se guarda solo (vuelta 4).
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("pendiente"));
        h.sesion = { address: "GBBB" };
        reloj.correr();
        await botonDelAviso(T.es.grabAnteriorCambiar);
      } finally {
        reloj.soltar();
      }
      expect(aviso()?.textContent).toContain(T.es.grabAnteriorCuenta);
      expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    });

    it("Proteger la cuenta desde el aviso vuelve a su botón, el segundo intento sigue siendo del aviso y su motivo es el que queda", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      h.pideProteger.mockImplementation(async (e: unknown) => e instanceof Error && e.message === "motivo: falta proteger la cuenta");
      h.proteger.mockResolvedValue(true);
      h.drawOnChain.mockRejectedValueOnce(new Error("motivo: falta proteger la cuenta")).mockRejectedValueOnce(new Error(SIN_SALDO));
      const avisosAntes = h.avisarError.mock.calls.length;
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("fallo"));
      expect(h.proteger).toHaveBeenCalledTimes(1);
      expect(h.proteger.mock.calls[0]?.[0]).toBe(ir);
      expect(h.drawOnChain).toHaveBeenCalledTimes(3);
      // Lo que quedó es cómo terminó el segundo intento, no el primero.
      expect(aviso()?.textContent).toContain(SIN_SALDO);
      expect(h.avisarError.mock.calls.length).toBe(avisosAntes);
    });

    it("si arranca otro sorteo mientras se mira si hay que proteger la cuenta, no abre nada", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      let responder: (si: boolean) => void = () => undefined;
      h.pideProteger.mockReturnValueOnce(new Promise((r) => (responder = r)));
      h.proteger.mockResolvedValue(true);
      h.drawOnChain.mockRejectedValueOnce(new Error("motivo: falta proteger la cuenta"));
      ir.click();
      await vi.waitFor(() => expect(h.pideProteger).toHaveBeenCalledTimes(1));
      const marcha = await import("./sorteo-en-marcha");
      const otro = {};
      marcha.marcarEnMarcha(otro);
      try {
        responder(true);
        for (let i = 0; i < 5; i++) await dejarCorrer();
        expect(h.proteger).not.toHaveBeenCalled();
      } finally {
        marcha.soltarLaMarcha(otro);
      }
      await vi.waitFor(() => expect(aLaVista()).toBe(true));
      expect(aviso()?.dataset.estado).toBe("guardando");
      expect(h.proteger).not.toHaveBeenCalled();
      expect(h.drawOnChain).toHaveBeenCalledTimes(2);
      // Terminó el sorteo siguiente: vuelve a probar, y esta vez queda guardado sin abrir nada más.
      h.drawOnChain.mockResolvedValue(GUARDADO);
      mirarElMomento();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      expect(h.proteger).not.toHaveBeenCalled();
      expect(h.drawOnChain).toHaveBeenCalledTimes(3);
    });

    it("si el toque de Sortear llega justo antes de pedir la firma, no la pide: espera a que termine y después la pide", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const marcha = await import("./sorteo-en-marcha");
      const otro = {};
      h.antesDeIntentar = () => marcha.marcarEnMarcha(otro);
      try {
        ir.click();
        for (let i = 0; i < 5; i++) await dejarCorrer();
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
      } finally {
        h.antesDeIntentar = null;
        marcha.soltarLaMarcha(otro);
      }
      await vi.waitFor(() => expect(aLaVista()).toBe(true));
      expect(aviso()?.dataset.estado).toBe("guardando");
      expect(h.drawOnChain).toHaveBeenCalledTimes(1);
      h.drawOnChain.mockResolvedValue(GUARDADO);
      mirarElMomento();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    });

    it("en modo Oficial, si el toque de Sortear llega mientras se mira la cuenta, no abre el paso de dejarla lista", async () => {
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const marcha = await import("./sorteo-en-marcha");
      const otro = {};
      h.red = "mainnet";
      h.falta = true;
      h.gate.mockResolvedValue(true);
      h.alMirarLaCuenta = () => marcha.marcarEnMarcha(otro);
      try {
        ir.click();
        for (let i = 0; i < 5; i++) await dejarCorrer();
        expect(h.gate).not.toHaveBeenCalled();
      } finally {
        h.alMirarLaCuenta = null;
        marcha.soltarLaMarcha(otro);
      }
      await vi.waitFor(() => expect(aLaVista()).toBe(true));
      expect(aviso()?.dataset.estado).toBe("guardando");
      expect(h.gate).not.toHaveBeenCalled();
      expect(h.drawOnChain).toHaveBeenCalledTimes(1);
      // Terminó: el paso de dejar la cuenta lista se abre recién ahora, con el sorteo siguiente ya cerrado.
      let enElMomento: boolean | null = null;
      h.gate.mockImplementation(async () => {
        enElMomento = marcha.sorteoEnMarcha();
        return false;
      });
      mirarElMomento();
      await vi.waitFor(() => expect(h.gate).toHaveBeenCalledTimes(1));
      expect(enElMomento).toBe(false);
      await vi.waitFor(() => expect(aviso()?.dataset.estado).not.toBe("guardando"));
    });

    for (const [caso, nombre, entero] of [
      ["un nombre largo", "Lucía Elena Flores Quispe", "Flores Quispe"],
      ["un correo", "ana.perez.de.la.fuente@example.org", "ana.perez.de.la.fuente"],
    ] as const) {
      it(`con ${caso}, el aviso dice la cuenta que sorteó en corto`, async () => {
        h.sesion = { address: "GAAA", name: nombre };
        const d = await conErrorEnLaPagina();
        h.sesion = { address: "GBBB" };
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorCambiar);
        const cuenta = aviso()?.querySelector("strong")?.textContent?.trim() ?? "";
        expect(cuenta).not.toBe("");
        expect(cuenta).not.toContain(entero);
        expect([...cuenta].length).toBeLessThanOrEqual(20);
      });
    }

    it("mientras el aviso tiene un sorteo sin guardar, salir de la página pregunta, y cuando quedó guardado ya no", async () => {
      // Sin su fila en Mis sorteos: el aviso es lo único que lo recuerda (con la fila, ver la vuelta 4).
      h.memoriaLlena = true;
      const d = await conErrorEnLaPagina();
      d.newDraw("otraLista");
      const ir = await botonDelAviso(T.es.grabAnteriorIr);
      const salir = (): boolean => {
        const ev = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(ev);
        return ev.defaultPrevented;
      };
      expect(salir()).toBe(true);
      h.drawOnChain.mockResolvedValue(GUARDADO);
      ir.click();
      await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
      expect(salir()).toBe(false);
      ir.click();
      expect(aviso()).toBeNull();
      expect(salir()).toBe(false);
    });

    describe("vuelta 4: nada queda sin aviso, y nada se abre encima del sorteo siguiente", () => {
      const salir = (): boolean => {
        const ev = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(ev);
        return ev.defaultPrevented;
      };

      it("con su fila en Mis sorteos, el aviso no frena la salida: ahí el sorteo ya está a salvo", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorIr);
        for (let i = 0; i < 3; i++) await dejarCorrer();
        expect(salir()).toBe(false);
      });

      it("si se pasa a otro sorteo mientras se guarda y queda para guardarse solo, el aviso lo dice enseguida", async () => {
        const d = await conErrorEnLaPagina();
        const reloj = relojDeLosReintentos(d.REINTENTO_DE_LA_GRABACION_MS);
        try {
          let fallar: (e: unknown) => void = () => undefined;
          h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
          boton().click();
          await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
          d.newDraw("otraLista");
          await dejarCorrer();
          // Todavía se está guardando: no hay nada que avisar.
          expect(aviso()).toBeNull();
          fallar(new TypeError("Failed to fetch"));
          await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("pendiente"));
          expect(reloj.cuantos()).toBe(1);
        } finally {
          reloj.soltar();
        }
        expect(aviso()?.textContent).toContain(T.es.grabAnteriorSolo);
      });

      it("si arranca otro sorteo con el intento ya en camino, se frena justo antes de la firma y sigue cuando termina", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        let firmo = false;
        // El intento ya pasó los controles de antes y está armando lo que se firma: ahí toca Sortear.
        h.drawOnChain.mockImplementationOnce(async (_id: unknown, _firma: unknown, _paso: unknown, opciones?: { antesDeFirmar?: () => void }) => {
          marcha.marcarEnMarcha(otro);
          opciones?.antesDeFirmar?.();
          firmo = true;
          return GUARDADO;
        });
        try {
          ir.click();
          await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
          for (let i = 0; i < 5; i++) await dejarCorrer();
          expect(firmo).toBe(false);
        } finally {
          marcha.soltarLaMarcha(otro);
        }
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
        expect(aviso()?.dataset.estado).toBe("guardando");
        h.drawOnChain.mockResolvedValue(GUARDADO);
        mirarElMomento();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        expect(h.drawOnChain).toHaveBeenCalledTimes(3);
      });

      it("en modo Oficial, si arranca otro sorteo mientras baja el paso de dejar la cuenta lista, no se abre: se abre cuando termina", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        h.red = "mainnet";
        h.falta = true;
        let abrioEncima = false;
        // El paso de verdad baja sus piezas antes de abrirse, y recién ahí mira `sigue`: en ese rato arranca otro sorteo.
        h.gate.mockImplementationOnce(async (_para: unknown, o?: { sigue?: () => boolean }) => {
          marcha.marcarEnMarcha(otro);
          const abre = o?.sigue ? o.sigue() : true;
          if (abre) abrioEncima = true;
          return abre;
        });
        try {
          ir.click();
          await vi.waitFor(() => expect(h.gate).toHaveBeenCalledTimes(1));
          for (let i = 0; i < 5; i++) await dejarCorrer();
          expect(abrioEncima).toBe(false);
        } finally {
          marcha.soltarLaMarcha(otro);
        }
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
        expect(aviso()?.dataset.estado).toBe("guardando");
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
        // Terminó: vuelve a mirar y el paso se abre ahora, fuera del momento.
        let abrioDespues = false;
        h.gate.mockImplementationOnce(async (_para: unknown, o?: { sigue?: () => boolean }) => {
          abrioDespues = (o?.sigue ? o.sigue() : true) && !marcha.sorteoEnMarcha();
          return false;
        });
        mirarElMomento();
        await vi.waitFor(() => expect(h.gate).toHaveBeenCalledTimes(2));
        expect(abrioDespues).toBe(true);
        await vi.waitFor(() => expect(aviso()?.dataset.estado).not.toBe("guardando"));
      });

      it("si arranca otro sorteo mientras baja el paso de proteger la cuenta, no se abre", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        let abrioEncima = false;
        h.pideProteger.mockImplementation(async (e: unknown) => e instanceof Error && e.message === "motivo: falta proteger la cuenta");
        h.proteger.mockImplementationOnce(async (_volverA: unknown, _estado: unknown, sigue?: () => boolean) => {
          marcha.marcarEnMarcha(otro);
          const abre = sigue ? sigue() : true;
          if (abre) abrioEncima = true;
          return false;
        });
        h.drawOnChain.mockRejectedValueOnce(new Error("motivo: falta proteger la cuenta"));
        try {
          ir.click();
          await vi.waitFor(() => expect(h.proteger).toHaveBeenCalledTimes(1));
          for (let i = 0; i < 5; i++) await dejarCorrer();
          expect(abrioEncima).toBe(false);
        } finally {
          marcha.soltarLaMarcha(otro);
        }
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
        expect(h.drawOnChain).toHaveBeenCalledTimes(2);
        // No dijo que no se pudo: sigue guardando, y vuelve a probar cuando termina el sorteo siguiente.
        expect(aviso()?.dataset.estado).toBe("guardando");
        h.drawOnChain.mockResolvedValue(GUARDADO);
        mirarElMomento();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        expect(h.drawOnChain).toHaveBeenCalledTimes(3);
      });

      it("el toque de Sellar lo esconde y, si el sello no sigue, el aviso vuelve sin esperar otro toque", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorIr);
        const toque = await import("./logo-a-tiempo");
        toque.marcarTocoSellar(true);
        try {
          await dejarCorrer();
          expect(aviso()?.hidden).toBe(true);
        } finally {
          toque.marcarTocoSellar(false);
        }
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
      });

      it("con el aviso escondido por otro sorteo, lo que se mueve en el show no lo hace mirar la página", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const { TAPA_LA_SALA } = await import("./tapa-la-sala");
        const otro = {};
        const pieza = document.createElement("div");
        document.getElementById("stadium")?.append(pieza);
        marcha.marcarEnMarcha(otro);
        try {
          expect(aviso()?.hidden).toBe(true);
          // Lo que quedó escuchando de las pruebas de antes se suelta con este primer cambio.
          pieza.style.left = "0px";
          await dejarCorrer();
          const mira = vi.spyOn(document, "querySelector");
          for (let i = 1; i <= 5; i++) {
            pieza.style.left = `${i}px`;
            await dejarCorrer();
          }
          const preguntas = mira.mock.calls.filter(([s]) => s === TAPA_LA_SALA).length;
          mira.mockRestore();
          expect(preguntas).toBe(0);
        } finally {
          marcha.soltarLaMarcha(otro);
        }
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
      });

      it("sin nombre, la cuenta que sorteó va en corto y con letras simples, también en inglés", async () => {
        const larga = `G${"A".repeat(51)}CDEF`;
        h.sesion = { address: larga };
        const d = await conErrorEnLaPagina();
        h.sesion = { address: "GBBB" };
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorCambiar);
        const { setLang } = await import("../i18n");
        try {
          setLang("en");
          await vi.waitFor(() => expect(aviso()?.textContent).toContain(T.en.grabAnteriorCuenta));
          expect(aviso()?.textContent).toMatch(/^[\x20-\x7E]*$/);
          const cuenta = aviso()?.querySelector("strong")?.textContent?.trim() ?? "";
          expect(cuenta.startsWith("GAAA")).toBe(true);
          expect(cuenta.endsWith("CDEF")).toBe(true);
          expect(cuenta.length).toBeLessThanOrEqual(20);
        } finally {
          setLang("es");
        }
      });
    });

    describe("vuelta 5: ninguno queda tapado y el camino siempre sigue", () => {
      /** Con el aviso a la vista, otro sorteo de la misma página que también queda con su error en la página. */
      async function otroSorteoConError(raffleId: bigint): Promise<void> {
        h.juego.mockReset();
        h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó"));
        const state = await import("../state");
        state.app.drawn = null;
        state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 2, at: "", prize: "Una torta", round: V.quicknet.round, numWinners: 1, raffleId } as never;
        const espera = document.createElement("div");
        espera.className = "espera";
        document.body.appendChild(espera);
        const d = await import("./draw");
        await arrancarElShow(d);
        h.fin?.();
        await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
        cerrarLaGrande();
        await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
      }

      it("un aviso que no se puede resolver ahora no tapa a los de atrás: Más tarde pasa al siguiente y después vuelve", async () => {
        h.memoriaLlena = true;
        h.sesion = { address: "GAAA", name: "Ana" };
        const d = await conErrorEnLaPagina();
        h.sesion = { address: "GBBB" };
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorCambiar);
        // Con uno solo no hay nada atrás: no ofrece dejarlo para después.
        expect(aviso()?.querySelector(".grab-despues")).toBeNull();
        await otroSorteoConError(9n);
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorCambiar);
        const despues = await vi.waitFor(() => {
          const b = aviso()?.querySelector<HTMLButtonElement>("button.grab-despues");
          expect(b?.textContent).toBe(T.es.grabAnteriorDespues);
          return b as HTMLButtonElement;
        });
        despues.focus();
        despues.click();
        // Ahora habla del otro, que esta cuenta sí puede guardar, con el foco en su botón.
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        await vi.waitFor(() => expect(document.activeElement).toBe(ir));
        expect(document.querySelectorAll("#grab-anterior")).toHaveLength(1);
        h.drawOnChain.mockResolvedValue(GUARDADO);
        ir.click();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        expect(h.drawOnChain.mock.calls.at(-1)?.[0]).toBe(9n);
        ir.click();
        // El que quedó para después no se perdió: vuelve, y sigue pidiendo la cuenta que lo sorteó.
        await botonDelAviso(T.es.grabAnteriorCambiar);
        expect(aviso()?.textContent).toContain("Ana");
        expect(aviso()?.querySelector(".grab-despues")).toBeNull();
      });

      it("con un correo como nombre, el aviso en inglés tapa el correo con letras simples", async () => {
        h.sesion = { address: "GAAA", name: "ana@example.org" };
        const d = await conErrorEnLaPagina();
        h.sesion = { address: "GBBB" };
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorCambiar);
        const { setLang } = await import("../i18n");
        try {
          setLang("en");
          await vi.waitFor(() => expect(aviso()?.textContent).toContain(T.en.grabAnteriorCuenta));
          const cuenta = aviso()?.querySelector("strong")?.textContent?.trim() ?? "";
          expect(cuenta).toContain("@example.org");
          expect(cuenta).not.toContain("ana@");
          expect(aviso()?.textContent).toMatch(/^[\x20-\x7E]*$/);
        } finally {
          setLang("es");
        }
      });

      it("con la cabecera diciendo Retomando, Cambiar de cuenta abre la ventana de entrar en vez de no hacer nada", async () => {
        h.sesion = { address: "GAAA" };
        const d = await conErrorEnLaPagina();
        h.sesion = { address: "GBBB" };
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorCambiar);
        // Retomando no es un botón: es un texto que dice que algo está pasando.
        const chip = document.createElement("span");
        chip.className = "cuenta-chip retomando ocupado";
        document.getElementById("wallet-box")?.append(chip);
        ir.click();
        await vi.waitFor(() => expect(h.openPicker).toHaveBeenCalledTimes(1));
        expect((h.openPicker.mock.calls[0]?.[0] as { volverA?: unknown } | undefined)?.volverA).toBe(ir);
        expect(h.cambiarDeCuenta).not.toHaveBeenCalled();
        expect(aviso()).not.toBeNull();
      });
    });

    describe("vuelta 6: lo que pidió el aviso espera a que termine el sorteo siguiente y después sigue", () => {
      it("con una billetera que tarda en su espera mientras arranca el sorteo siguiente, nada se abre encima: espera a que termine, vuelve a mirar y lo guarda", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        let soltarLaEspera: () => void = () => undefined;
        const esperaDeLaBilletera = new Promise<void>((r) => (soltarLaEspera = r));
        /** Cuántas veces se abrió la billetera, y si alguna fue con el sorteo siguiente en su momento. */
        let abrio = 0;
        let abrioEncima = false;
        // La billetera de mentira: primero su propia espera (armar lo suyo, leer la red), después mira lo que le pasó quien graba
        // justo antes de abrir, y recién ahí abre.
        h.drawOnChain.mockImplementation(async (_id: unknown, _firma: unknown, _paso: unknown, opciones?: { antesDeFirmar?: () => void }) => {
          await esperaDeLaBilletera;
          opciones?.antesDeFirmar?.();
          abrio++;
          if (marcha.sorteoEnMarcha()) abrioEncima = true;
          return GUARDADO;
        });
        ir.click();
        await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
        // Mientras la billetera espera, arranca el sorteo siguiente.
        marcha.marcarEnMarcha(otro);
        try {
          soltarLaEspera();
          for (let i = 0; i < 5; i++) await dejarCorrer();
          expect(abrio).toBe(0);
          // Mirar con el sorteo siguiente todavía en su momento no hace nada.
          mirarElMomento();
          for (let i = 0; i < 5; i++) await dejarCorrer();
          expect(h.drawOnChain).toHaveBeenCalledTimes(2);
          expect(abrio).toBe(0);
        } finally {
          marcha.soltarLaMarcha(otro);
        }
        // Terminó: el aviso vuelve diciendo que se está guardando, no lo ofrece de nuevo como si no se hubiera pedido.
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
        expect(aviso()?.dataset.estado).toBe("guardando");
        expect(ir.textContent).toBe(T.es.grabGuardando);
        mirarElMomento();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        expect(h.drawOnChain).toHaveBeenCalledTimes(3);
        expect(abrio).toBe(1);
        expect(abrioEncima).toBe(false);
      });

      it("si mientras esperaba entró otra cuenta, al terminar no pide nada con ella: el aviso pide la que lo sorteó", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        h.drawOnChain.mockImplementationOnce(async (_id: unknown, _firma: unknown, _paso: unknown, opciones?: { antesDeFirmar?: () => void }) => {
          marcha.marcarEnMarcha(otro);
          opciones?.antesDeFirmar?.();
          return GUARDADO;
        });
        try {
          ir.click();
          await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(2));
          for (let i = 0; i < 5; i++) await dejarCorrer();
          // Durante el sorteo siguiente, entra otra cuenta.
          h.sesion = { address: "GBBB" };
        } finally {
          marcha.soltarLaMarcha(otro);
        }
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
        mirarElMomento();
        await botonDelAviso(T.es.grabAnteriorCambiar);
        expect(aviso()?.dataset.estado).toBe("ofrece");
        expect(h.drawOnChain).toHaveBeenCalledTimes(2);
      });
    });

    describe("vuelta 7: nada se pide en el momento del sorteo siguiente, tampoco solo ni en el hueco entre capas", () => {
      it("el reintento solo de cada minuto no pide nada durante el sorteo siguiente, y esos minutos no se gastan", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        const reloj = relojDeLosReintentos(d.REINTENTO_DE_LA_GRABACION_MS);
        try {
          h.drawOnChain.mockRejectedValueOnce(new TypeError("Failed to fetch"));
          ir.click();
          await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("pendiente"));
          const antes = h.drawOnChain.mock.calls.length;
          marcha.marcarEnMarcha(otro);
          try {
            // Más minutos que las vueltas solas: ninguno pide nada, y cada uno deja el siguiente esperando.
            for (let i = 0; i <= d.VUELTAS_SOLAS; i++) {
              expect(reloj.cuantos()).toBe(1);
              reloj.correr();
              for (let j = 0; j < 3; j++) await dejarCorrer();
            }
            expect(h.drawOnChain).toHaveBeenCalledTimes(antes);
            expect(reloj.cuantos()).toBe(1);
          } finally {
            marcha.soltarLaMarcha(otro);
          }
          await vi.waitFor(() => expect(aLaVista()).toBe(true));
          expect(aviso()?.dataset.estado).toBe("pendiente");
          // Terminó el sorteo siguiente: el minuto que sigue vuelve a probar. La red todavía no contesta, y como esos minutos
          // no se gastaron, sigue diciendo que se guarda solo.
          h.drawOnChain.mockRejectedValueOnce(new TypeError("Failed to fetch"));
          reloj.correr();
          await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(antes + 1));
          await vi.waitFor(() => expect(reloj.cuantos()).toBe(1));
          expect(aviso()?.dataset.estado).toBe("pendiente");
          h.drawOnChain.mockResolvedValue(GUARDADO);
          reloj.correr();
          await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        } finally {
          reloj.soltar();
        }
      });

      it("si la mirada cae en el hueco entre el show y el resultado en grande, no lo pide: espera a que la página quede quieta", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        const estadio = document.getElementById("stadium") as HTMLElement;
        h.drawOnChain.mockResolvedValue(GUARDADO);
        ir.click();
        marcha.marcarEnMarcha(otro);
        for (let i = 0; i < 5; i++) await dejarCorrer();
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
        // El sorteo siguiente llega al show.
        estadio.style.display = "block";
        marcha.soltarLaMarcha(otro);
        for (let i = 0; i < 3; i++) await dejarCorrer();
        // El show se esconde y el resultado en grande todavía no abrió: justo ahí se mira.
        estadio.style.display = "none";
        await dejarCorrer();
        mirarElMomento();
        for (let i = 0; i < 5; i++) await dejarCorrer();
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
        // Se abre la capa que sigue: lo que miraba en el hueco no siguió.
        estadio.style.display = "block";
        await new Promise((r) => setTimeout(r, 700));
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
        expect(aLaVista()).toBe(false);
        // Se cierra de verdad: vuelve a probar y lo guarda.
        estadio.style.display = "none";
        await vi.waitFor(() => expect(aLaVista()).toBe(true));
        mirarElMomento();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        expect(h.drawOnChain).toHaveBeenCalledTimes(2);
      });

      it("si el sorteo siguiente terminó recién, justo antes de pedir la firma, no la pide: la pide sola con la página quieta", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorIr);
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        h.drawOnChain.mockResolvedValue(GUARDADO);
        // Un sorteo que termina justo antes del intento: queda el hueco entre una capa y la siguiente.
        h.antesDeIntentar = () => {
          h.antesDeIntentar = null;
          marcha.marcarEnMarcha(otro);
          marcha.soltarLaMarcha(otro);
        };
        ir.click();
        for (let i = 0; i < 5; i++) await dejarCorrer();
        expect(h.drawOnChain).toHaveBeenCalledTimes(1);
        // Con la página quieta lo vuelve a probar solo, sin otro toque.
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"), { timeout: 3000 });
        expect(h.drawOnChain).toHaveBeenCalledTimes(2);
      });

      /** Otra cuenta entrada: Cambiar de cuenta abre la entrada, y entra la que lo sorteó. Devuelve el botón del aviso. */
      async function entrarDesdeElAviso(): Promise<HTMLButtonElement> {
        const d = await conErrorEnLaPagina();
        h.sesion = { address: "GBBB" };
        d.newDraw("otraLista");
        const ir = await botonDelAviso(T.es.grabAnteriorCambiar);
        ir.click();
        await vi.waitFor(() => expect(h.openPicker).toHaveBeenCalledTimes(1));
        h.sesion = { address: "GAAA" };
        document.dispatchEvent(new CustomEvent("tinkazo:sesion"));
        expect(ir.textContent).toBe(T.es.grabAnteriorIr);
        return ir;
      }

      it("quien entra desde Cambiar de cuenta ve la línea de recién entrado cuando el aviso se cierra, no antes", async () => {
        const ir = await entrarDesdeElAviso();
        const vista = await import("./aviso-anterior-a-la-vista");
        const linea = vi.fn();
        expect(vista.esperarAlAviso(linea)).toBe(true);
        h.drawOnChain.mockResolvedValue(GUARDADO);
        ir.click();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        expect(linea).not.toHaveBeenCalled();
        // Listo: el aviso se va, y recién ahí sale la línea para sellar la lista nueva.
        ir.click();
        expect(aviso()).toBeNull();
        expect(linea).toHaveBeenCalledTimes(1);
      });

      it("si el aviso se cierra porque arrancó el sorteo siguiente, la línea de recién entrado ya no sale", async () => {
        const ir = await entrarDesdeElAviso();
        const vista = await import("./aviso-anterior-a-la-vista");
        const linea = vi.fn();
        expect(vista.esperarAlAviso(linea)).toBe(true);
        h.drawOnChain.mockResolvedValue(GUARDADO);
        ir.click();
        await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        marcha.marcarEnMarcha(otro);
        try {
          await vi.waitFor(() => expect(aviso()).toBeNull());
          expect(linea).not.toHaveBeenCalled();
        } finally {
          marcha.soltarLaMarcha(otro);
        }
        for (let i = 0; i < 3; i++) await dejarCorrer();
        expect(linea).not.toHaveBeenCalled();
      });

      it("quien entra por otro lado con el aviso a la vista ve la línea de recién entrado como siempre", async () => {
        const d = await conErrorEnLaPagina();
        d.newDraw("otraLista");
        await botonDelAviso(T.es.grabAnteriorIr);
        const vista = await import("./aviso-anterior-a-la-vista");
        expect(vista.esperarAlAviso(vi.fn())).toBe(false);
      });

      it("si la página se rearma con la línea de recién entrado esperando al aviso, la línea sale igual", async () => {
        await entrarDesdeElAviso();
        const vista = await import("./aviso-anterior-a-la-vista");
        const linea = vi.fn();
        expect(vista.esperarAlAviso(linea)).toBe(true);
        // La página se rearma: el aviso ya no tiene dónde estar, y la cola se olvida.
        document.getElementById("pendiente")?.remove();
        aviso()?.remove();
        document.dispatchEvent(new CustomEvent("tinkazo:sesion"));
        expect(linea).toHaveBeenCalledTimes(1);
      });
    });

    describe("vuelta 8: el primer intento tampoco pide nada encima del sorteo siguiente", () => {
      it("si el sorteo sale de pantalla con su primer intento en camino, no pide la firma durante el siguiente: queda para guardarse solo y lo guarda después", async () => {
        const marcha = await import("./sorteo-en-marcha");
        const otro = {};
        let firmo = false;
        let seguir: () => void = () => undefined;
        // El primer intento, el del show, tarda en la red antes de la firma: mientras tanto se pasa al sorteo siguiente.
        h.drawOnChain.mockImplementationOnce(async (_id: unknown, _firma: unknown, _paso: unknown, opciones?: { antesDeFirmar?: () => void }) => {
          await new Promise<void>((r) => (seguir = r));
          opciones?.antesDeFirmar?.();
          firmo = true;
          return GUARDADO;
        });
        const d = await sellarEnGrande();
        await arrancarElShow(d);
        h.fin?.();
        await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
        cerrarLaGrande();
        await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
        const reloj = relojDeLosReintentos(d.REINTENTO_DE_LA_GRABACION_MS);
        try {
          d.newDraw("otraLista");
          marcha.marcarEnMarcha(otro);
          try {
            seguir();
            for (let i = 0; i < 5; i++) await dejarCorrer();
            // Con el sorteo siguiente en marcha, la firma no se pidió.
            expect(firmo).toBe(false);
            await vi.waitFor(() => expect(reloj.cuantos()).toBe(1));
            expect(aLaVista()).toBe(false);
          } finally {
            marcha.soltarLaMarcha(otro);
          }
          // Terminó: el aviso dice que se guarda solo, y el minuto que sigue lo guarda.
          await vi.waitFor(() => expect(aLaVista()).toBe(true));
          expect(aviso()?.dataset.estado).toBe("pendiente");
          h.drawOnChain.mockResolvedValue(GUARDADO);
          reloj.correr();
          await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
          expect(h.drawOnChain).toHaveBeenCalledTimes(2);
        } finally {
          reloj.soltar();
        }
      });

      it("si el sorteo sigue en pantalla, el primer intento pide la firma como siempre", async () => {
        let firmo = false;
        h.drawOnChain.mockImplementationOnce(async (_id: unknown, _firma: unknown, _paso: unknown, opciones?: { antesDeFirmar?: () => void }) => {
          opciones?.antesDeFirmar?.();
          firmo = true;
          return GUARDADO;
        });
        const d = await sellarEnGrande();
        await arrancarElShow(d);
        await vi.waitFor(() => expect(firmo).toBe(true));
        h.fin?.();
        await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
        cerrarLaGrande();
        await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
      });
    });
  });
});

describe("el aviso del sorteo de antes cuando el servicio no cubre el costo (issue 740)", () => {
  const GUARDADO = { winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX };
  /** El no del portero de Prueba porque guardarlo cuesta más de lo que paga (la red llena). */
  const caro = () => errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "simulacion" });
  const aviso = (): HTMLElement | null => document.getElementById("grab-anterior");
  const guardarlo = (): HTMLButtonElement => aviso()?.querySelector("button:not(.grab-propio)") as HTMLButtonElement;
  const propio = (): HTMLButtonElement | null => aviso()?.querySelector<HTMLButtonElement>("button.grab-propio") ?? null;
  /** Con qué pagó cada intento de mandarlo: `true` si pagó la cuenta. */
  const pagos = (): unknown[] => h.drawOnChain.mock.calls.map((c) => (c[3] as { pagarConMiCuenta?: boolean } | undefined)?.pagarConMiCuenta);

  /** Un sorteo que quedó sin guardar, ya en el aviso, y Guardarlo ahora que vuelve a dar `error`. */
  async function conElNoEnElAviso(error: unknown): Promise<void> {
    h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    d.newDraw("otraLista");
    await vi.waitFor(() => expect(guardarlo()?.textContent).toBe(T.es.grabAnteriorIr));
    h.drawOnChain.mockRejectedValueOnce(error);
    guardarlo().click();
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("fallo"));
  }

  it("ofrece guardarlo pagando con la cuenta, destacado, y con ese toque lo guarda una sola vez", async () => {
    await conElNoEnElAviso(caro());
    expect(propio()?.textContent).toBe(T.es.grabarPropio);
    // Una sola acción destacada, y primera: la que sí lo guarda.
    expect(aviso()?.querySelector("button")).toBe(propio());
    expect(propio()?.className).not.toContain("ghost");
    expect(guardarlo().className).toContain("ghost");
    // Y se ve: la hoja de la ficha le da su borde (las dos clases se pintan igual sin esa regla).
    expect(readFileSync(join(process.cwd(), "src", "ficha.css"), "utf8")).toContain("#grab-anterior .grab-propio:not(.ghost) {");
    expect(pagos()).toEqual([false, false]);
    let terminar: (v: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((r) => (terminar = r)));
    const boton = propio();
    boton?.focus();
    boton?.click();
    expect(aviso()?.dataset.estado).toBe("guardando");
    expect(propio()).toBeNull();
    // El foco no se suelta con el botón que se fue: queda en el que dice Guardando.
    expect(document.activeElement).toBe(guardarlo());
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(3));
    // Otro toque en cualquiera de los dos mientras se guarda no manda otro.
    boton?.click();
    guardarlo().click();
    terminar(GUARDADO);
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
    expect(pagos()).toEqual([false, false, true]);
    expect(guardarlo().className).not.toContain("ghost");
    expect(guardarlo().textContent).toBe(T.es.grabAnteriorListo);
  });

  it("la elección vale para ese toque: Guardarlo ahora vuelve a pedírselo al servicio", async () => {
    await conElNoEnElAviso(caro());
    h.drawOnChain.mockRejectedValueOnce(new Error("motivo: la cuenta no tiene saldo"));
    propio()?.click();
    await vi.waitFor(() => expect(aviso()?.textContent).toContain("la cuenta no tiene saldo"));
    // Ese motivo no es del servicio: no se ofrece otra vez lo mismo.
    expect(propio()).toBeNull();
    h.drawOnChain.mockResolvedValue(GUARDADO);
    guardarlo().click();
    await vi.waitFor(() => expect(aviso()?.dataset.estado).toBe("guardado"));
    expect(pagos()).toEqual([false, false, true, false]);
  });

  it("en inglés, los dos botones y el motivo cambian de idioma", async () => {
    await conElNoEnElAviso(caro());
    const { setLang } = await import("../i18n");
    try {
      propio()?.focus();
      setLang("en");
      await vi.waitFor(() => expect(propio()?.textContent).toBe(T.en.grabarPropio));
      // El motivo se vuelve a armar aparte y el aviso se pinta otra vez: el foco sigue donde estaba.
      for (let i = 0; i < 3; i++) await dejarCorrer();
      expect(document.activeElement).toBe(propio());
      expect(guardarlo().textContent).toBe(T.en.grabAnteriorIr);
    } finally {
      setLang("es");
    }
  });

  it("si la cuenta no puede pagarlo, no lo ofrece y dice cuándo probar", async () => {
    history.replaceState(null, "", "/?grifo=0");
    // Sin el grifo se mira el saldo de la cuenta, y la red no contesta.
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    await conElNoEnElAviso(caro());
    expect(propio()).toBeNull();
    expect(aviso()?.textContent).toContain(T.es.grabCaroMasTarde);
    expect(guardarlo().className).not.toContain("ghost");
    expect(guardarlo().textContent).toBe(T.es.grabAnteriorIr);
  });

  it("con otro motivo, el aviso de siempre, sin otro botón", async () => {
    await conElNoEnElAviso(new Error("motivo: algo que no se arregla esperando"));
    expect(propio()).toBeNull();
    expect(guardarlo().className).not.toContain("ghost");
  });

  it("con otra cuenta entrada no ofrece pagar: pide la que lo sorteó", async () => {
    await conElNoEnElAviso(caro());
    h.sesion = { address: "GBBB" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion"));
    expect(propio()).toBeNull();
    expect(guardarlo().textContent).toBe(T.es.grabAnteriorCambiar);
    expect(guardarlo().className).not.toContain("ghost");
  });
});

describe("textos del aviso del sorteo de antes (issue 690)", () => {
  it("cada uno está en los dos idiomas, sin los signos que no van, en inglés con letras simples y corto", () => {
    const es = T.es as unknown as Record<string, unknown>;
    const en = T.en as unknown as Record<string, unknown>;
    const claves = Object.keys(es).filter((k) => k.startsWith("grabAnterior"));
    expect(claves.length).toBeGreaterThanOrEqual(9);
    expect(Object.keys(en).filter((k) => k.startsWith("grabAnterior")).sort()).toEqual([...claves].sort());
    // Punto y coma, comillas angulares, punto medio, rayas y flechas.
    const prohibidos = /[;\u00AB\u00BB\u00B7\u2013\u2014\u2190\u2192]/u;
    for (const k of claves) {
      for (const [lengua, dic] of [
        ["es", es],
        ["en", en],
      ] as const) {
        const texto = dic[k];
        expect(typeof texto, `${lengua}.${k}`).toBe("string");
        expect(String(texto), `${lengua}.${k}`).not.toMatch(prohibidos);
        expect([...String(texto)].length, `${lengua}.${k}`).toBeLessThanOrEqual(90);
      }
      expect(String(en[k]), `en.${k}`).toMatch(/^[\x20-\x7E]*$/);
    }
  });
});
