// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Guardia, LA_UNICA_EXCEPCION, SHOW_DEL_SORTEO, abrirGuardia, apretarLasTeclasDelPresentador, comprobarElMomento } from "./ayuda-de-pruebas-momento";

/**
 * El momento del sorteo no se interrumpe (`docs/ux.md`, principio 9), y su única excepción (issue #714): las teclas del control de
 * presentación tocan Siguiente premio solo con el resultado quieto, a la vista y con lugares de este resultado por mostrar, y
 * recién dos segundos después de que el cartel queda quieto. En cualquier otro momento del sorteo no hacen nada.
 *
 * Corre de verdad el sorteo (`draw.ts`), Siguiente premio, el resultado en grande (`pantalla.ts`) y las teclas
 * (`teclas-de-presentacion.ts`), con la página de verdad (`index.html`). De mentira: el número de la ronda, la red de Stellar, el
 * juego (muestra el estadio y termina cuando la prueba lo dice) y el reloj de las teclas, que pasa cuando la prueba lo dice.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};

const h = vi.hoisted(() => ({
  drawOnChain: vi.fn(),
  ronda: vi.fn(),
  juego: vi.fn(),
  fin: null as null | (() => void),
  reloj: { t: 0 },
}));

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
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.ronda(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: (en: boolean) => void document.body.toggleAttribute("data-show", en), pintarNotaDelJuego: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA", aMano: false }) }));
vi.mock("./qr", () => ({ pintarQr: async () => true, pintarQrDelComprobante: async () => true }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined, piezaParaLaSala: () => null, piezaEnGrande: () => null, hechoConTinkazo: () => document.createElement("span") }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
// El juego muestra el estadio, como el de verdad, y lo esconde al terminar.
vi.mock("../games/pixi", () => ({
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void) => {
    h.juego([...winners]);
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    h.fin = () => {
      estadio.style.display = "none";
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

const PAGINA = readFileSync(join(process.cwd(), "index.html"), "utf8");
const TX = "cd".repeat(32);
/** Tres lugares con un solo premio: la sala los ve de a uno, con Siguiente premio entre uno y otro. */
const TRES = V.cases.find((c) => c.k === 3)?.winners ?? [];
const QUIETO = LA_UNICA_EXCEPCION.quietoMs;

/** Una vuelta para que la página anote lo que cambió (los observadores avisan aparte), con el reloj de ese momento. */
const vuelta = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Pasa el reloj y aprieta las dos teclas donde está el foco. */
async function apretarA(t: number): Promise<string[]> {
  await vuelta();
  h.reloj.t = t;
  return apretarLasTeclasDelPresentador();
}

/** La guardia del momento, abierta solo mientras se aprietan las teclas: lo que aparezca en ese rato es de ellas. */
const guardiaDeLasTeclas = (): Guardia => (abierta = abrirGuardia({ parteDelShow: SHOW_DEL_SORTEO, grande: ".pantalla" }));

/** Lo que tiene que pasar en cada momento que no es la excepción: las teclas no tocan nada ni abren nada, aunque pase mucho tiempo. */
async function nadaAhora(momento: string): Promise<void> {
  const guardia = guardiaDeLasTeclas();
  const juegos = h.juego.mock.calls.length;
  for (const mas of [0, QUIETO - 1, QUIETO, QUIETO * 30]) {
    const desde = h.reloj.t;
    expect(await apretarA(desde + mas), `${momento}, ${mas} ms después`).toEqual([]);
    h.reloj.t = desde;
  }
  for (let i = 0; i < 5; i++) await vuelta();
  expect(h.juego.mock.calls.length, momento).toBe(juegos);
  comprobarElMomento(`las teclas del control de presentación: ${momento}`, guardia.soltar());
  abierta = null;
}

/** Con el cartel recién puesto: las teclas no hacen nada desde ahora hasta `hasta`, el último instante antes de los dos segundos. */
async function nadaAhoraHasta(hasta: number, momento: string): Promise<void> {
  const guardia = guardiaDeLasTeclas();
  const desde = h.reloj.t;
  const juegos = h.juego.mock.calls.length;
  for (const t of [desde, desde + 1, Math.floor((desde + hasta) / 2), hasta]) {
    expect(await apretarA(t), `${momento}, a ${t - desde} ms`).toEqual([]);
    h.reloj.t = desde;
  }
  expect(h.juego.mock.calls.length, momento).toBe(juegos);
  comprobarElMomento(`las teclas del control de presentación: ${momento}`, guardia.soltar());
  abierta = null;
}

/** Si el elemento se dibuja según su estilo: lo que jsdom puede saber sin dibujar. */
function seDibuja(el: Element): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && e.hidden) return false;
    if (getComputedStyle(e).display === "none") return false;
  }
  return el.isConnected;
}

/** Un sello de tres lugares, confirmado. Con `enGrande`, la espera en grande abierta: el resultado sale en grande. */
async function sellado(enGrande: boolean): Promise<typeof import("./draw")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 3, raffleId: 7n } as never;
  if (enGrande) {
    const espera = document.createElement("div");
    espera.className = "espera";
    espera.setAttribute("role", "dialog");
    espera.setAttribute("aria-modal", "true");
    document.body.appendChild(espera);
  }
  const d = await import("./draw");
  document.getElementById("btn-draw")?.addEventListener("click", () => void d.draw());
  document.getElementById("btn-again-sin")?.addEventListener("click", () => d.siguientePremio());
  return d;
}

/** Lo que la hoja de juegos esconde en la herramienta por momentos: es una línea de `src/ficha.css`, y una prueba la compara. */
const HOJA_DE_JUEGOS_ESCONDE_EL_RESULTADO = 'body[data-vista="app"].eligiendo-juego main #sec-draw { display: none !important; }';

let abierta: Guardia | null = null;
let quitarTeclas: () => void = () => undefined;

/** El show que está corriendo termina: quien gana, en el resultado (y en grande, si salió de ahí). */
async function terminaElShow(enGrande: boolean, vistos: number): Promise<void> {
  h.fin?.();
  await vi.waitFor(() => expect(document.getElementById("winner-box")?.style.display).toBe("block"));
  if (enGrande) await vi.waitFor(() => expect(document.querySelector(".pantalla")).not.toBeNull());
  const { app } = await import("../state");
  await vi.waitFor(() => expect(app.drawn?.revelados ?? 1).toBe(vistos));
  // Que se asiente lo que el resultado pinta en la vuelta siguiente, con el reloj quieto.
  for (let i = 0; i < 5; i++) await vuelta();
}

beforeEach(async () => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  localStorage.clear();
  h.drawOnChain.mockReset();
  h.drawOnChain.mockResolvedValue({ winners: TRES, randomness: V.quicknet.randomness, txHash: TX });
  h.ronda.mockReset();
  h.ronda.mockResolvedValue({ round: V.quicknet.round, signature: V.quicknet.signature });
  h.juego.mockReset();
  h.fin = null;
  h.reloj.t = 1_000;
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  Element.prototype.scrollIntoView = () => undefined;
  // jsdom no dibuja: todo lo que se ve cae dentro de la pantalla. Lo escondido lo descartan las teclas por su estilo.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ x: 10, y: 10, top: 10, left: 10, width: 200, height: 40, bottom: 50, right: 210, toJSON: () => ({}) }) as DOMRect,
  );
  // Y sin dibujar no sabe qué tiene lugar en la página: lo que se dibuja según su estilo lo tiene (la pantalla grande arma su
  // Siguiente premio solo si el de la página lo tiene).
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function (this: HTMLElement) {
    return seDibuja(this) ? document.body : null;
  });
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
  const m = await import("./teclas-de-presentacion");
  quitarTeclas = m.escucharTeclasDePresentacion({ ahora: () => h.reloj.t });
});

afterEach(() => {
  abierta?.soltar();
  abierta = null;
  quitarTeclas();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.querySelectorAll(".pantalla, .espera").forEach((e) => e.remove());
  document.body.removeAttribute("data-show");
});

describe("las teclas del control de presentación en cada momento del sorteo", () => {
  /** F5 y Mayús + F5, los dos que puede mandar el control: si frenan la recarga. Ctrl + R nunca se toca. */
  const comprobarF5 = (frena: boolean, momento: string): void => {
    const apretar = (o: KeyboardEventInit): boolean => !(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...o }));
    expect([apretar({ key: "F5" }), apretar({ key: "F5", shiftKey: true }), apretar({ key: "r", ctrlKey: true })], momento).toEqual([frena, frena, false]);
  };

  it("F5 frena la recarga desde el toque de Sellar hasta cerrar el resultado en grande, y antes y después no", async () => {
    const { marcarTocoSellar } = await import("./logo-a-tiempo"), { marcarSellandoAhora } = await import("./sellando"), { marcarToqueQueEspera } = await import("./toque-que-espera");
    comprobarF5(false, "sin nada en camino");
    marcarToqueQueEspera(Date.now() + 5_000);
    comprobarF5(true, "el toque espera la llave");
    marcarToqueQueEspera(null);
    marcarTocoSellar(true);
    comprobarF5(true, "Sellar recién tocado");
    marcarSellandoAhora(true);
    marcarTocoSellar(false);
    comprobarF5(true, "el sello va a la red");
    marcarSellandoAhora(false);
    comprobarF5(false, "el sello no salió");
    const { draw } = await sellado(false);
    comprobarF5(true, "sellado y esperando");
    const espera = document.createElement("div");
    espera.className = "espera";
    document.body.appendChild(espera);
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    espera.remove();
    comprobarF5(true, "el juego");
    await terminaElShow(true, 1);
    comprobarF5(true, "el resultado en grande");
    document.querySelector(".pantalla")!.remove();
    comprobarF5(false, "el resultado cerrado");
  });

  it("F5 también frena con un código agrandado encima de la espera", async () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    };
    await sellado(true);
    const { abrirEnGrande } = await import("./qr-grande"), chico = document.createElement("img");
    document.body.append(chico);
    abrirEnGrande({ desde: chico, para: "lista", dibujo: chico, enlace: "https://tinkazo.app/lista#x" });
    const grande = document.querySelector<HTMLDialogElement>("dialog.qr-grande");
    try {
      expect(grande?.contains(document.activeElement)).toBe(true);
      comprobarF5(true, "el código en grande");
    } finally {
      grande?.close();
      chico.remove();
    }
  });

  it("con algo colgado a la vista y ningún sorteo detrás, F5 recarga", async () => {
    const { app } = await import("../state");
    app.frozen = app.drawn = null;
    const estadio = document.getElementById("stadium") as HTMLElement, cortina = document.createElement("div");
    cortina.className = "cortina";
    document.body.append(cortina);
    estadio.style.display = "block";
    comprobarF5(false, "la cortina y el estadio, sin sello");
    // El juego ya terminó y el estadio no se fue.
    await sellado(false);
    app.drawn = { beacon: { round: 1 }, winners: TRES } as never;
    comprobarF5(false, "el estadio colgado, con el sorteo hecho");
    cortina.remove();
  });

  it("desde la espera en grande: nada hasta el resultado en grande quieto, y ahí un premio por pulsación", async () => {
    const { draw } = await sellado(true);
    await nadaAhora("sellado y esperando, con la espera en grande");
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    document.querySelector(".espera")?.remove();
    await nadaAhora("el primer show");

    // El primer lugar, en grande. Recién a los dos segundos de quieto.
    await terminaElShow(true, 1);
    const quieto = h.reloj.t;
    await nadaAhoraHasta(quieto + QUIETO - 1, "el resultado en grande recién puesto");
    // La flecha toca el Siguiente premio de la pantalla grande, que toca el de la página. Avance de página, en la misma vuelta,
    // no salta otro premio: una pulsación es un premio. Lo que sigue es el show del premio que sigue, y nada más aparece.
    const guardia = guardiaDeLasTeclas();
    const tocado = await apretarA(quieto + QUIETO);
    expect(tocado.filter((x) => x.startsWith("clic"))).toEqual([expect.stringMatching(/pantalla-sig/), expect.stringMatching(/btn-again-sin/)]);
    expect(tocado.filter((x) => !x.startsWith("clic"))).toEqual(["ArrowRight usada"]);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(document.querySelector(".pantalla")).toBeNull();
    comprobarElMomento("las teclas del control de presentación pasan al segundo lugar, en grande", guardia.soltar());
    await nadaAhora("el segundo show");

    // El segundo lugar, otra vez en grande.
    await terminaElShow(true, 2);
    const quieto2 = h.reloj.t;
    await nadaAhoraHasta(quieto2 + QUIETO - 1, "el segundo lugar en grande recién puesto");
    expect(await apretarA(quieto2 + QUIETO)).toContain("ArrowRight usada");
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    await nadaAhora("el tercer show");

    // El último lugar: ya no hay Siguiente premio, y las teclas no tocan Otro sorteo ni Compartir.
    await terminaElShow(true, 3);
    await nadaAhora("el último lugar en grande");
    expect(document.querySelector(".pantalla")).not.toBeNull();
    document.querySelector<HTMLButtonElement>(".pantalla [data-cerrar]")?.click();
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).toBeNull());
    await nadaAhora("el último lugar en la página");
    expect(h.juego).toHaveBeenCalledTimes(3);
  });

  it("desde la página: nada durante el show ni con el cartel recién puesto, y pasados dos segundos, el premio que sigue", async () => {
    const { draw } = await sellado(false);
    await nadaAhora("sellado y esperando");
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    await nadaAhora("el primer show en la página");

    await terminaElShow(false, 1);
    const quieto = h.reloj.t;
    await nadaAhoraHasta(quieto + QUIETO - 1, "el resultado en la página recién puesto");
    const guardia = guardiaDeLasTeclas();
    expect(await apretarA(quieto + QUIETO)).toEqual([expect.stringMatching(/^clic en button#btn-again-sin/), "ArrowRight usada"]);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    comprobarElMomento("las teclas del control de presentación pasan al segundo lugar, en la página", guardia.soltar());
    await nadaAhora("el segundo show en la página");

    await terminaElShow(false, 2);
    // Con un campo de texto enfocado, las teclas son del campo.
    const campo = document.createElement("input");
    document.getElementById("winner-box")?.append(campo);
    campo.focus();
    await nadaAhora("con un campo enfocado");
    campo.remove();
    (document.getElementById("btn-again-sin") as HTMLButtonElement).focus();
    expect(await apretarA(h.reloj.t + QUIETO * 2)).toContain("ArrowRight usada");
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));

    await terminaElShow(false, 3);
    await nadaAhora("el último lugar en la página, desde la página");
    expect(h.juego).toHaveBeenCalledTimes(3);
  });

  it("con Sortear recién tocado y el sorteo en camino, nada, en la página", async () => {
    // El sorteo se queda en camino, antes del show: el número de la ronda no llega.
    h.ronda.mockImplementation(() => new Promise(() => undefined));
    const { draw } = await sellado(false);
    void draw();
    await nadaAhora("Sortear recién tocado, en la página");
    await vi.waitFor(() => expect(h.ronda).toHaveBeenCalled());
    await nadaAhora("el sorteo en camino, en la página");
    expect(h.juego).not.toHaveBeenCalled();
  });

  it("con Sortear recién tocado y el sorteo en camino, nada, con la espera en grande", async () => {
    h.ronda.mockImplementation(() => new Promise(() => undefined));
    const { draw } = await sellado(true);
    void draw();
    await nadaAhora("Sortear recién tocado, con la espera en grande");
    await vi.waitFor(() => expect(h.ronda).toHaveBeenCalled());
    await nadaAhora("el sorteo en camino, con la espera en grande");
    expect(h.juego).not.toHaveBeenCalled();
  });

  it("en la herramienta por momentos: con la hoja de juegos cerrada la flecha toca Siguiente premio, y con la hoja abierta no hace nada", async () => {
    const hoja = readFileSync(join(process.cwd(), "src/ficha.css"), "utf8").replace(/\r\n/g, "\n");
    expect(hoja).toContain(HOJA_DE_JUEGOS_ESCONDE_EL_RESULTADO);
    document.body.dataset.vista = "app";
    document.body.dataset.ficha = "momentos";
    try {
      const { draw } = await sellado(false);
      void draw();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
      await terminaElShow(false, 1);
      h.reloj.t += QUIETO * 5;
      // Otro juego abre la hoja: el resultado y su tecla quedan detrás, escondidos, y la flecha es de la hoja. La hoja de estilos
      // no se carga en jsdom y su regla va con `!important`, que jsdom no sabe poner por encima del estilo de la propia sección:
      // acá se esconde la sección como lo hace esa línea, y la prueba de arriba cuida que la línea siga en `ficha.css`.
      const seccion = document.getElementById("sec-draw") as HTMLElement;
      const visible = seccion.style.display;
      document.body.classList.add("eligiendo-juego");
      seccion.style.display = "none";
      expect((document.getElementById("btn-again-sin") as HTMLElement).className).toContain("primary");
      await nadaAhora("con la hoja de juegos abierta, en la herramienta por momentos");
      // Cerrada la hoja, el botón está a la vista y la flecha lo toca.
      document.body.classList.remove("eligiendo-juego");
      seccion.style.display = visible;
      expect(await apretarA(h.reloj.t + QUIETO * 2)).toEqual([expect.stringMatching(/^clic en button#btn-again-sin/), "ArrowRight usada"]);
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    } finally {
      delete document.body.dataset.vista;
      delete document.body.dataset.ficha;
      document.body.classList.remove("eligiendo-juego");
    }
  });

  it("con una ventana o la ayuda encima del resultado quieto en la página, nada, y al cerrarla vuelve a servir", async () => {
    const { draw } = await sellado(false);
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    await terminaElShow(false, 1);
    h.reloj.t += QUIETO * 5;
    const ventana = document.createElement("div");
    ventana.className = "modal-back";
    ventana.innerHTML = '<div role="dialog" aria-modal="true"><button type="button">Cerrar</button></div>';
    document.body.append(ventana);
    await nadaAhora("con una ventana encima del resultado quieto, en la página");
    ventana.remove();
    const ayuda = document.getElementById("como-panel") as HTMLElement;
    ayuda.hidden = false;
    await nadaAhora("con la ayuda abierta encima del resultado quieto, en la página");
    ayuda.hidden = true;
    expect(await apretarA(h.reloj.t + QUIETO * 2)).toContain("ArrowRight usada");
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
  });

  it("con otra ventana encima del resultado en grande quieto, nada, y al cerrarla vuelve a servir", async () => {
    const { draw } = await sellado(true);
    void draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    document.querySelector(".espera")?.remove();
    await terminaElShow(true, 1);
    h.reloj.t += QUIETO * 5;
    const qr = document.createElement("div");
    qr.className = "sala-qr";
    qr.setAttribute("role", "dialog");
    qr.setAttribute("aria-modal", "true");
    document.body.append(qr);
    await nadaAhora("con una ventana encima del resultado en grande quieto");
    qr.remove();
    expect(await apretarA(h.reloj.t + QUIETO * 2)).toContain("ArrowRight usada");
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
  });
});
