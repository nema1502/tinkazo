// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La pregunta de la cuenta en modo Oficial (`draw.ts`, «Dejá tu cuenta lista»). Mira solo la memoria, sin red. Desde el
 * 13 de diciembre de 2026 (issue 482) la hace la grabación y no el show: el show sale con el resultado calculado aunque a
 * la cuenta le falte un paso. Si la memoria dice que falta activarla, no se pide la firma ni se abre el paso solo encima de
 * la sala: se dice, con Guardar el sorteo, y ese toque abre el paso. Si no dice nada, se graba como siempre. En Prueba la
 * pregunta ni se baja.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string };
};

const h = vi.hoisted(() => ({
  juego: vi.fn(),
  orden: [] as string[],
  sortear: vi.fn(),
  pide: vi.fn(),
  proteger: vi.fn(),
  contar: vi.fn(),
  red: "mainnet" as "mainnet" | "testnet",
  falta: false,
  gate: vi.fn(),
  cargoFlujo: false,
  /** El flujo del paso no baja: la importación se rechaza, como con el wifi de un evento cortado. */
  flujoRoto: false,
}));

const recuperacion = () => new Error("SDK_WALLET_RECOVERY_REQUIRED");

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
/**
 * El flujo del paso. Un solo simulacro para todo el archivo: la descarga fallida no se arma con `vi.doMock`, porque eso
 * solo deja el cambio en una cola que aplica la próxima descarga de cualquier módulo. Si otra importación suelta se lleva
 * esa cola y todavía no terminó de registrarla, la importación del caso ve el simulacro viejo (la falla de a ratos, solo
 * con la máquina cargada). Acá lo decide `h.flujoRoto`, leído en el momento. Al resolver `await import()` el motor lee
 * `then` del módulo: ahí se anota que se bajó (en cada importación, no solo la primera) y, si el flujo está roto, se
 * lanza y la importación se rechaza igual que una descarga cortada.
 */
vi.mock("./cuenta-lista-flujo", () => ({
  get then() {
    h.cargoFlujo = true;
    if (h.flujoRoto) throw new TypeError("Failed to fetch dynamically imported module");
    return undefined;
  },
  faltaEnLaMemoria: () => h.falta,
  cuentaListaParaGrabar: (...a: unknown[]) => h.gate(...a),
}));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => undefined,
  escribirError: async (status: HTMLElement, e: unknown) => {
    h.orden.push("escribirError");
    status.textContent = (e as Error).message;
  },
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: (id: string, paso: string) => {
    const host = document.getElementById(id);
    if (host) host.textContent = paso;
  },
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: (...a: unknown[]) => h.sortear(...a),
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: async () => ({ round: V.quicknet.round, signature: V.quicknet.signature }),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: (...a: unknown[]) => h.pide(...a), protegerLaCuenta: (...a: unknown[]) => h.proteger(...a) }));
vi.mock("../contar", () => ({ contar: (...a: unknown[]) => h.contar(...a), contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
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

async function prepararEstado(): Promise<void> {
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 1n } as never;
}

const grab = (): HTMLElement => document.getElementById("grab-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;

beforeEach(() => {
  vi.resetModules();
  h.orden = [];
  h.sortear.mockReset();
  h.pide.mockReset();
  h.proteger.mockReset();
  h.contar.mockReset();
  h.red = "mainnet";
  h.falta = false;
  h.cargoFlujo = false;
  h.flujoRoto = false;
  h.gate.mockReset();
  h.juego.mockReset();
  h.sortear.mockResolvedValue({ ok: false, error: new Error("boom") });
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  h.pide.mockImplementation(async (e: unknown) => e instanceof Error && /RECOVERY_REQUIRED/.test(e.message));
});


describe("la pregunta de la cuenta va con la grabación", () => {
  it("si la memoria no dice que falte algo, se graba sin abrir nada", async () => {
    await prepararEstado();
    const { draw } = await import("./draw");
    await draw();
    expect(h.gate).not.toHaveBeenCalled();
    expect(h.sortear).toHaveBeenCalledTimes(1);
  });

  it("si falta activar la cuenta, el show sale igual, y la grabación no pide la firma ni abre el paso sola", async () => {
    h.falta = true;
    h.gate.mockResolvedValue(false);
    await prepararEstado();
    const { draw } = await import("./draw");
    const { t } = await import("../i18n");
    await draw();
    expect(h.juego).toHaveBeenCalledTimes(1);
    expect(h.gate).not.toHaveBeenCalled();
    expect(h.sortear).not.toHaveBeenCalled();
    // Lo dice, con Guardar el sorteo para seguir.
    expect(grab().dataset.grabacion).toBe("error");
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(t("grabReintentar"));
  });

  it("al tocar Guardar el sorteo se abre el paso; si la persona sale, no se pide la firma", async () => {
    h.falta = true;
    h.gate.mockResolvedValue(false);
    await prepararEstado();
    const { draw } = await import("./draw");
    await draw();
    await draw();
    expect(h.gate).toHaveBeenCalledTimes(1);
    expect(h.gate.mock.calls[0]?.[0]).toBe("sorteo");
    expect(h.sortear).not.toHaveBeenCalled();
  });

  it("si la deja lista, se graba", async () => {
    h.falta = true;
    h.gate.mockResolvedValue(true);
    await prepararEstado();
    const { draw } = await import("./draw");
    await draw();
    await draw();
    expect(h.sortear).toHaveBeenCalledTimes(1);
  });

  it("en Prueba la pregunta ni se baja", async () => {
    h.red = "testnet";
    h.falta = true;
    await prepararEstado();
    const { draw } = await import("./draw");
    await draw();
    expect(h.cargoFlujo).toBe(false);
    expect(h.sortear).toHaveBeenCalledTimes(1);
  });

  it("si el flujo del paso no se pudo bajar, el sorteo sellado se graba igual: no queda sin guardar hasta recargar", async () => {
    h.flujoRoto = true;
    h.falta = true;
    await prepararEstado();
    const { draw } = await import("./draw");
    await draw();
    expect(h.cargoFlujo).toBe(true);
    expect(h.gate).not.toHaveBeenCalled();
    expect(h.sortear).toHaveBeenCalledTimes(1);
  });
});
