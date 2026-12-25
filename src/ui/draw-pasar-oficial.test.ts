// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El botón de pasar a Oficial en el resultado de un sorteo de Prueba (`showAgain`, en draw.ts).
 *
 * Sale solo cuando la red es Prueba, hay modo Oficial, el sorteo graba y terminó del todo: no en el Ensayo, la demo ni el
 * stand, no en Oficial, no en un Amigo secreto y no mientras quedan lugares sellados por mostrar (cambiar de modo recarga
 * la página y los pierde). El toque no recarga de una: pide confirmar en la misma fila, con Quedarme. Es secundario: la
 * acción principal sigue siendo la de siempre. No se ofrece repetir el sorteo en Oficial, porque ya se conoce el ganador.
 */

const h = vi.hoisted(() => ({
  red: "testnet" as "testnet" | "mainnet",
  sinGrabar: false,
  pasar: vi.fn(),
  puede: true,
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
vi.mock("./modo-ui", () => ({
  pasarAModo: (...a: unknown[]) => h.pasar(...a),
  puedeCambiarDeModo: () => h.puede,
}));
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
  h.puede = true;
  h.juego.mockReset();
  h.fin = null;
  h.fetchRound.mockReset().mockResolvedValue({ round: 1, signature: "01".repeat(48) });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

const boton = (): HTMLElement => document.getElementById("btn-pasar-oficial") as HTMLElement;
const confirma = (): HTMLElement => document.getElementById("pasar-oficial-confirma") as HTMLElement;
const ir = (): HTMLButtonElement => document.getElementById("pasar-oficial-confirma-ir") as HTMLButtonElement;
const quedar = (): HTMLButtonElement => document.getElementById("pasar-oficial-confirma-quedar") as HTMLButtonElement;

/** Corre el sorteo hasta el resultado, con `fin` del juego, y espera a que aparezca la fila de lo que sigue. */
async function terminar(numWinners = 1, prize = "Una pizza"): Promise<void> {
  await sellarCon(numWinners, prize);
  const { draw } = await import("./draw");
  await draw();
  await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
  h.fin?.();
  await vi.waitFor(() => expect(document.getElementById("again-row")?.style.display).not.toBe("none"));
}

describe("el botón de pasar a Oficial en el resultado", () => {
  it("un sorteo de Prueba terminado lo lleva, secundario, y no ofrece repetir en Oficial", async () => {
    await terminar();
    expect(boton().style.display).toBe("");
    // Una palabra en Más (el resultado con Más abierto no pasa de 25, docs/ux.md), y entero en la ayuda.
    expect(boton().textContent).toBe(T.es.switchToLiveCorto);
    expect(boton().textContent).toBe("Oficial");
    expect(boton().title).toBe(T.es.switchToLive);
    // El lector de pantalla oye la frase entera, como en el botón hermano de la ficha.
    expect(boton().getAttribute("aria-label")).toBe(T.es.switchToLive);
    expect(boton().className).toBe("ghost");
    // Salió el único lugar: la principal es Otro sorteo, y Compartir va al lado.
    const acciones = document.getElementById("again-acciones") as HTMLElement;
    expect(acciones.firstElementChild?.id).toBe("btn-again-sin");
    expect(document.getElementById("btn-proof")?.className).toBe("ghost");
    expect(document.getElementById("btn-again-sin")?.className).toBe("primary otro-sorteo");
    expect(document.getElementById("btn-again-sin")?.textContent).toBe("Otro sorteo");
    expect(boton().textContent).not.toMatch(/repetir|de nuevo|again/i);
  });

  it("el toque no recarga: confirma en la misma fila, con el foco en Quedarme", async () => {
    await terminar();
    boton().click();
    expect(h.pasar).not.toHaveBeenCalled();
    expect(confirma().hidden).toBe(false);
    expect(confirma().parentElement?.id).toBe("again-acciones");
    expect(boton().style.display).toBe("none");
    expect(confirma().querySelector("p")?.textContent).toBe(T.es.switchToLiveConfirma);
    expect(confirma().getAttribute("role")).toBe("group");
    expect(document.getElementById(confirma().getAttribute("aria-labelledby") ?? "")?.textContent).toBe(T.es.switchToLiveConfirma);
    expect(ir().textContent).toBe(T.es.switchToLive);
    expect(quedar().textContent).toBe(T.es.switchToLiveQuedar);
    expect(document.activeElement).toBe(quedar());
  });

  it("Quedarme no recarga: cierra la línea y el foco vuelve al botón", async () => {
    await terminar();
    boton().click();
    quedar().click();
    expect(h.pasar).not.toHaveBeenCalled();
    expect(confirma().hidden).toBe(true);
    expect(boton().style.display).toBe("");
    expect(document.activeElement).toBe(boton());
  });

  it("Escape también se queda", async () => {
    await terminar();
    boton().click();
    quedar().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(h.pasar).not.toHaveBeenCalled();
    expect(confirma().hidden).toBe(true);
    expect(document.activeElement).toBe(boton());
  });

  it("confirmar llama a pasarAModo(\"mainnet\") una sola vez", async () => {
    h.pasar.mockReturnValue(true);
    await terminar();
    boton().click();
    ir().click();
    await vi.waitFor(() => expect(h.pasar).toHaveBeenCalledTimes(1));
    expect(h.pasar).toHaveBeenCalledWith("mainnet");
  });

  it("un toque doble en confirmar llama a pasarAModo una sola vez y apaga los botones", async () => {
    h.pasar.mockReturnValue(true);
    await terminar();
    boton().click();
    ir().click();
    ir().click();
    ir().dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect(h.pasar).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(h.pasar).toHaveBeenCalledTimes(1);
    expect(ir().disabled).toBe(true);
    expect((boton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("si el cambio no se hizo, los botones vuelven a andar para un nuevo intento", async () => {
    h.pasar.mockReturnValue(false);
    h.puede = true;
    await terminar();
    boton().click();
    ir().click();
    await vi.waitFor(() => expect(confirma().querySelector("p")?.textContent).toBe(T.es.modeSwitchFail));
    expect(ir().disabled).toBe(false);
    expect(quedar().disabled).toBe(false);
  });

  it("si la guarda frena el cambio, la línea dice por qué y no queda muda", async () => {
    h.pasar.mockReturnValue(false);
    h.puede = false;
    await terminar();
    boton().click();
    ir().click();
    await vi.waitFor(() => expect(confirma().querySelector("p")?.textContent).toBe(T.es.modeSwitchBlocked));
    expect(confirma().hidden).toBe(false);
    // No hay nada más que confirmar: queda solo la salida.
    expect(ir().style.display).toBe("none");
    expect(quedar().textContent).toBe(T.es.switchToLiveEntendido);
    expect(document.activeElement).toBe(quedar());
    quedar().click();
    expect(confirma().hidden).toBe(true);
    expect(boton().style.display).toBe("");
  });

  it("si el cambio falla con la guarda abierta, lo dice", async () => {
    h.pasar.mockReturnValue(false);
    h.puede = true;
    await terminar();
    boton().click();
    ir().click();
    await vi.waitFor(() => expect(confirma().querySelector("p")?.textContent).toBe(T.es.modeSwitchFail));
  });

  it("un Amigo secreto no lo lleva: de esa fila queda solo Usar otra lista", async () => {
    // El Amigo secreto no pasa por un juego: el resultado sale directo del número.
    const names = ["Ana", "Beto", "Carla"];
    const winners = [1, 2, 0];
    const beacon = { round: 7, randomness: "00".repeat(32), signature: "00" };
    const { app } = await import("../state");
    app.drawn = { winners, beacon } as never;
    app.frozen = { names, listHash: "00".repeat(32), ts: 1, at: "", prize: "Amigo secreto", round: 1, raffleId: 5n } as never;
    const { reveal } = await import("./draw");
    reveal(names, winners, beacon, "00".repeat(32));
    await vi.waitFor(() => expect(document.getElementById("again-row")?.style.display).not.toBe("none"));
    expect(document.getElementById("btn-again-sin")?.style.display).toBe("none");
    expect(document.getElementById("btn-again-sin")?.hasAttribute("data-fuera")).toBe(true);
    expect(boton().style.display).toBe("none");
    expect(document.getElementById(confirma()?.id ?? "x")?.hidden ?? true).toBe(true);
  });

  it("con lugares sellados por mostrar no lo lleva: recargar tira los ganadores que la sala no vio", async () => {
    await terminar(2);
    const { app } = await import("../state");
    expect(app.drawn?.winners.length).toBe(2);
    expect(app.drawn?.revelados).toBe(1);
    expect(boton().style.display).toBe("none");
    expect(document.getElementById("btn-again-sin")?.textContent).toBe(T.es.againLugarBoton);
  });

  it("un sorteo en Oficial no lo lleva", async () => {
    h.red = "mainnet";
    await terminar();
    expect(boton().style.display).toBe("none");
  });

  it("no se ve en el Ensayo ni en la demo ni en el stand, que no graban", async () => {
    h.sinGrabar = true;
    await terminar();
    expect(boton().style.display).toBe("none");
  });

  it("cambia de idioma con la página, también con la pregunta abierta", async () => {
    await terminar();
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(boton().textContent).toBe(T.en.switchToLiveCorto);
    expect(boton().title).toBe(T.en.switchToLive);
    expect(boton().getAttribute("aria-label")).toBe(T.en.switchToLive);
    boton().click();
    expect(confirma().querySelector("p")?.textContent).toBe(T.en.switchToLiveConfirma);
    expect(quedar().textContent).toBe(T.en.switchToLiveQuedar);
    setLang("es");
    expect(confirma().querySelector("p")?.textContent).toBe(T.es.switchToLiveConfirma);
    expect(confirma().hidden).toBe(false);
  });
});
