// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Nunca para (issue 482): con la lista ya sellada en el modo Oficial y una cuenta de Google, el portero que no contesta
 * justo al sortear no frena el show. El ganador ya está decidido por el sello y el número, así que el show sale con el
 * resultado calculado. Las dos preguntas de antes del show (la cuenta y el acceso) van con la grabación: sin el sí del
 * portero no se pide ninguna firma, el sorteo queda por guardar con una línea calma, la página vuelve a probar sola cada
 * minuto y, cuando el portero vuelve, se guarda solo y se compara con lo que vio la sala.
 *
 * Hasta el 13 de diciembre de 2026 la sala miraba "No pudimos cubrir el costo de sortear" en lugar del juego.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};

const PORTERO = "https://pm.ejemplo";
const TX = "ab".repeat(32);
const ESPERADOS = V.cases.find((c) => c.k === 1)?.winners ?? [];

const h = vi.hoisted(() => ({
  drawOnChain: vi.fn(),
  readDraw: vi.fn(),
  juego: vi.fn(),
  fin: null as null | (() => void),
  remember: vi.fn(),
  paso: vi.fn(),
  /**
   * Lo que contesta el portero a `/cupo`: nada (caído), con acceso, sin acceso, sin lo oficial, que no paga (apagado, sin
   * configurar o sin fondo), o todavía nada (colgado, hasta que la prueba llame a `soltar`).
   */
  portero: "caido" as "caido" | "con-acceso" | "sin-acceso" | "sin-oficial" | "apagado" | "config" | "fondo" | "colgado",
  soltar: null as null | (() => void),
  pasos: [] as string[],
  verError: vi.fn(),
  consultas: 0,
  sesion: { address: "GAAA" } as { address?: string; aMano?: boolean },
  proteger: vi.fn(),
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet" } };
});
// La cuenta de Google: la billetera del proveedor, que firma y manda sola.
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => ({ submitsItself: true, address: "GAAA" }) }));
vi.mock("./cuenta-lista-flujo", () => ({ faltaEnLaMemoria: () => false, cuentaListaParaGrabar: async () => true, abrirParaElError: (...a: unknown[]) => h.paso(...a) }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async (status: HTMLElement, e: unknown, paso: string) => {
    h.pasos.push(paso);
    status.textContent = (e as Error).message;
  },
  existenciaDelSorteo: async () => "existe",
  limpiarDetalle: () => undefined,
  readDraw: (...a: unknown[]) => h.readDraw(...a),
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
// El enlace de verdad comprime con lo que jsdom no trae.
vi.mock("../protocol/proof", async (orig) => ({ ...(await orig<typeof import("../protocol/proof")>()), proofUrl: async () => "https://comprobante.test/#1" }));
// Un intento y, si falla, mirar si ya quedó grabado: lo mismo que el de verdad, sin las esperas entre intentos.
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async (o: { intentar: () => Promise<unknown>; yaEsta: () => Promise<unknown> }) => {
    try {
      return { ok: true, valor: await o.intentar(), yaEstaba: false };
    } catch (error) {
      const ya = await o.yaEsta().catch(() => null);
      return ya ? { ok: true, valor: ya, yaEstaba: true } : { ok: false, error };
    }
  },
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./red", () => ({ mostrarSinPatrocinio: async () => undefined }));
vi.mock("./modo-ui", () => ({ practicarEnPrueba: () => undefined, puedeCambiarDeModo: () => true }));
vi.mock("./proteger-flujo", () => ({
  pideProtegerLaCuenta: async (e: unknown) => e instanceof Error && /RECOVERY_REQUIRED/.test(e.message),
  protegerLaCuenta: (...a: unknown[]) => h.proteger(...a),
}));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: (...a: unknown[]) => h.verError(...a) }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: async () => ({ round: V.quicknet.round, signature: V.quicknet.signature }),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: () => undefined, pintarNotaDelJuego: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined, piezaEnGrande: () => null, hechoConTinkazo: () => document.createElement("span") }));
vi.mock("./history", () => ({ remember: (...a: unknown[]) => h.remember(...a), renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: async () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void) => {
    h.juego([...winners]);
    h.fin = fin;
    return true;
  },
}));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
/** Lo que se espera a que algo pase: la primera vez se bajan los módulos de la grabación, y con la máquina cargada tarda. */
const ESPERA = { timeout: 5000 };
/**
 * Mueve el reloj de a 10 segundos hasta que se cumpla `cond`. El reintento solo de cada minuto queda programado cuando
 * termina el intento de antes, que pasa por módulos que se bajan aparte: no se sabe en qué instante exacto.
 */
async function hastaQue(cond: () => void, pasoMs = 10_000): Promise<void> {
  await vi.waitFor(
    async () => {
      await vi.advanceTimersByTimeAsync(pasoMs);
      cond();
    },
    { timeout: 8000, interval: 20 },
  );
}

/** El cuerpo de `/cupo` como lo arma el portero de la red principal, con su bloque `oficial`. */
const cupo = (acceso: boolean) => ({
  prendido: true,
  rige: "portero",
  red: "mainnet",
  sellos: { usados: 1, max: 100, quedan: 99 },
  sorteos: { usados: 1, max: 100, quedan: 99 },
  liberaEn: Date.UTC(2027, 0, 1),
  oficial: { acceso, ...(acceso ? { sorteos: { quedan: 0, proximoVence: null } } : {}) },
});

/** El portero según `h.portero`. Lo demás que se pida (el enlace corto, la red) no contesta. */
function fetchDeMentira(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: unknown) => {
      const url = String(entrada instanceof Request ? entrada.url : entrada);
      if (new URL(url).origin !== new URL(PORTERO).origin) throw new TypeError("Failed to fetch");
      h.consultas++;
      if (h.portero === "colgado") await new Promise<void>((r) => (h.soltar = r));
      if (h.portero === "caido") throw new TypeError("Failed to fetch");
      const { oficial, ...resto } = cupo(h.portero === "con-acceso");
      const cuerpo =
        h.portero === "sin-oficial" ? resto : h.portero === "apagado" || h.portero === "config" || h.portero === "fondo" ? { ...resto, prendido: false, motivo: h.portero } : { ...resto, oficial };
      return new Response(JSON.stringify(cuerpo), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
}

async function sellar(): Promise<typeof import("./draw")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
  return import("./draw");
}

const grab = (): HTMLElement => document.getElementById("grab-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;

beforeEach(() => {
  vi.resetModules();
  // Solo los relojes de `setTimeout`, y que corran solos: así se puede saltar el minuto del reintento.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  vi.stubEnv("VITE_ALTA", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  h.drawOnChain.mockReset().mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
  h.readDraw.mockReset().mockResolvedValue(null);
  h.juego.mockReset();
  h.remember.mockReset();
  h.paso.mockReset().mockResolvedValue(false);
  h.fin = null;
  h.portero = "caido";
  h.soltar = null;
  h.pasos = [];
  h.verError.mockReset();
  h.consultas = 0;
  h.sesion = { address: "GAAA" };
  h.proteger.mockReset().mockResolvedValue(false);
  fetchDeMentira();
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("el portero que no contesta al sortear no frena el show", () => {
  it("el show arranca con el ganador, no se pide ninguna firma y el sorteo queda por guardar con la línea calma", async () => {
    const { draw } = await sellar();
    void draw();
    // El show sale con el resultado calculado, aunque el portero no conteste.
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"), ESPERA);
    // Se le preguntó al portero, no contestó, y no se pidió ninguna firma.
    expect(h.consultas).toBeGreaterThan(0);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // La línea calma, sin alarma, y Guardar el sorteo a mano y sin pulso.
    expect(grab().textContent).toBe(T.es.grabPendiente);
    expect(grab().className).not.toMatch(/\bbad\b/);
    expect(grab().style.display).toBe("block");
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(T.es.grabReintentar);
    expect(boton().classList.contains("lista")).toBe(false);
    // Mis sorteos lo tiene con sus ganadores y por guardar.
    await vi.waitFor(() => expect(h.remember).toHaveBeenCalledWith(expect.objectContaining({ id: "7", porGrabar: true, winners: ESPERADOS.map((i) => V.list[i]) })), ESPERA);
  });

  it("cuando el portero vuelve, el reintento solo de cada minuto lo guarda y lo compara con lo que vio la sala", async () => {
    const { draw, REINTENTO_DE_LA_GRABACION_MS } = await sellar();
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), ESPERA);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"), ESPERA);
    expect(REINTENTO_DE_LA_GRABACION_MS).toBe(60_000);
    // Antes del minuto no vuelve a preguntar.
    const antes = h.consultas;
    await vi.advanceTimersByTimeAsync(REINTENTO_DE_LA_GRABACION_MS - 5_000);
    expect(h.consultas).toBe(antes);
    // Al minuto, con el portero todavía caído, vuelve a preguntar solo, sigue sin firmar y la línea no cambia.
    await hastaQue(() => expect(h.consultas).toBeGreaterThan(antes));
    expect(h.drawOnChain).not.toHaveBeenCalled();
    expect(grab().textContent).toBe(T.es.grabPendiente);
    // El portero vuelve: al minuto siguiente se guarda solo, sin que nadie toque nada.
    h.portero = "con-acceso";
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(grab().textContent).toContain(String(T.es.grabGuardado));
    expect(boton().textContent).toBe(T.es.drawnDone);
    await vi.waitFor(() => expect(h.remember).toHaveBeenLastCalledWith(expect.objectContaining({ id: "7", porGrabar: false, drawTx: TX })), ESPERA);
  });

  it("Guardar el sorteo no espera el minuto: con el portero de vuelta, el toque lo guarda", async () => {
    const { draw } = await sellar();
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), ESPERA);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"), ESPERA);
    h.portero = "con-acceso";
    void draw();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"), ESPERA);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    // El reintento solo que esperaba su minuto ya no manda otro.
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("sin acceso, el toque abre el paso de la cuenta; si sale de él, no se pide la firma", async () => {
    h.portero = "sin-acceso";
    const { draw } = await sellar();
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), ESPERA);
    h.fin?.();
    // Solo, el paso no se abre encima de la sala: dice que la cuenta no tiene acceso y ofrece Guardar el sorteo.
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"), ESPERA);
    expect(h.paso).not.toHaveBeenCalled();
    // El motivo es el de guardar: la sala ya vio quién ganó.
    expect(h.pasos).toEqual(["guardar"]);
    expect(boton().textContent).toBe(T.es.grabReintentar);
    void draw();
    await vi.waitFor(() => expect(h.paso).toHaveBeenCalledWith("sorteo", expect.anything()), ESPERA);
    await vi.waitFor(() => expect(boton().disabled).toBe(false), ESPERA);
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("si la pantalla ya pasó al premio siguiente, sigue probando solo y Mis sorteos se entera cuando queda guardado", async () => {
    const { draw, newDraw } = await sellar();
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), ESPERA);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"), ESPERA);
    // Siguiente premio: la línea de este sorteo se va con él. Como el de verdad, suelta el sello: una lista sellada sin sortear
    // es el momento del sorteo siguiente, y ahí el reintento solo del anterior espera (#690).
    newDraw("sinGanadores");
    (await import("../state")).app.frozen = null;
    expect(grab().style.display).toBe("none");
    h.portero = "con-acceso";
    await hastaQue(() => expect(h.remember).toHaveBeenLastCalledWith(expect.objectContaining({ id: "7", porGrabar: false, drawTx: TX })));
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    // La línea del sorteo nuevo no dice nada del anterior.
    expect(grab().style.display).toBe("none");
  });
});

/** Sortea y deja terminar el show, hasta que la grabación quede en `estado`. */
async function sortearHasta(estado: string): Promise<typeof import("./draw")> {
  const d = await sellar();
  void d.draw();
  await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
  h.fin?.();
  await vi.waitFor(() => expect(grab().dataset.grabacion).toBe(estado), ESPERA);
  return d;
}

/** La línea de error, con Guardar el sorteo encendido y con su pulso. */
function esperaElBoton(): void {
  expect(grab().dataset.grabacion).toBe("error");
  expect(grab().className).toMatch(/\bbad\b/);
  expect(grab().textContent).not.toBe(T.es.grabPendiente);
  expect(boton().disabled).toBe(false);
  expect(boton().classList.contains("lista")).toBe(true);
  expect(boton().textContent).toBe(T.es.grabReintentar);
}

describe("lo que no cambia con esperar no se dice como que se guarda solo", () => {
  it.each(["apagado", "config", "fondo", "sin-oficial"] as const)("el portero que contesta que no (%s): el motivo con su botón, y no prueba solo", async (motivo) => {
    h.portero = motivo;
    await sortearHasta("error");
    await vi.waitFor(esperaElBoton, ESPERA);
    const consultas = h.consultas;
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(h.consultas).toBe(consultas);
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("sin ninguna cuenta entrada, lo mismo", async () => {
    h.sesion = {};
    await sortearHasta("error");
    await vi.waitFor(esperaElBoton, ESPERA);
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(grab().dataset.grabacion).toBe("error");
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("el portero que no contesta en un cuarto de hora: deja de probar solo y lo dice con su botón, que vuelve a empezar", async () => {
    const { draw, VUELTAS_SOLAS } = await sortearHasta("pendiente");
    expect(VUELTAS_SOLAS).toBe(15);
    const primeras = h.consultas;
    await hastaQue(() => expect(h.consultas).toBe(primeras + VUELTAS_SOLAS - 1), 30_000);
    expect(grab().dataset.grabacion).toBe("pendiente");
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("error"), 30_000);
    await vi.waitFor(esperaElBoton, ESPERA);
    expect(h.consultas).toBe(primeras + VUELTAS_SOLAS);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(h.consultas).toBe(primeras + VUELTAS_SOLAS);
    // El toque vuelve a probar y, si sigue sin contestar, la espera empieza de nuevo.
    void draw();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"), ESPERA);
    h.portero = "con-acceso";
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  }, 30_000);
});

describe("el reintento solo no hace nada que nadie pidió", () => {
  it("si la cuenta pide protección, no abre la ventana: lo dice con su botón, y ese toque sí la abre", async () => {
    const { draw } = await sortearHasta("pendiente");
    h.portero = "con-acceso";
    h.drawOnChain.mockRejectedValue(new Error("SDK_WALLET_RECOVERY_REQUIRED"));
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("error"));
    await vi.waitFor(esperaElBoton, ESPERA);
    expect(h.proteger).not.toHaveBeenCalled();
    void draw();
    await vi.waitFor(() => expect(h.proteger).toHaveBeenCalledTimes(1), ESPERA);
  });

  it("si ahora está entrada otra cuenta, no firma con ella ni lo anota en sus sorteos: lo guarda cuando vuelve la que sorteó", async () => {
    const { draw } = await sortearHasta("pendiente");
    h.portero = "con-acceso";
    h.sesion = { address: "GBBB" };
    const consultas = h.consultas;
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("otra-cuenta"));
    expect(grab().textContent).toBe(T.es.grabOtraCuenta);
    expect(h.consultas).toBe(consultas);
    // Guardar el sorteo con esta cuenta no haría nada: no se ofrece, ni en la página ni en la espera en grande.
    const sinGuardar = (): void => {
      expect(boton().disabled).toBe(true);
      expect(boton().textContent).not.toBe(T.es.grabReintentar);
    };
    sinGuardar();
    expect(h.verError).toHaveBeenLastCalledWith(grab());
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    // Entra una tercera, o se vuelve a avisar la misma: sigue igual.
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GBBB" }));
    expect(grab().dataset.grabacion).toBe("otra-cuenta");
    sinGuardar();
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // Vuelve la que sorteó: se ofrece Guardar el sorteo, y no se firma nada hasta el toque.
    h.sesion = { address: "GAAA" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GAAA" }));
    esperaElBoton();
    expect(grab().textContent).toBe(T.es.grabFaltaGuardar);
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    void draw();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"), ESPERA);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(h.remember.mock.calls.map(([fila]) => (fila as { organizer: string }).organizer)).not.toContain("GBBB");
  });

  it("si pasó al premio siguiente, la vuelta de la cuenta que sorteó no toca la línea ni el botón del sorteo nuevo", async () => {
    const { newDraw } = await sortearHasta("pendiente");
    h.sesion = { address: "GBBB" };
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("otra-cuenta"));
    newDraw("sinGanadores");
    h.sesion = { address: "GAAA" };
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GAAA" }));
    expect(grab().style.display).toBe("none");
    expect(boton().textContent).toBe(T.es.draw);
  });

  it("si la sesión se cae mientras se guarda, Mis sorteos igual queda sabiendo que se guardó", async () => {
    h.portero = "con-acceso";
    let terminar: (v: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValue(new Promise((r) => (terminar = r)));
    await sortearHasta("guardando");
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1), ESPERA);
    // Con el resultado ya a la vista y la fila anotada con su comprobante, todavía por guardar.
    await vi.waitFor(() => expect(document.getElementById("winner-box")?.style.display).toBe("block"), ESPERA);
    await vi.waitFor(() => expect(h.remember).toHaveBeenLastCalledWith(expect.objectContaining({ organizer: "GAAA", porGrabar: true, proof: expect.any(String) })), ESPERA);
    h.sesion = {};
    terminar({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"), ESPERA);
    await vi.waitFor(() => expect(h.remember).toHaveBeenLastCalledWith(expect.objectContaining({ organizer: "GAAA", id: "7", porGrabar: false, drawTx: TX })), ESPERA);
  });

  it("si ya se llegó a pedir la firma y la red se cortó, no pide otra solo: la pide Guardar el sorteo", async () => {
    h.portero = "con-acceso";
    h.drawOnChain.mockImplementation(async (_id: unknown, _firma: unknown, alPaso: (p: string) => void) => {
      alPaso("signing");
      throw new TypeError("Failed to fetch");
    });
    await sortearHasta("error");
    await vi.waitFor(esperaElBoton, ESPERA);
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("si el candado de antes de la firma no tiene respuesta, no salió ninguna firma: queda por guardar y prueba solo", async () => {
    h.portero = "con-acceso";
    h.drawOnChain.mockImplementationOnce(async (_id: unknown, _firma: unknown, alPaso: (p: string) => void) => {
      alPaso("signing");
      const { ErrorPortero } = await import("../stellar/patrocinador");
      throw new ErrorPortero("cerrado", 0, { detalle: "sin-respuesta" });
    });
    await sortearHasta("pendiente");
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
  });

  it("mientras prueba solo, Guardar el sorteo sigue encendido, y un toque ahí se contesta sin mandar otra grabación", async () => {
    const { draw } = await sortearHasta("pendiente");
    h.portero = "colgado";
    await hastaQue(() => expect(h.soltar).not.toBeNull(), 5_000);
    expect(grab().textContent).toBe(T.es.grabPendiente);
    expect(boton().disabled).toBe(false);
    void draw();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabGuardando), ESPERA);
    expect(boton().disabled).toBe(true);
    h.portero = "con-acceso";
    h.soltar?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"), ESPERA);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });
});

describe("el primer intento con el portero callado", () => {
  it("si otro ya lo había grabado, lo lee en el momento: guardado sin esperar el minuto y sin ninguna firma", async () => {
    h.readDraw.mockResolvedValue({ winners: [...ESPERADOS], randomness: V.quicknet.randomness });
    await sortearHasta("guardado");
    expect(h.consultas).toBeGreaterThan(0);
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("con otra cuenta entrada y el sorteo ya grabado, lo lee en el momento: guardado, y no que lo hizo otra cuenta", async () => {
    h.readDraw.mockResolvedValue({ winners: [...ESPERADOS], randomness: V.quicknet.randomness });
    // Con la billetera propia el primer intento lo pide Guardar el sorteo, después del anuncio: la cuenta cambia mientras se juega.
    h.sesion = { address: "GAAA", aMano: true };
    const { draw } = await sellar();
    const avisos: string[] = [];
    const mira = new MutationObserver(() => avisos.push(grab().dataset.grabacion ?? ""));
    mira.observe(grab(), { attributes: true, attributeFilter: ["data-grabacion"] });
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), ESPERA);
    h.sesion = { address: "GBBB", aMano: true };
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("aprobar"), ESPERA);
    void draw();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"), ESPERA);
    mira.disconnect();
    expect(avisos).not.toContain("otra-cuenta");
    expect(h.consultas).toBe(0);
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("si leer lo grabado no vuelve nunca, la pantalla no se queda en que se está guardando", async () => {
    h.readDraw.mockReturnValue(new Promise(() => undefined));
    const { draw } = await sellar();
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), ESPERA);
    h.fin?.();
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("pendiente"), 2_000);
  });
});
