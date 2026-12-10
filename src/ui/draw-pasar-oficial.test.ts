// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El botón de pasar a Oficial en el resultado de un sorteo de Prueba (`showAgain`, en draw.ts).
 *
 * Sale solo cuando la red es Prueba, hay modo Oficial y el sorteo graba: no en el Ensayo, la demo ni el stand, y nunca en
 * Oficial. Es secundario: la acción principal sigue siendo la de siempre (Siguiente premio o compartir). No se ofrece
 * repetir el sorteo en Oficial, porque ya se conoce el ganador de Prueba.
 */

const h = vi.hoisted(() => ({
  red: "testnet" as "testnet" | "mainnet",
  sinGrabar: false,
  pasar: vi.fn(),
  juego: vi.fn(),
  fin: null as null | (() => void),
  fetchRound: vi.fn(),
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    network: {
      ...o.network,
      get name() {
        return h.red;
      },
      contractId: "CREAL",
    },
  };
});
vi.mock("../ensayo-modo", async (orig) => ({
  ...(await orig<typeof import("../ensayo-modo")>()),
  sinGrabar: () => h.sinGrabar,
}));
vi.mock("./modo-ui", () => ({ pasarAModo: (...a: unknown[]) => h.pasar(...a) }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => ({ winners: [0], txHash: "cd".repeat(32) }),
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
  sortearConReintentos: async (o: { intentar: () => Promise<unknown> }) => ({ ok: true, valor: await o.intentar(), yaEstaba: false }),
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: () => undefined }));
vi.mock("../campana/en-curso", async (orig) => ({
  ...(await orig<typeof import("../campana/en-curso")>()),
  esSorteoDeCampana: () => false,
}));
vi.mock("./campana-resultado-real", () => ({ alRevelarReal: () => undefined }));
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
vi.mock("../enlace-corto", () => ({
  acortar: async () => "",
  alAcortar: () => undefined,
  cortoGuardado: () => null,
  ponerLogoDeRuta: () => undefined,
  rutaDe: () => "",
}));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");

/** Un sorteo de Prueba sin sello en la cadena: el resultado sale del número y no graba, así la prueba no pide la red. */
async function sellarCon(numWinners = 1, prize = "Una pizza"): Promise<typeof import("../state")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: ["Ana", "Beto", "Carla"], listHash: "00".repeat(32), ts: 1, at: "", prize, round: 1, numWinners } as never;
  return state;
}

beforeEach(() => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  h.red = "testnet";
  h.sinGrabar = false;
  h.pasar.mockReset();
  h.juego.mockReset();
  h.fin = null;
  h.fetchRound.mockReset().mockResolvedValue({ round: 1, signature: "01".repeat(48) });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

const boton = (): HTMLElement => document.getElementById("btn-pasar-oficial") as HTMLElement;

describe("el botón de pasar a Oficial en el resultado", () => {
  it("un sorteo de Prueba lo lleva y no ofrece repetir en Oficial: al tocarlo llama a pasarAModo(\"mainnet\")", async () => {
    await sellarCon();
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("again-row")?.style.display).not.toBe("none"));
    expect(boton().style.display).toBe("");
    expect(boton().textContent).toBe(T.es.switchToLive);
    // La principal sigue siendo la de siempre: el siguiente premio.
    const acciones = document.getElementById("again-acciones") as HTMLElement;
    expect(acciones.firstElementChild?.id).toBe("btn-again-sin");
    expect((document.getElementById("btn-again-sin") as HTMLButtonElement).textContent).toContain("Siguiente premio");
    // No se ofrece repetir el sorteo en Oficial: el botón nuevo dice Pasar a Oficial, no Sortear de nuevo.
    expect(boton().textContent).not.toMatch(/repetir|de nuevo|again/i);
    boton().click();
    // El toque carga `modo-ui` con un import dinámico: se espera a que la promesa se resuelva y llame a `pasarAModo`.
    await vi.waitFor(() => expect(h.pasar).toHaveBeenCalledTimes(1));
    expect(h.pasar).toHaveBeenCalledWith("mainnet");
  });

  it("un sorteo en Oficial no lo lleva", async () => {
    h.red = "mainnet";
    await sellarCon();
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("again-row")?.style.display).not.toBe("none"));
    expect(boton().style.display).toBe("none");
  });

  it("no se ve en el Ensayo ni en la demo ni en el stand, que no graban", async () => {
    h.sinGrabar = true;
    await sellarCon();
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("again-row")?.style.display).not.toBe("none"));
    expect(boton().style.display).toBe("none");
  });

  it("cambia de idioma con la página", async () => {
    await sellarCon();
    const { draw } = await import("./draw");
    const { setLang } = await import("../i18n");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("again-row")?.style.display).not.toBe("none"));
    setLang("en");
    expect(boton().textContent).toBe(T.en.switchToLive);
    setLang("es");
    expect(boton().textContent).toBe(T.es.switchToLive);
  });
});
