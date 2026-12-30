// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * El sorteo que la espera en grande lanza unos segundos antes de que nazca el número (`freeze.ts`, `draw.ts`), con la
 * cuenta regresiva, la espera y el sorteo de verdad, y el reloj de verdad: la ronda nace a los pocos segundos.
 *
 * En el modo Oficial las dos preguntas (la cuenta sin activar, el acceso que no contesta o que falta) van con la grabación
 * desde el 13 de diciembre de 2026 (issue 482): el show sale igual cuando nace el número, sin pedir ninguna firma hasta
 * que el portero diga que sí, y ningún paso se abre solo encima de la sala. El número que tarda se sigue pidiendo solo, y
 * la espera lo dice sin botón. Con la cuenta de prueba el sorteo sale solo y una sola vez. Con la billetera propia no se
 * adelanta: cuando nace, la espera ofrece lanzarlo.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string };
};

const h = vi.hoisted(() => ({
  red: "mainnet" as "mainnet" | "testnet",
  cobro: false,
  falta: false,
  aMano: false,
  gate: vi.fn(),
  acceso: vi.fn(),
  juego: vi.fn(),
  fetchRound: vi.fn(),
  drawOnChain: vi.fn(),
  verError: vi.fn(),
  /** La ronda del sorteo y cuántas veces más no llega su número (`fetchRound`). */
  ronda: 0,
  noLlega: 0,
  internet: "bien" as "bien" | "sin",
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
vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => h.internet }));
vi.mock("../stellar/cobro-oficial", async (orig) => ({ ...(await orig<typeof import("../stellar/cobro-oficial")>()), cobroPorUso: () => h.cobro, redPrincipalConPollar: () => h.cobro }));
vi.mock("./cuenta-lista-flujo", () => ({ faltaEnLaMemoria: () => h.falta, cuentaListaParaGrabar: (...a: unknown[]) => h.gate(...a) }));
vi.mock("./sin-sorteos", () => ({ accesoParaSortear: (...a: unknown[]) => h.acceso(...a) }));
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  existenciaDelSorteo: async () => "existe",
  hideTxStatus: () => undefined,
  limpiarDetalle: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  readDraw: async () => null,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: async () => {
    throw new Error("no se sella en esta prueba");
  },
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async (o: { intentar: () => Promise<unknown> }) => ({ ok: true, valor: await o.intentar(), yaEstaba: false }),
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, contarUnaVez: () => undefined, contarPractica: () => undefined, errorContable: (c: string) => c, origenActual: () => "", refDe: () => ({}) }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => h.aMano,
  billeteraEnOtraRed: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: "GAAA", ...(h.aMano ? { aMano: true } : {}) }),
  frenarPorOtraRed: async () => false,
}));
vi.mock("./red", () => ({
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: async () => undefined,
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
// `verError` hace lo mismo que el de verdad con la espera abierta: le ofrece el error a la espera en grande.
vi.mock("./siguiente", async () => {
  const { eventoError } = await import("./error-accion");
  return {
    actualizarPaso: () => undefined,
    barraActiva: () => false,
    verError: (m: HTMLElement, a?: unknown, s?: unknown, o?: { sigueSolo?: boolean }) => {
      h.verError(m.textContent);
      document.dispatchEvent(eventoError(m.textContent?.trim() ?? "", a as never, s as never, o));
    },
  };
});
vi.mock("./qr", () => ({ precargarQr: async () => undefined, pintarQrDelComprobante: async () => true }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false, rechazarGrande: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined, puede3D: () => false, usa3D: () => false, usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  playPixi: async (_g: unknown, _n: unknown, winners: number[]) => {
    h.juego([...winners]);
    return true;
  },
}));
vi.mock("../protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, claveNombre: (g: string) => `game.${g}`, showGameCard: () => null }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: async () => true, marcarSellandoAhora: () => undefined }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined, piezaEnGrande: () => null }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => 0, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", acortarEspectador: async () => null, actualizarCorto: async () => ({ ok: false, motivo: "red" }), alAcortar: () => undefined, cortoGuardado: () => null, enlaceParaElQr: async (l: string) => ({ ahora: l, despues: Promise.resolve(null) }), ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const boton = (): HTMLButtonElement => $("btn-draw") as HTMLButtonElement;
/** La acción grande de la espera: lanzar o volver a probar. */
const accionDeLaEspera = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>(".espera .espera-accion");
const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, Math.max(0, ms)));

let quitar: () => void = () => undefined;

/**
 * La página como la deja `main.ts`, con un sello retomado cuya ronda nace en 5 a 9 segundos, y la espera en grande
 * abierta. Devuelve cuánto falta para que nazca, en milisegundos, a pedido.
 */
async function montar(): Promise<{ faltaParaNacer: () => number; ronda: number; t: (k: string) => string }> {
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  Element.prototype.scrollIntoView = () => undefined;
  const i18n = await import("../i18n");
  i18n.setLang("es");
  (await import("./participants")).bindParticipants();
  (await import("./ganadores")).montarGanadores();
  (await import("./turnos")).montarTurnos();
  const freeze = await import("./freeze");
  const { draw } = await import("./draw");
  const { roundTime, targetRound } = await import("../protocol/quicknet");
  // Lo mismo que hace `main.ts` con el botón y con el lanzamiento adelantado.
  boton().addEventListener("click", () => void draw());
  const adelantar = (): void => void draw({ adelantado: true });
  document.addEventListener("tinkazo:adelantar", adelantar);
  quitar = () => document.removeEventListener("tinkazo:adelantar", adelantar);
  const ahora = Math.floor(Date.now() / 1000);
  const round = targetRound(ahora, 6);
  freeze.resumeFrozen({ names: [...V.list], listHash: V.list_hash, sealedAt: ahora, prize: "Una pizza", round, numWinners: 1, id: "7" });
  $("btn-espera").click();
  await vi.waitFor(() => expect(document.querySelector(".espera")).not.toBeNull());
  return { faltaParaNacer: () => roundTime(round) * 1000 - Date.now(), ronda: round, t: i18n.t };
}

sinIntervalosSueltos();

beforeEach(() => {
  history.replaceState(null, "", "/");
  // jsdom no trae `matchMedia`: la espera lo usa para encajar en la pantalla.
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
  h.red = "mainnet";
  h.cobro = false;
  h.falta = false;
  h.aMano = false;
  h.gate.mockReset().mockResolvedValue(true);
  h.acceso.mockReset().mockResolvedValue({ que: "sigue" });
  h.juego.mockReset();
  h.verError.mockReset();
  h.drawOnChain.mockReset().mockReturnValue(new Promise(() => undefined));
  h.ronda = 0;
  h.noLlega = 0;
  h.internet = "bien";
  h.fetchRound.mockReset().mockImplementation(async (r: number) => {
    if (r === h.ronda && h.noLlega > 0) {
      h.noLlega--;
      throw new Error("relay 404");
    }
    return { round: V.quicknet.round, signature: V.quicknet.signature };
  });
});

afterEach(() => {
  vi.useRealTimers();
  quitar();
  // La espera se cierra, y con ella sus escuchas: no puede quedar escuchando los errores de la prueba siguiente.
  document.querySelector<HTMLButtonElement>(".espera [data-volver]")?.click();
  history.replaceState(null, "", "/");
});

describe("el sorteo adelantado en el modo Oficial: las preguntas van con la grabación", () => {
  it("el acceso que no contesta: el show sale igual cuando nace el número, sin pedir ninguna firma, y el sorteo queda por guardar", async () => {
    // El reintento solo de cada minuto queda esperando: con el reloj de mentira (que corre solo) no sale en otra prueba.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    h.cobro = true;
    h.acceso.mockResolvedValue({ que: "cerrado", motivo: "sin-respuesta" });
    const { t } = await montar();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), { timeout: 12000, interval: 50 });
    await vi.waitFor(() => expect($("grab-estado").dataset.grabacion).toBe("pendiente"), { timeout: 4000 });
    expect($("grab-estado").textContent).toBe(t("grabPendiente"));
    // Se le preguntó al portero sin abrir nada, y no se pidió ninguna firma.
    expect(h.acceso).toHaveBeenCalledWith(expect.objectContaining({ conPaso: false }));
    expect(h.drawOnChain).not.toHaveBeenCalled();
  }, 20000);

  it("sin acceso: el show sale igual, el paso no se abre solo y la grabación lo dice con Guardar el sorteo", async () => {
    h.cobro = true;
    h.acceso.mockResolvedValue({ que: "sin-acceso" });
    const { t } = await montar();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), { timeout: 12000, interval: 50 });
    // Con la sala mirando, una línea calma y nada más (issue 573): el motivo y el botón esperan a que termine.
    await vi.waitFor(() => expect($("grab-estado").dataset.grabacion).toBe("en-la-pagina"), { timeout: 4000 });
    expect(boton().textContent).not.toBe(t("grabReintentar"));
    expect(h.acceso).toHaveBeenCalledWith(expect.objectContaining({ conPaso: false }));
    // El show tapó la espera y terminó: la página dice el motivo, con Guardar el sorteo.
    document.querySelector(".espera")?.remove();
    await vi.waitFor(() => expect($("grab-estado").dataset.grabacion).toBe("error"), { timeout: 4000 });
    // La grabación falló apenas nació el número, y el último tic de la cuenta regresiva llega hasta 250 ms después: el
    // botón es de la grabación y no se lo apaga.
    await dormir(600);
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(t("grabReintentar"));
    expect(h.drawOnChain).not.toHaveBeenCalled();
  }, 20000);

  it("la cuenta sin activar: el show sale igual, el paso no se abre solo y no se pide la firma", async () => {
    h.falta = true;
    await montar();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), { timeout: 12000, interval: 50 });
    await vi.waitFor(() => expect($("grab-estado").dataset.grabacion).toBe("en-la-pagina"), { timeout: 4000 });
    // El show tapó la espera y terminó: recién ahí la página dice el motivo.
    document.querySelector(".espera")?.remove();
    await vi.waitFor(() => expect($("grab-estado").dataset.grabacion).toBe("error"), { timeout: 4000 });
    expect(h.gate).not.toHaveBeenCalled();
    expect(h.drawOnChain).not.toHaveBeenCalled();
  }, 20000);

  it("el número que tarda: la espera dice que sigue probando, sin botón, y el show sale solo cuando llega", async () => {
    h.red = "testnet";
    h.noLlega = 1;
    const { ronda, t } = await montar();
    h.ronda = ronda;
    await vi.waitFor(() => expect(document.querySelector(".espera .cortina-t")?.textContent).toBe(t("drandSigo")), { timeout: 12000, interval: 50 });
    // Nada que tocar: ni el botón de la espera ni el de la página.
    expect(accionDeLaEspera()).toBeNull();
    expect(boton().disabled).toBe(true);
    expect(h.juego).not.toHaveBeenCalled();
    // Lo vuelve a pedir solo y, cuando llega, el show sale con el mismo ganador.
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), { timeout: 12000, interval: 100 });
    expect(h.fetchRound.mock.calls.filter(([r]) => r === ronda)).toHaveLength(2);
  }, 30000);
});

describe("sin internet con la espera en grande", () => {
  it("la espera lo dice a los pocos segundos, sin botón, en lugar de Ya casi", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    h.red = "testnet";
    h.internet = "sin";
    h.fetchRound.mockReset().mockReturnValue(new Promise(() => undefined));
    const { t } = await montar();
    // Los pedidos no contestan: sin esto, los doce intentos dejaban Ya casi más de veinte segundos.
    await vi.waitFor(async () => {
      await vi.advanceTimersByTimeAsync(500);
      expect(document.querySelector(".espera .cortina-t")?.textContent).toBe(t("numeroSinInternetSolo"));
    }, { timeout: 15000, interval: 50 });
    // Son varios renglones en el lugar de uno: más chica, para que entre con el QR (`styles.css`).
    expect(document.querySelector(".espera > .espera-sigue > p.cortina-t.larga")).not.toBeNull();
    expect(accionDeLaEspera()).toBeNull();
    expect(h.juego).not.toHaveBeenCalled();
  }, 30000);
});

describe("el número que no llega en cinco minutos, con la espera en grande", () => {
  it("la espera ofrece Reintentar; al tocarlo vuelve a decir que sigue probando, y el show sale cuando llega", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    h.red = "testnet";
    h.noLlega = 100_000;
    const { ronda, t } = await montar();
    h.ronda = ronda;
    const linea = (): string | null | undefined => document.querySelector(".espera .cortina-t")?.textContent;
    await vi.waitFor(() => expect(linea()).toBe(t("drandSigo")), { timeout: 12000, interval: 50 });
    const { AVISO_DEL_NUMERO_MS } = await import("./draw");
    await vi.advanceTimersByTimeAsync(AVISO_DEL_NUMERO_MS + 1_000);
    expect(accionDeLaEspera()?.textContent).toBe(t("drawRetry"));
    expect(document.querySelector(".espera .espera-motivo")?.textContent).toBe(t("drandDown"));
    accionDeLaEspera()?.click();
    // Sin otro sorteo en marcha: la línea de que sigue probando, otra vez sin botón.
    expect(linea()).toBe(t("drandSigo"));
    expect(accionDeLaEspera()).toBeNull();
    expect(h.juego).not.toHaveBeenCalled();
    h.noLlega = 0;
    await vi.advanceTimersByTimeAsync(11_000);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), { timeout: 8000, interval: 50 });
  }, 30000);
});

describe("los otros caminos del lanzamiento adelantado", () => {
  it("con la cuenta de prueba el sorteo sale solo cuando nace el número, una sola vez, y el botón no lanza otro", async () => {
    h.red = "testnet";
    const { faltaParaNacer, ronda } = await montar();
    await dormir(faltaParaNacer() + 1000);
    expect(h.gate).not.toHaveBeenCalled();
    expect(h.acceso).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), { timeout: 3000 });
    // El sorteo pidió la ronda elegida una sola vez: el feed de números (issue #79) se detiene en la anterior.
    expect(h.fetchRound.mock.calls.filter(([r]) => r === ronda)).toHaveLength(1);
    expect(boton().disabled).toBe(true);
    boton().click();
    await dormir(200);
    expect(h.juego).toHaveBeenCalledTimes(1);
  }, 20000);

  it("con la billetera propia no se adelanta: cuando nace el número la espera ofrece lanzarlo, y el toque lo lanza", async () => {
    h.aMano = true;
    const { faltaParaNacer, ronda, t } = await montar();
    await dormir(faltaParaNacer() - 800);
    // La ronda elegida nadie la pidió antes de nacer: el feed pide las anteriores, la elegida es del sorteo.
    expect(h.fetchRound.mock.calls.filter(([r]) => r === ronda)).toHaveLength(0);
    expect(accionDeLaEspera()).toBeNull();
    await dormir(faltaParaNacer() + 700);
    expect(accionDeLaEspera()?.textContent).toBe(t("draw"));
    expect(boton().disabled).toBe(false);
    accionDeLaEspera()?.click();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), { timeout: 4000 });
  }, 20000);
});
