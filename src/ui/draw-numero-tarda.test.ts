// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Nunca para (issue 482): el número del sorteo que tarda se sigue pidiendo solo, cada 5 a 10 segundos, sin que nadie
 * toque Reintentar. La línea lo dice ("Sigo probando solo: la lista no cambia y el ganador va a ser el mismo") y, cuando
 * el número llega, el show sale solo con el mismo ganador. Hasta el 13 de diciembre de 2026, después de los doce intentos
 * la sala leía "Tocá Reintentar el sorteo" y el sorteo no seguía hasta que alguien lo tocara.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};

const ESPERADOS = V.cases.find((c) => c.k === 1)?.winners ?? [];

const h = vi.hoisted(() => ({
  fetchRound: vi.fn(),
  verifica: true,
  juego: vi.fn(),
  /** Lo que tarda en bajar el juego. */
  baja: Promise.resolve() as Promise<void>,
  verError: vi.fn(),
  drawOnChain: vi.fn(),
  avisarError: vi.fn(),
  frenar: vi.fn(),
  internet: "bien" as "bien" | "sin" | "mudo",
  /** Lo que tarda en saberse cómo está internet. */
  demora: 0,
  /** La tarjeta de cómo se juega, si sale. */
  tarjeta: null as object | null,
}));

vi.mock("./espera-viva/index", async (orig) => ({ ...(await orig<typeof import("./espera-viva/index")>()), frenarElAdelanto: h.frenar }));

vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => {
  const como = h.internet;
  if (h.demora) await new Promise((r) => setTimeout(r, h.demora));
  return como;
} }));
vi.mock("../errores/aviso", () => ({ avisarError: h.avisarError }));

vi.mock("./anchor", () => ({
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
  sortearConReintentos: async (o: { intentar: () => Promise<unknown> }) => {
    try {
      return { ok: true, valor: await o.intentar(), yaEstaba: false };
    } catch (error) {
      return { ok: false, error };
    }
  },
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: (m: HTMLElement, a?: unknown, s?: unknown, o?: unknown) => h.verError(m.textContent, a, s, o) }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => h.verifica }));
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: () => undefined, pintarNotaDelJuego: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: () => h.tarjeta }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined, piezaEnGrande: () => null, hechoConTinkazo: () => document.createElement("span") }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: async () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, _d: unknown, _t: unknown, seArma: () => boolean) => {
    await h.baja;
    if (!seArma()) return true;
    h.juego([...winners]);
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

async function sellar(): Promise<typeof import("./draw")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
  return import("./draw");
}

const estado = (): HTMLElement => document.getElementById("draw-status") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;
const noLlega = (): Promise<never> => Promise.reject(new Error("relay 404"));
const llega = () => Promise.resolve({ round: V.quicknet.round, signature: V.quicknet.signature });

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  h.fetchRound.mockReset();
  h.verifica = true;
  h.juego.mockReset();
  h.verError.mockReset();
  h.avisarError.mockReset();
  h.frenar.mockReset();
  h.internet = "bien";
  h.demora = 0;
  h.tarjeta = null;
  h.baja = Promise.resolve();
  h.drawOnChain.mockReset().mockReturnValue(new Promise(() => undefined));
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("al tocar Sortear", () => {
  it("con la lista ya sellada al abrir, lo que se adelantaba para la espera se frena en el mismo toque", async () => {
    h.fetchRound.mockReturnValue(new Promise(() => undefined));
    const { draw } = await sellar();
    expect(h.frenar).not.toHaveBeenCalled();
    void draw();
    expect(h.frenar).toHaveBeenCalledTimes(1);
  });
});

describe("la tarjeta que se va sin juego detrás", () => {
  afterEach(() => void delete document.body.dataset.mundo);
  /** Con la pantalla nueva del show: cuántas veces se le dijo que terminó. */
  async function conTarjeta(): Promise<{ termina: ReturnType<typeof vi.fn>; draw: () => Promise<void> }> {
    document.body.dataset.mundo = "1";
    h.tarjeta = { hide: () => undefined, update: () => undefined, ready: new Promise(() => undefined) };
    const m = await sellar(), termina = vi.fn(), nada = (): void => undefined;
    (await import("./show/enganche")).ponerPantallaDelShow({ gente: () => () => true, tarjeta: nada, empieza: nada, termina, resultado: () => false, noEstaba: nada, amigo: () => false });
    return { termina, draw: () => m.draw() as Promise<void> };
  }

  it("si el sorteo se corta, se dice: si no, la música de la espera queda arriba para siempre", async () => {
    h.fetchRound.mockImplementation(llega);
    h.verifica = false;
    const { termina, draw } = await conTarjeta();
    await draw();
    expect(estado().textContent).toBe(T.es.badSig);
    expect(termina).toHaveBeenCalledTimes(1);
  });

  it("si el número tarda, también: la tarjeta ya no está", async () => {
    h.fetchRound.mockImplementation(noLlega);
    const { termina, draw } = await conTarjeta();
    void draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    expect(termina).toHaveBeenCalledTimes(1);
  });
});

describe("el número no llega y los doce intentos todavía no terminaron", () => {
  /** Lanzado, con la tarjeta del juego tapando todo y ningún pedido que conteste. */
  async function sinNumero(internet: typeof h.internet) {
    h.internet = internet;
    let numero = (): void => undefined;
    h.fetchRound.mockReturnValue(new Promise((r) => (numero = () => r({ round: V.quicknet.round, signature: V.quicknet.signature }))));
    const hide = vi.fn();
    h.tarjeta = { hide, update: () => undefined, ready: Promise.resolve() };
    // La línea de la tarjeta de verdad (`gamecard.ts`).
    document.body.insertAdjacentHTML("beforeend", '<div class="game-card"><p class="gc-graba"><span>Ya casi</span><span class="cortina-puntos"><i></i><i></i><i></i></span></p></div>');
    const { draw } = await sellar();
    void draw();
    await vi.waitFor(() => expect(h.fetchRound).toHaveBeenCalled(), ESPERA);
    return { hide, numero: () => numero() };
  }
  const enLaTarjeta = (): string | null | undefined => document.querySelector(".gc-graba > span")?.textContent;

  it("sin internet se dice a los pocos segundos y donde se ve: la tarjeta con su Ya casi se va, y cuando llega el juego sale solo", async () => {
    const { hide, numero } = await sinNumero("sin");
    await vi.advanceTimersByTimeAsync(3_000);
    expect(hide).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(hide).toHaveBeenCalledTimes(1);
    expect(estado().textContent).toBe("No tenés internet. Apenas vuelva, el sorteo sigue solo.");
    // La espera en grande la recibe para decirla en lugar de Ya casi, sin botón.
    expect(h.verError).toHaveBeenLastCalledWith(estado().textContent, undefined, undefined, { sigueSolo: true });
    expect(boton().disabled).toBe(true);
    h.internet = "bien";
    await vi.advanceTimersByTimeAsync(3_500);
    expect(estado().textContent).toBe(T.es.drandSigo);
    numero();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
    expect(h.juego).toHaveBeenCalledTimes(1);
    expect(estado().style.display).toBe("none");
    // Con el número acá ya no se cuenta nada.
    h.internet = "sin";
    h.verError.mockClear();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.verError).not.toHaveBeenCalled();
  });

  it("con un wifi que no contesta se dice por qué antes de los ocho segundos, en la misma tarjeta, y se va si la segunda mirada tampoco", async () => {
    h.demora = 4_000;
    const { hide } = await sinNumero("mudo");
    await vi.advanceTimersByTimeAsync(7_500);
    expect([enLaTarjeta(), hide.mock.calls.length]).toEqual([T.es.numeroInternetMudoSolo, 0]);
    // Los puntos que se mueven siguen al lado, sin repetir la frase.
    expect([...document.querySelectorAll(".gc-graba .cortina-puntos > i")]).toHaveLength(3);
    expect(document.querySelector(".gc-graba")?.textContent).toBe(T.es.numeroInternetMudoSolo);
    // También en la espera en grande y en la página, que están debajo.
    expect(estado().textContent).toBe(T.es.numeroInternetMudoSolo);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it("una sola mirada que falla no saca la tarjeta, y si se había dicho algo deja de decirlo", async () => {
    const { hide } = await sinNumero("sin");
    await vi.advanceTimersByTimeAsync(4_000);
    h.internet = "bien";
    await vi.advanceTimersByTimeAsync(3_000);
    expect([enLaTarjeta(), hide.mock.calls.length]).toEqual(["Ya casi", 0]);
    h.internet = "mudo";
    await vi.advanceTimersByTimeAsync(3_000);
    expect(enLaTarjeta()).toBe(T.es.numeroInternetMudoSolo);
    h.internet = "bien";
    await vi.advanceTimersByTimeAsync(3_000);
    expect([enLaTarjeta(), hide.mock.calls.length, h.verError.mock.calls.length]).toEqual(["Tarda un poco más. Sigo solo.", 0, 0]);
  });

  it("si nadie contesta no dice que no hay internet, ni pasa antes por otra frase", async () => {
    const { hide } = await sinNumero("mudo");
    await vi.advanceTimersByTimeAsync(7_000);
    expect(hide).toHaveBeenCalledTimes(1);
    expect(h.verError.mock.calls.map(([dice]) => dice)).toEqual(["Internet no contesta. Apenas conteste, el sorteo sigue solo."]);
  });

  it("con internet andando y una fuente colgada la tarjeta se queda: el número llega de la siguiente y el juego sale de ahí", async () => {
    const { hide, numero } = await sinNumero("bien");
    // Cuatro segundos de la que no contesta, dos de espera y lo que tarde la siguiente.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(hide).not.toHaveBeenCalled();
    expect(h.verError).not.toHaveBeenCalled();
    numero();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.verError).not.toHaveBeenCalled();
  });

  it("con internet andando la tarjeta se queda mientras quedan intentos: que tarda se dice en ella, y el juego sale de ahí", async () => {
    const { hide, numero } = await sinNumero("bien");
    await vi.advanceTimersByTimeAsync(11_000);
    expect(enLaTarjeta()).toBe("Ya casi");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(enLaTarjeta()).toBe("Tarda un poco más. Sigo solo.");
    // Los intentos que siguen no lo tapan con su cuenta.
    (h.fetchRound.mock.calls[0]?.[1] as { onAttempt(n: number, de: number): void }).onAttempt(5, 12);
    expect(estado().textContent).toBe("Tarda un poco más. Sigo solo.");
    await vi.advanceTimersByTimeAsync(40_000);
    expect([hide.mock.calls.length, h.verError.mock.calls.length]).toEqual([0, 0]);
    numero();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
    expect(estado().style.display).toBe("none");
  });

  it("agotados los intentos se cuenta afuera: la tarjeta se va, y el número se sigue pidiendo", async () => {
    let falla = (): void => undefined;
    h.fetchRound.mockReturnValueOnce(new Promise((_, no) => (falla = () => no(new Error("relay 404"))))).mockImplementation(noLlega);
    const hide = vi.fn();
    h.tarjeta = { hide, update: () => undefined, ready: Promise.resolve() };
    const { draw } = await sellar();
    void draw();
    await vi.waitFor(() => expect(h.fetchRound).toHaveBeenCalled(), ESPERA);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(hide).not.toHaveBeenCalled();
    falla();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it("si internet se corta después de la primera mirada, se dice en la que sigue", async () => {
    const { hide } = await sinNumero("bien");
    await vi.advanceTimersByTimeAsync(7_000);
    expect(hide).not.toHaveBeenCalled();
    h.internet = "sin";
    await vi.advanceTimersByTimeAsync(6_000);
    expect(hide).toHaveBeenCalledTimes(1);
    expect(estado().textContent).toBe(T.es.numeroSinInternetSolo);
  });

  it("si después de tardar llega uno que no cuadra, eso queda dicho: que tardaba ya no se cuenta", async () => {
    const { numero } = await sinNumero("sin");
    await vi.advanceTimersByTimeAsync(7_000);
    expect(estado().textContent).toBe(T.es.numeroSinInternetSolo);
    h.verifica = false;
    numero();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.badSig), ESPERA);
    h.internet = "bien";
    await vi.advanceTimersByTimeAsync(20_000);
    expect([estado().textContent, boton().textContent]).toEqual([T.es.badSig, T.es.drawRetry]);
  });

  it("si llega a tiempo no se dice nada, tampoco después", async () => {
    const { numero } = await sinNumero("sin");
    await vi.advanceTimersByTimeAsync(2_000);
    numero();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.verError).not.toHaveBeenCalled();
  });
});

describe("volver a la página con Atrás y el juego todavía sin armar", () => {
  /** Quien ganó, en la página y con el botón para seguir. */
  const seVe = (): Promise<void> => vi.waitFor(() => {
    expect(document.getElementById("winner-box")?.style.display).toBe("block");
    expect(document.querySelectorAll("#winner-cards .winner-card")).toHaveLength(1);
  }, ESPERA);
  const conTarjeta = (): ReturnType<typeof vi.fn> => {
    const hide = vi.fn();
    h.tarjeta = { hide, update: () => undefined, ready: Promise.resolve() };
    return hide;
  };

  it("con la tarjeta puesta, llega el número y quien ganó sale en el acto: ese juego ni se pide", async () => {
    let numero = (): void => undefined;
    h.fetchRound.mockReturnValue(new Promise((r) => (numero = () => r({ round: V.quicknet.round, signature: V.quicknet.signature }))));
    const hide = conTarjeta(), { draw } = await sellar(), { volverDelSorteo } = await import("./sorteo-en-marcha");
    void draw();
    await vi.waitFor(() => expect(h.fetchRound).toHaveBeenCalled(), ESPERA);
    volverDelSorteo(true);
    numero();
    await seVe();
    expect(hide).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.juego).not.toHaveBeenCalled();
  });

  it("mientras el juego baja, también: no espera a la descarga, y cuando termina no se arma encima", async () => {
    let bajo = (): void => undefined;
    h.baja = new Promise((r) => (bajo = r));
    h.fetchRound.mockImplementation(llega);
    const hide = conTarjeta(), { draw } = await sellar(), { cerrarElShow } = await import("../games/en-hora"), { sorteoEnMarcha } = await import("./sorteo-en-marcha"), { app } = await import("../state");
    void draw();
    await vi.waitFor(() => expect(app.drawn !== null && !sorteoEnMarcha()).toBe(true), ESPERA);
    expect(document.getElementById("winner-box")?.style.display).not.toBe("block");
    // Es lo que hace Atrás (`lo-de-encima.ts`).
    cerrarElShow();
    await seVe();
    expect(hide).toHaveBeenCalled();
    bajo();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.juego).not.toHaveBeenCalled();
  });
});

describe("el número del sorteo que tarda", () => {
  it("se sigue pidiendo solo, cada 5 a 10 segundos, y el show sale solo con el mismo ganador cuando llega", async () => {
    // Los doce intentos de siempre no lo traen, el primer pedido solo tampoco, y el segundo sí.
    h.fetchRound.mockImplementationOnce(noLlega).mockImplementationOnce(noLlega).mockImplementationOnce(llega);
    const { draw, ESPERAS_DEL_NUMERO_MS } = await sellar();
    void draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    // La línea calma, sin pedir que se toque nada: no es un error y el botón no se ofrece.
    expect(estado().className).not.toMatch(/\bbad\b/);
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).not.toBe(T.es.drawRetry);
    // La espera en grande la recibe para decirla sin botón.
    expect(h.verError).toHaveBeenCalledWith(T.es.drandSigo, undefined, undefined, { sigueSolo: true });
    expect(h.juego).not.toHaveBeenCalled();
    // Cada 5 a 10 segundos, siempre los mismos: nada al azar.
    expect(ESPERAS_DEL_NUMERO_MS.every((ms) => ms >= 5_000 && ms <= 10_000)).toBe(true);
    expect(h.fetchRound).toHaveBeenCalledTimes(1);
    // Un segundo antes de la primera espera todavía no pidió (`vi.waitFor` también mueve el reloj, de a 50 ms).
    await vi.advanceTimersByTimeAsync(ESPERAS_DEL_NUMERO_MS[0] - 1_000);
    expect(h.fetchRound).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_500);
    await vi.waitFor(() => expect(h.fetchRound).toHaveBeenCalledTimes(2), ESPERA);
    // Cada pedido solo es una vuelta por los cuatro relays, sin las esperas de dos segundos entre ellos.
    expect(h.fetchRound.mock.calls[1]?.[1]).toEqual(expect.objectContaining({ attempts: 4, delayMs: 0 }));
    await vi.advanceTimersByTimeAsync(ESPERAS_DEL_NUMERO_MS[1]);
    // Llegó: el show sale solo, con el ganador de siempre, sin que nadie tocara Reintentar.
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
    expect(h.fetchRound).toHaveBeenCalledTimes(3);
    expect(estado().style.display).toBe("none");
  });

  it.each([true, false])("si la persona volvió a la página (%s), el juego no se abre cuando llega, y quien ganó queda en la página", async (volvio) => {
    h.fetchRound.mockImplementationOnce(noLlega).mockImplementationOnce(llega);
    const { draw, ESPERAS_DEL_NUMERO_MS } = await sellar(), marcha = await import("./sorteo-en-marcha"), { app } = await import("../state");
    const sello = app.frozen;
    void draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    marcha.volverDelSorteo(volvio);
    // Si el juego la abriera, esta es la suya.
    const hide = vi.fn();
    h.tarjeta = { hide, update: () => undefined, ready: Promise.resolve() };
    await vi.advanceTimersByTimeAsync(ESPERAS_DEL_NUMERO_MS[0] + 100);
    await vi.waitFor(() => expect(marcha.sorteoEnMarcha(sello)).toBe(false), ESPERA);
    expect(app.drawn?.winners).toEqual(ESPERADOS);
    if (volvio) {
      await vi.waitFor(() => expect(document.getElementById("winner-box")?.style.display).toBe("block"), ESPERA);
      expect(document.querySelectorAll("#winner-cards .winner-card")).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(h.juego).not.toHaveBeenCalled();
    } else await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
  });

  it("volver y después tocar Reintentar es pedirlo de nuevo: el juego se abre", async () => {
    h.fetchRound.mockImplementation(noLlega);
    const { draw, AVISO_DEL_NUMERO_MS } = await sellar(), { volverDelSorteo } = await import("./sorteo-en-marcha");
    void draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    volverDelSorteo(true);
    await vi.advanceTimersByTimeAsync(AVISO_DEL_NUMERO_MS + 1_000);
    expect(boton().textContent).toBe(T.es.drawRetry);
    h.fetchRound.mockImplementation(llega);
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
  });

  it("si se suelta el sello mientras tanto, deja de pedirlo", async () => {
    h.fetchRound.mockImplementation(noLlega);
    const { draw, ESPERAS_DEL_NUMERO_MS } = await sellar();
    const termino = draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    const state = await import("../state");
    state.app.frozen = null;
    await vi.advanceTimersByTimeAsync(ESPERAS_DEL_NUMERO_MS[0] + 100);
    await termino;
    expect(h.fetchRound).toHaveBeenCalledTimes(1);
    expect(h.juego).not.toHaveBeenCalled();
  });

  it("a los cinco minutos lo dice con Reintentar, lo sigue pidiendo igual, y el toque lo pide en el momento", async () => {
    h.fetchRound.mockImplementation(noLlega);
    const { draw, AVISO_DEL_NUMERO_MS } = await sellar();
    expect(AVISO_DEL_NUMERO_MS).toBe(5 * 60_000);
    void draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    await vi.advanceTimersByTimeAsync(AVISO_DEL_NUMERO_MS - 20_000);
    expect(estado().textContent).toBe(T.es.drandSigo);
    expect(boton().disabled).toBe(true);
    // Mientras sigue solo no es un error: el código sale, y nos llega, recién cuando la espera se hizo larga.
    expect(h.avisarError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.avisarError.mock.calls).toEqual([["drandDown", "sortear", undefined, estado()]]);
    expect(estado().textContent).toBe(T.es.drandDown);
    expect(estado().className).toMatch(/\bbad\b/);
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(T.es.drawRetry);
    // La espera en grande recibe el mismo motivo, con su acción.
    expect(h.verError).toHaveBeenLastCalledWith(T.es.drandDown, expect.objectContaining({ texto: T.es.drawRetry }), undefined, undefined);
    // Mientras tanto lo sigue pidiendo solo.
    const pedidos = h.fetchRound.mock.calls.length;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(h.fetchRound.mock.calls.length).toBeGreaterThan(pedidos);
    expect(estado().textContent).toBe(T.es.drandDown);
    // El toque no espera los 10 segundos ni lanza otro sorteo.
    h.fetchRound.mockImplementation(llega);
    void draw();
    expect(estado().textContent).toBe(T.es.drandSigo);
    expect(boton().disabled).toBe(true);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), { timeout: 1500 });
    expect(h.juego).toHaveBeenCalledTimes(1);
    expect(boton().disabled).toBe(true);
    expect(boton().classList.contains("lista")).toBe(false);
  });

  it("a los cinco minutos sin internet no ofrece Reintentar, que no adelanta nada: sigue diciendo que falta internet", async () => {
    h.fetchRound.mockImplementation(noLlega);
    h.internet = "sin";
    const { draw, AVISO_DEL_NUMERO_MS } = await sellar();
    void draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.numeroSinInternetSolo), ESPERA);
    await vi.advanceTimersByTimeAsync(AVISO_DEL_NUMERO_MS + 10_000);
    expect([estado().textContent, boton().disabled]).toEqual([T.es.numeroSinInternetSolo, true]);
    expect(h.avisarError).not.toHaveBeenCalled();
  });

  it("si llega con el motivo a la vista, el show sale solo y el botón deja de ofrecer Reintentar", async () => {
    h.fetchRound.mockImplementation(noLlega);
    const { draw, AVISO_DEL_NUMERO_MS } = await sellar();
    void draw();
    await vi.waitFor(() => expect(estado().textContent).toBe(T.es.drandSigo), ESPERA);
    await vi.advanceTimersByTimeAsync(AVISO_DEL_NUMERO_MS + 1_000);
    expect(boton().textContent).toBe(T.es.drawRetry);
    h.fetchRound.mockImplementation(llega);
    await vi.advanceTimersByTimeAsync(11_000);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toBe(T.es.drawnDone);
    expect(estado().style.display).toBe("none");
  });

  it("una firma que no cuadra corta como siempre: lo dice, con el botón para volver a probar", async () => {
    h.fetchRound.mockImplementation(llega);
    h.verifica = false;
    const { draw } = await sellar();
    await draw();
    expect(estado().textContent).toBe(T.es.badSig);
    expect(estado().className).toMatch(/\bbad\b/);
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(T.es.drawRetry);
    expect(h.juego).not.toHaveBeenCalled();
  });
});
