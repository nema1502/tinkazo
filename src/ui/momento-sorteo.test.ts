// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Guardia, SHOW_DEL_SORTEO, abrirGuardia, comprobarElMomento } from "./ayuda-de-pruebas-momento";

/**
 * El momento del sorteo no se interrumpe (`docs/ux.md`, principio 9): el toque de Sortear con la ronda lista, el show y el
 * anuncio de quien gana, y el resultado en grande hasta que quien organiza lo cierra. Corre de verdad el sorteo (`draw.ts`), su
 * grabación (`grabar-sorteo.ts`), el resultado en grande (`pantalla.ts`) y Protegé tu cuenta cuando la grabación falla por la
 * cuenta (`protegerLaCuenta` de `proteger-flujo.ts`), con la página de verdad (`index.html`). De mentira: el número de la ronda, el
 * juego (termina cuando la prueba lo dice), la red de Stellar (`anchor.ts`), la ventana de una billetera propia, que avisa a la
 * guardia cuando pide aprobar, y el paso de la cuenta, que abre una ventana con su título como el de verdad. Si el error es de la
 * cuenta lo decide un simulacro: el de verdad mira solo el modo Oficial, y esta prueba corre en Prueba.
 *
 * Lo que es el show (la espera en grande, la tarjeta, la cortina, el estadio y el resultado en grande) no es algo nuevo, pero solo
 * el elemento que lo arma: una ventana metida adentro sí lo es. Encima de quien ganó, en el resultado en grande, un aviso o un
 * botón que no estaba también.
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
  fin: null as null | (() => void),
  sesion: { address: "GAAA", aMano: false } as { address: string; aMano: boolean },
  aprobar: null as null | ((que: string) => void),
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
// Abrir Protegé tu cuenta es el de verdad. Si el error lo pide, de mentira: el de verdad dice que no fuera del modo Oficial.
vi.mock("./proteger-flujo", async (orig) => ({
  ...(await orig<typeof import("./proteger-flujo")>()),
  pideProtegerLaCuenta: async (e: unknown) => /SDK_WALLET_RECOVERY_REQUIRED/.test(e instanceof Error ? e.message : String(e)),
}));
// El paso de la cuenta: una ventana con su título, como la de verdad.
vi.mock("./cuenta-lista-flujo", async (orig) => {
  const { abrirDialogo } = await import("./dialogo");
  const { t } = await import("../i18n");
  return {
    ...(await orig<typeof import("./cuenta-lista-flujo")>()),
    aplica: () => true,
    abrirParaElError: () => new Promise<boolean>((r) => void abrirDialogo({ titulo: t("clTitulo"), onCerrar: () => r(false) })),
  };
});
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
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
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined, piezaParaLaSala: () => null, piezaEnGrande: () => null, hechoConTinkazo: () => document.createElement("span") }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void) => {
    h.juego([...winners]);
    h.fin = fin;
    return true;
  },
}));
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
const ESPERADOS = V.cases.find((c) => c.k === 1)?.winners ?? [];
/** Lo que es el show mismo, no algo nuevo: el mismo que mira el auditor. */
const SHOW = SHOW_DEL_SORTEO;
const lineaGrande = (): HTMLElement | null => document.querySelector<HTMLElement>(".pantalla .pantalla-grab");

/** Un sello confirmado. Con `enGrande`, la espera en grande abierta: el resultado sale en grande. */
async function sellado(enGrande: boolean): Promise<typeof import("./draw")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
  if (enGrande) {
    const espera = document.createElement("div");
    espera.className = "espera";
    espera.setAttribute("role", "dialog");
    espera.setAttribute("aria-modal", "true");
    document.body.appendChild(espera);
  }
  const d = await import("./draw");
  document.getElementById("btn-draw")?.addEventListener("click", () => void d.draw());
  return d;
}

/** La grabación que la prueba deja terminar cuando quiere: bien o con un error. */
function grabacionEnEspera(): { bien: () => void; mal: (e: Error) => void } {
  let bien: () => void = () => undefined;
  let mal: (e: Error) => void = () => undefined;
  h.drawOnChain.mockImplementation(
    () =>
      new Promise((ok, no) => {
        // Una billetera propia pide aprobar la grabación en su ventana.
        if (h.sesion.aMano) h.aprobar?.("aprobar la grabación en la billetera");
        bien = () => ok({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
        mal = no;
      }),
  );
  return { bien: () => bien(), mal: (e) => mal(e) };
}

/** La guardia de la prueba en curso: si la prueba se corta, se suelta igual al terminar. */
let abierta: Guardia | null = null;

/** El toque de Sortear con la guardia abierta, el show hasta quien gana y el anuncio. */
async function tocarSortear(enGrande: boolean): Promise<Guardia> {
  const { draw } = await sellado(enGrande);
  const guardia = abrirGuardia({ parteDelShow: SHOW, grande: ".pantalla", teclas: true });
  abierta = guardia;
  h.aprobar = (que) => guardia.anotar({ que: "billetera", detalle: que });
  void draw();
  await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
  // Con el show en marcha, las teclas del control de presentación no hacen nada, aunque el cartel esté quieto.
  guardia.teclas("el show en marcha");
  // La espera en grande se va cuando el show la tapa (`espera.ts`): si no, la sala seguiría mirando al cerrar el resultado.
  document.querySelector(".espera")?.remove();
  // El juego termina: quien gana, en el cartel y después en el resultado.
  h.fin?.();
  await vi.waitFor(() => expect(document.getElementById("winner-box")?.style.display).toBe("block"));
  if (enGrande) await vi.waitFor(() => expect(document.querySelector(".pantalla")).not.toBeNull());
  return guardia;
}

/** Quien organiza cierra el resultado en grande. */
async function cerrarLaGrande(): Promise<void> {
  document.querySelector<HTMLButtonElement>(".pantalla [data-cerrar]")?.click();
  await vi.waitFor(() => expect(document.querySelector(".pantalla")).toBeNull());
}

beforeEach(() => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  localStorage.clear();
  h.drawOnChain.mockReset();
  h.juego.mockReset();
  h.fin = null;
  h.aprobar = null;
  h.sesion = { address: "GAAA", aMano: false };
  // El comprobante sin comprimir: jsdom no sabe leer un archivo como flujo.
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
});

afterEach(() => {
  abierta?.soltar();
  abierta = null;
  vi.unstubAllGlobals();
  document.querySelectorAll(".pantalla, .espera").forEach((e) => e.remove());
});

describe("el toque de Sortear, el show y el anuncio", () => {
  it("con la ronda lista, desde la página: nada aparece hasta quien gana", async () => {
    const grabar = grabacionEnEspera();
    const guardia = await tocarSortear(false);
    grabar.bien();
    await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("guardado"));
    comprobarElMomento("sortear con la ronda lista", guardia.soltar());
  });

  it("el resultado en grande, hasta que se cierra: la línea calma de que se guarda, y nada encima", async () => {
    const grabar = grabacionEnEspera();
    const guardia = await tocarSortear(true);
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardando/));
    grabar.bien();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardado/));
    await cerrarLaGrande();
    comprobarElMomento("el resultado en grande hasta que se cierra", guardia.soltar());
  });

  it("la grabación falla durante el anuncio", async () => {
    // Con la sala mirando, una línea calma en grande y nada más. El motivo y Guardar el sorteo, en la página al cerrarla.
    const grabar = grabacionEnEspera();
    const guardia = await tocarSortear(true);
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardando/));
    grabar.mal(new Error("la red dijo que no"));
    await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()?.hidden).toBe(false));
    await cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("error"));
    comprobarElMomento("la grabación falla durante el anuncio", guardia.soltar());
  });

  it("la grabación falla porque a la cuenta le falta un paso: nada en grande, y el paso se abre con Guardar el sorteo, al cerrar", async () => {
    // El primer intento corre durante el show: no abre nada (`alNoGuardar` lo abre solo a pedido), y la pantalla grande no
    // trae un botón que lo pida con la sala mirando. Lo pide Guardar el sorteo en la página, después del anuncio.
    const grabar = grabacionEnEspera();
    const guardia = await tocarSortear(true);
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardando/));
    grabar.mal(new Error("SDK_WALLET_RECOVERY_REQUIRED"));
    await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()?.hidden).toBe(false));
    expect(document.querySelector(".pantalla .pantalla-grab button")).toBeNull();
    await cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("error"));
    comprobarElMomento("la grabación pide proteger la cuenta durante el anuncio", guardia.soltar());
    // Pasado el anuncio, el toque de Guardar el sorteo abre el paso de la cuenta, como siempre.
    h.drawOnChain.mockRejectedValue(new Error("SDK_WALLET_RECOVERY_REQUIRED"));
    document.getElementById("btn-draw")?.click();
    await vi.waitFor(() => expect(document.querySelector(".modal-back")).not.toBeNull());
    document.querySelector<HTMLButtonElement>('.modal-back [data-dlg="x"]')?.click();
    await vi.waitFor(() => expect(document.querySelector(".modal-back")).toBeNull());
  });

  it("con una billetera propia", async () => {
    // La ventana para aprobar no se abre en el show ni en el anuncio: la abre Guardar el sorteo, en la página, al cerrarlo.
    h.sesion = { address: "GPROPIA", aMano: true };
    const grabar = grabacionEnEspera();
    const guardia = await tocarSortear(true);
    await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("aprobar"));
    await cerrarLaGrande();
    const guardar = await vi.waitFor(() => {
      const b = document.getElementById("btn-draw") as HTMLButtonElement | null;
      expect(b?.disabled).toBe(false);
      return b as HTMLButtonElement;
    });
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // Cerrado el anuncio, aprobar en la billetera vale.
    guardia.cambiar({ billeteraPermitida: true });
    guardar.click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    grabar.bien();
    await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("guardado"));
    comprobarElMomento("sortear con una billetera propia", guardia.soltar());
  });
});
