// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La cortina del show y la línea de arriba de la tarjeta del juego mientras llega el número (`draw.ts` y `gamecard.ts`,
 * #626). Sin pedir una versión de la espera, Ya casi con los tres puntos de siempre, letra por letra. Con una versión, la
 * misma frase y su animación en el remate, en lugar de los puntos.
 */

const h = vi.hoisted(() => ({ fetchRound: vi.fn() }));

vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => ({ winners: [0], randomness: "00" }),
  escribirError: async () => undefined,
  existenciaDelSorteo: async () => null,
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("./freeze", () => ({
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./wallet-ui", () => ({ currentSession: () => null }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => false }));
// El show sin WebGL (`games/mundo/`): acá se mira lo de antes, así que no monta nada.
vi.mock("../games/mundo", () => ({ mundoShow: async () => undefined }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => 0, sonidoDelJuego: () => "" }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  h.fetchRound.mockReset();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  document.body.innerHTML =
    '<button id="btn-draw"></button><div id="draw-status"></div><div id="sec-draw"></div>' +
    '<div id="seed-label"></div><input id="nw" type="number" value="1">';
});

afterEach(() => {
  // La tarjeta de mentira de `sinTarjeta` es solo de ese caso.
  vi.doUnmock("./gamecard");
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

/**
 * Frena el número hasta que la cortina esté visible; después deja que el sorteo llegue a la tarjeta. `sinTarjeta`: la
 * tarjeta no sale (como si no hubiera dónde mostrarla), y entonces sí la cortina. `precargada`: los dibujos de la espera
 * ya llegaron antes de tocar Sortear, como pasa al abrir la herramienta o al sellar (`precargarEsperaViva`).
 */
async function presentacion(orden: boolean, sinTarjeta = false, search = "", precargada = true): Promise<{ cortina: string; cortinaHtml: string; graba: string; antes: HTMLElement | null; tarjeta: HTMLElement | null }> {
  history.replaceState(null, "", `/${search}`);
  if (sinTarjeta) vi.doMock("./gamecard", async (orig) => ({ ...(await orig<typeof import("./gamecard")>()), showGameCard: () => null }));
  const { app } = await import("../state");
  app.game = "race";
  app.drawn = null;
  app.frozen = {
    names: ["Ana", "Beto", "Cami"],
    listHash: "00".repeat(32),
    ts: 1,
    at: "",
    prize: orden ? "Turnos" : "Termo",
    round: 1,
  };
  (document.getElementById("nw") as HTMLInputElement).value = orden ? "3" : "1";
  let publicar: (firma: { signature: string }) => void = () => undefined;
  h.fetchRound.mockReturnValue(new Promise<{ signature: string }>((resolve) => (publicar = resolve)));
  if (precargada) await (await import("./espera-viva/index")).precargarEsperaViva();
  const { draw } = await import("./draw");
  const sorteando = draw();
  await vi.advanceTimersByTimeAsync(350);
  const cortina = document.querySelector<HTMLElement>(".cortina")?.textContent ?? "";
  // Lo de abajo de Ya casi en la cortina y en la tarjeta. Si los dibujos llegan con la cortina abierta, no la cambian.
  await (await import("./espera-viva/index")).cargarEsperaViva();
  const cortinaHtml = document.querySelector<HTMLElement>(".cortina")?.innerHTML ?? "";
  const graba = document.querySelector<HTMLElement>(".gc-graba")?.innerHTML ?? "";
  // La tarjeta que la sala lee mientras llega el número.
  const antes = document.querySelector<HTMLElement>(".game-card");
  publicar({ signature: "01".repeat(48) });
  await sorteando;
  return { cortina, cortinaHtml, graba, antes, tarjeta: document.querySelector<HTMLElement>(".game-card") };
}

const LOS_TRES_PUNTOS = `<span class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></span>`;

describe("la cortina y la tarjeta mientras llega el número", () => {
  it("sin pedir una versión, la cortina es la de siempre", async () => {
    const { cortinaHtml } = await presentacion(false, true, "?lang=es");
    expect(cortinaHtml).toBe(`<p class="kicker">${T.es.cortinaSe}</p><h2>Termo</h2><p class="cortina-t">${T.es.cortinaNumero}</p>${LOS_TRES_PUNTOS}`);
  });

  it("sin pedir una versión, la línea de la tarjeta es la de siempre", async () => {
    const { graba } = await presentacion(false, false, "?lang=es");
    expect(graba).toBe(`<span>${T.es.cortinaNumero}</span>${LOS_TRES_PUNTOS}`);
  });

  it("con ?espera=tejido, la cortina lleva el aguayo en su remate en lugar de los puntos", async () => {
    const { cortina, cortinaHtml } = await presentacion(false, true, "?lang=es&espera=tejido");
    expect(cortina).toContain(T.es.cortinaNumero);
    const caja = document.createElement("div");
    caja.innerHTML = cortinaHtml;
    const anim = caja.querySelector<HTMLElement>(".espera-viva");
    expect(anim?.dataset.version).toBe("tejido");
    expect(anim?.dataset.fase).toBe("casi");
    expect(anim?.getAttribute("aria-hidden")).toBe("true");
    expect(anim?.querySelector(".ea-telar")).not.toBeNull();
    expect(caja.querySelector(".cortina-puntos")).toBeNull();
  });

  it("con ?espera=llama, la tarjeta lleva la llama en lugar de los puntos, y la frase sigue para el lector", async () => {
    const { graba } = await presentacion(false, false, "?lang=es&espera=llama");
    const caja = document.createElement("div");
    caja.innerHTML = graba;
    expect(caja.textContent).toBe(T.es.cortinaNumero);
    expect(caja.querySelector<HTMLElement>(".espera-viva")?.dataset.version).toBe("llama");
    expect(caja.querySelector(".cortina-puntos")).toBeNull();
  });

  it("si los dibujos todavía no llegaron al tocar Sortear, la cortina lleva los tres puntos de siempre, sin hueco ni salto", async () => {
    const { cortinaHtml } = await presentacion(false, true, "?lang=es&espera=senal", false);
    expect(cortinaHtml).toBe(`<p class="kicker">${T.es.cortinaSe}</p><h2>Termo</h2><p class="cortina-t">${T.es.cortinaNumero}</p>${LOS_TRES_PUNTOS}`);
  });
});
