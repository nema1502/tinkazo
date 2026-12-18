// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La pregunta del acceso con el cobro por uso del modo Oficial (`draw.ts`). Desde el 13 de diciembre de 2026 (issue 482)
 * la hace la grabación y no el show: el show sale con el resultado calculado y, antes de pedir la firma del sorteo, el
 * portero tiene que decir que la cuenta tiene acceso. Sin respuesta, no se firma y el sorteo queda por guardar. Sin
 * acceso, el paso de la cuenta se abre recién cuando la persona toca Guardar el sorteo, nunca solo encima de la sala.
 * Sortear lo sellado no pide sorteos oficiales. Con Freighter o con la bandera apagada, como hoy y sin preguntarle nada
 * al portero.
 */

const URL = "https://pm.ejemplo";

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string };
};

const h = vi.hoisted(() => ({
  sortear: vi.fn(),
  paso: vi.fn(),
  juego: vi.fn(),
  billetera: { submitsItself: true, address: "GAAA" } as unknown,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet" } };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => h.billetera }));
vi.mock("./cuenta-lista-flujo", () => ({ faltaEnLaMemoria: () => false, cuentaListaParaGrabar: async () => true, abrirParaElError: (...a: unknown[]) => h.paso(...a) }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => undefined,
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
  sortearConReintentos: (...a: unknown[]) => h.sortear(...a),
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./red", () => ({ mostrarSinPatrocinio: async () => undefined }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => false, puedeCambiarDeModo: () => true }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: async () => ({ round: V.quicknet.round, signature: V.quicknet.signature }),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: () => undefined, pintarNotaDelJuego: () => undefined }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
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
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void) => {
    h.juego([...winners]);
    fin();
    return true;
  },
}));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");

const cupo = (oficial: unknown) => ({ prendido: true, rige: "portero", red: "mainnet", sellos: { usados: 1, max: 100, quedan: 0 }, sorteos: { usados: 1, max: 100, quedan: 99 }, liberaEn: Date.UTC(2026, 11, 1), ...(oficial === undefined ? {} : { oficial }) });

function portero(...respuestas: Array<unknown | "caido">) {
  let i = 0;
  const f = vi.fn(async () => {
    const r = respuestas[Math.min(i++, respuestas.length - 1)];
    if (r === "caido") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", f);
  return f;
}

async function prepararEstado(): Promise<void> {
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 1n } as never;
}

const grab = (): HTMLElement => document.getElementById("grab-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_ALTA", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", URL);
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  h.sortear.mockReset();
  h.sortear.mockResolvedValue({ ok: false, error: new Error("boom") });
  h.paso.mockReset();
  h.paso.mockResolvedValue(false);
  h.juego.mockReset();
  h.billetera = { submitsItself: true, address: "GAAA" };
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("la pregunta del acceso va con la grabación", () => {
  it("sin acceso, el show sale igual y no se pide la firma; el paso de la cuenta se abre recién al tocar Guardar el sorteo", async () => {
    portero(cupo({ acceso: false }));
    await prepararEstado();
    const { draw } = await import("./draw");
    const { t } = await import("../i18n");
    await draw();
    expect(h.juego).toHaveBeenCalledTimes(1);
    expect(h.sortear).not.toHaveBeenCalled();
    // Solo, el paso no se abre encima de la sala: se dice que la cuenta no tiene acceso, con Guardar el sorteo.
    expect(h.paso).not.toHaveBeenCalled();
    expect(grab().dataset.grabacion).toBe("error");
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(t("grabReintentar"));
    // El toque abre el paso; si la persona sale, tampoco se pide la firma.
    await draw();
    expect(h.paso).toHaveBeenCalledWith("sorteo", expect.anything());
    expect(h.sortear).not.toHaveBeenCalled();
  });

  it("si vuelve del paso con acceso, se guarda", async () => {
    h.paso.mockResolvedValue(true);
    // Sin acceso hasta que la persona pasa por el paso de la cuenta (donde usa su cupón).
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const r = h.paso.mock.calls.length > 0 ? cupo({ acceso: true, sorteos: { quedan: 0, proximoVence: null } }) : cupo({ acceso: false });
        return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
      }),
    );
    await prepararEstado();
    const { draw } = await import("./draw");
    await draw();
    expect(h.sortear).not.toHaveBeenCalled();
    await draw();
    expect(h.paso).toHaveBeenCalledTimes(1);
    expect(h.sortear).toHaveBeenCalledTimes(1);
  });

  it("sin respuesta del portero el show sale, no se pide la firma y el sorteo queda por guardar", async () => {
    // El reintento solo de cada minuto queda esperando: con el reloj de mentira no sale después de la prueba.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    portero("caido");
    await prepararEstado();
    const { draw } = await import("./draw");
    const { t } = await import("../i18n");
    await draw();
    expect(h.juego).toHaveBeenCalledTimes(1);
    expect(h.sortear).not.toHaveBeenCalled();
    expect(h.paso).not.toHaveBeenCalled();
    expect(grab().dataset.grabacion).toBe("pendiente");
    expect(grab().textContent).toBe(t("grabPendiente"));
  });

  it("con acceso y sin sorteos oficiales, se guarda: lo sellado no los gasta", async () => {
    portero(cupo({ acceso: true, sorteos: { quedan: 0, proximoVence: null } }));
    await prepararEstado();
    const { draw } = await import("./draw");
    await draw();
    expect(h.sortear).toHaveBeenCalledTimes(1);
  });

  it("con Freighter, o con la bandera apagada, se guarda sin preguntarle nada al portero", async () => {
    const f = portero(cupo({ acceso: false }));
    h.billetera = { kind: "external", address: "GAAA" };
    await prepararEstado();
    let { draw } = await import("./draw");
    await draw();
    expect(h.sortear).toHaveBeenCalledTimes(1);

    vi.resetModules();
    vi.stubEnv("VITE_ALTA", "");
    h.billetera = { submitsItself: true, address: "GAAA" };
    document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
    await prepararEstado();
    ({ draw } = await import("./draw"));
    await draw();
    expect(h.sortear).toHaveBeenCalledTimes(2);
    expect(f).not.toHaveBeenCalled();
  });

  it("un doble toque mientras se pregunta no lanza dos grabaciones, y el botón queda apagado mientras tanto", async () => {
    // El portero tarda (la wifi del evento): la respuesta llega cuando la prueba la suelta.
    let soltar: () => void = () => undefined;
    const lenta = new Promise<void>((r) => (soltar = r));
    const respuesta = cupo({ acceso: true, sorteos: { quedan: 3, proximoVence: null } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await lenta;
        return new Response(JSON.stringify(respuesta), { status: 200, headers: { "Content-Type": "application/json" } });
      }),
    );
    h.sortear.mockImplementation(async () => {
      // Mientras se graba de verdad, el primero sigue en vuelo: el segundo toque no puede pasar por al lado.
      await new Promise((r) => setTimeout(r, 20));
      return { ok: false, error: new Error("boom") };
    });
    await prepararEstado();
    const { draw } = await import("./draw");
    const primero = draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    expect(boton().disabled).toBe(true);
    const segundo = draw();
    soltar();
    await Promise.all([primero, segundo]);
    expect(h.sortear).toHaveBeenCalledTimes(1);
  });
});
