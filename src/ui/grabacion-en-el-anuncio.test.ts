// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { QUIETA_MS } from "./al-cerrar-el-anuncio";

/**
 * El momento del sorteo no se interrumpe (docs/ux.md, principio 9, issue 573). El sorteo se graba aparte mientras la sala
 * mira el show, y lo que la grabación tiene para decir no habla encima de quien ganó:
 *
 * - Un error de grabación durante el show o el anuncio en grande se dice con una línea calma, sin alerta y sin Guardar el
 *   sorteo en la pantalla grande. El motivo y el botón van a la página cuando quien organiza la cierra.
 * - Con una billetera propia, la ventana para aprobar la grabación no se abre sola al terminar el show: la abre el toque
 *   de Guardar el sorteo, en la página, después del anuncio. Y un sorteo no se graba dos veces.
 * - Los reintentos y la otra cuenta tampoco hablan en grande, el motivo espera a que la página quede quieta, y si al
 *   cerrar ya se pasó a otro sorteo, un aviso lleva a Mis sorteos. Con un lector de pantalla, nada se anuncia mientras la
 *   sala mira. Con celulares mirando, la sala marca su enlace al coronar (`corona-de-la-sala.ts`).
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
  verError: vi.fn(),
  fin: null as null | (() => void),
  sesion: { address: "GAAA" } as { address: string; aMano?: boolean },
  reintento: false,
  espectadores: false,
  corona: vi.fn(),
  todosMarcados: false,
  coronaListo: Promise.resolve() as Promise<void>,
  existencia: "existe" as "existe" | "ausente",
  /** El resultado de la página falla una vez al mostrarse. */
  logoFalla: false,
  entradas: [] as { listHash: string; round: number; porGrabar?: boolean }[],
}));

vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  existenciaDelSorteo: async () => h.existencia,
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async (o: { intentar: () => Promise<unknown>; alReintentar?: (i: number, n: number, e: unknown) => void }) => {
    // La red no contestó la primera vez: el reintento lo dice en la página.
    if (h.reintento) o.alReintentar?.(2, 12, new Error("la red no contestó"));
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
vi.mock("./logo-sorteo", () => ({
  pintarLogoEnElResultado: () => {
    if (!h.logoFalla) return;
    h.logoFalla = false;
    throw new Error("el resultado no se pudo mostrar");
  },
  quitarLogoDelResultado: () => undefined,
  piezaEnGrande: () => null,
}));
vi.mock("./history", () => ({
  // Mis sorteos de mentira: lo que se anota, y si sigue por guardar.
  remember: (e: { listHash: string; round: number; porGrabar?: boolean }) => {
    const i = h.entradas.findIndex((x) => x.listHash === e.listHash && x.round === e.round);
    if (i >= 0) h.entradas[i] = { ...h.entradas[i], ...e };
    else h.entradas.push({ ...e });
    document.dispatchEvent(new CustomEvent("tinkazo:mis-sorteos"));
  },
  renderHistory: () => undefined,
  sigueSinGuardar: (listHash: string, round: number) => h.entradas.some((x) => x.listHash === listHash && x.round === round && x.porGrabar === true),
  estadoEnMisSorteos: (listHash: string, round: number): "guardado" | "falta" | "sin-fila" => {
    const fila = h.entradas.find((x) => x.listHash === listHash && x.round === round);
    if (!fila) return "sin-fila";
    return fila.porGrabar === true ? "falta" : "guardado";
  },
}));
vi.mock("./espectadores-de-la-sala", async (orig) => {
  const real = await orig<typeof import("./espectadores-de-la-sala")>();
  return { ...real, hayEspectadores: (...a: Parameters<typeof real.hayEspectadores>) => h.espectadores || real.hayEspectadores(...a) };
});
vi.mock("./corona-de-la-sala", () => ({
  seguirMarcando: (...a: unknown[]) => {
    h.corona(...a);
    return { todos: () => h.todosMarcados, listo: h.coronaListo };
  },
}));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  // El show de mentira hace lo que hace el de verdad: muestra el estadio mientras juega y lo esconde antes de su final.
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void) => {
    const estadio = document.getElementById("stadium");
    if (estadio) estadio.style.display = "block";
    h.juego([...winners]);
    h.fin = () => {
      if (estadio) estadio.style.display = "none";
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

/** Deja correr lo que está pendiente (promesas y una vuelta de la cola) sin esperar un tiempo fijo. */
async function dejarCorrer(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const TX = "cd".repeat(32);
const ESPERADOS = V.cases.find((c) => c.k === 1)?.winners ?? [];
const lineaGrande = (): HTMLElement | null => document.querySelector<HTMLElement>(".pantalla .pantalla-grab");
const grab = (): HTMLElement => document.getElementById("grab-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;
const cerrarLaGrande = (): void => document.querySelector<HTMLButtonElement>(".pantalla [data-cerrar]")?.click();
/**
 * Lo que se veía en la pantalla grande con una alarma: una alerta, un botón de volver a probar, o la línea con el estado de
 * la página tal cual (el motivo de no haberlo guardado, aprobar en la billetera, otra cuenta) en vez de la línea calma.
 */
const alarmaEnGrande = (): Element[] => [
  ...document.querySelectorAll(
    '.pantalla [role=alert], .pantalla .pantalla-grab button, .pantalla .pantalla-grab:is([data-grabacion="error"], [data-grabacion="recuperar"], [data-grabacion="aprobar"], [data-grabacion="otra-cuenta"])',
  ),
];
/** Las llamadas a `verError` que llevan la caja de la grabación (el motivo de no haber guardado, con su botón). */
const avisosDeLaGrabacion = (): unknown[] => h.verError.mock.calls.filter(([caja]) => caja === grab());

/** Un sello confirmado, con la espera en grande abierta: el resultado va a salir en grande. */
async function sellarEnGrande(): Promise<typeof import("./draw")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
  const espera = document.createElement("div");
  espera.className = "espera";
  document.body.appendChild(espera);
  const d = await import("./draw");
  boton().addEventListener("click", () => void d.draw());
  return d;
}

/** Arranca el sorteo y espera a que el show esté en marcha. La espera en grande se va cuando el show la tapa (`espera.ts`). */
async function arrancarElShow(d: typeof import("./draw")): Promise<void> {
  void d.draw();
  await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
  document.querySelector(".espera")?.remove();
}

beforeEach(() => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  h.drawOnChain.mockReset();
  h.juego.mockReset();
  h.verError.mockReset();
  h.fin = null;
  h.sesion = { address: "GAAA" };
  h.reintento = false;
  h.espectadores = false;
  h.corona.mockReset();
  h.todosMarcados = false;
  h.coronaListo = Promise.resolve();
  h.existencia = "existe";
  h.logoFalla = false;
  h.entradas = [];
  location.hash = "";
  vi.stubGlobal("CompressionStream", undefined);
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("un error de la grabación durante el show y el anuncio", () => {
  it("con el show en marcha no dice el motivo ni ofrece Guardar el sorteo: la pantalla grande lo dice con calma y, al cerrarla, la página trae el motivo y el botón", async () => {
    let fallar: (e: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j))).mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    // Falla con la sala mirando el juego.
    fallar(new Error("la red no contestó"));
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    expect(grab().textContent).not.toMatch(/la red no contestó/);
    expect(boton().textContent).not.toBe(T.es.grabReintentar);
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    // Termina el show y sale el resultado en grande: una línea calma, sin alerta y sin botón.
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(lineaGrande()?.getAttribute("role")).toBe("status");
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    // Quien organiza cierra la pantalla grande: el motivo y Guardar el sorteo, en la página.
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    expect(grab().textContent).toMatch(/la red no contestó/);
    expect(boton().disabled).toBe(false);
    expect(boton().textContent).toBe(T.es.grabReintentar);
    expect(avisosDeLaGrabacion()).toHaveLength(1);
    // Y ese botón lo guarda, sin otro show.
    boton().click();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    expect(h.juego).toHaveBeenCalledTimes(1);
  });

  it("si falla con el resultado ya en grande, tampoco hay alerta ni botón encima de quien ganó", async () => {
    let fallar: (e: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValueOnce(new Promise((_r, j) => (fallar = j)));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toMatch(/Guardando/));
    fallar(new Error("la red no contestó"));
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(lineaGrande()?.getAttribute("role")).toBe("status");
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(grab().dataset.grabacion).toBe("en-la-pagina");
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    expect(grab().textContent).toMatch(/la red no contestó/);
    expect(boton().textContent).toBe(T.es.grabReintentar);
  });

  it("con el motivo ya en la página, volver a mostrarlo en grande lo dice con la misma calma", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).not.toBeNull());
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    const { mostrarResultado } = await import("./pantalla");
    void mostrarResultado("https://tinkazo.app/verificar.html");
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(alarmaEnGrande()).toHaveLength(0);
  });
});

describe("con una billetera propia", () => {
  it("la ventana para aprobar no se abre en el show ni en el anuncio: la abre Guardar el sorteo, en la página, una sola vez", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    let soltar: (v: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValue(new Promise((r) => (soltar = r)));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    // El anuncio en grande: una línea calma, y nada pide aprobar.
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(grab().dataset.grabacion).toBe("aprobar");
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // Al cerrar, la página lo pide con su botón. Cerrar no lo pide solo.
    cerrarLaGrande();
    await vi.waitFor(() => expect(boton().disabled).toBe(false));
    expect(boton().textContent).toBe(T.es.grabReintentar);
    expect(grab().textContent).toBe(T.es.grabAprobar);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // El toque abre la aprobación. Un segundo toque mientras va no manda otra.
    boton().click();
    boton().click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    soltar({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });
});

describe("lo que tampoco habla en grande (issue 573, vuelta 2)", () => {
  it("los reintentos: la pantalla grande dice solo que se está guardando, y el motivo de cada uno queda en la página", async () => {
    h.reintento = true;
    h.drawOnChain.mockReturnValue(new Promise(() => undefined));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    const motivo = T.es.drawTry(2, 12);
    expect(grab().textContent).toBe(motivo);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    expect(lineaGrande()?.textContent).toBe(T.es.grabGuardando);
    expect(alarmaEnGrande()).toHaveLength(0);
    // La página lo sigue diciendo con el detalle.
    expect(grab().textContent).toBe(motivo);
  });

  it("con un lector de pantalla, el motivo de un reintento y la línea calma no se anuncian mientras la sala mira, y al cerrar se vuelve a oír", async () => {
    h.reintento = true;
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    expect(grab().getAttribute("aria-live")).toBe("polite");
    await arrancarElShow(d);
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    // El motivo del reintento se escribió con la sala mirando: la región viva estaba callada.
    expect(grab().getAttribute("aria-live")).toBe("off");
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    expect(grab().getAttribute("aria-live")).toBe("off");
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().getAttribute("aria-live")).toBe("polite"));
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
  });

  it("otra cuenta con la sala mirando: una línea calma, sin alarma, sin aviso ni salto de página, y el motivo al cerrar", async () => {
    // Con celulares mirando y la sala que no va a la par, la grabación sale recién con quien ganó a la vista: ahí ya entró
    // otra cuenta.
    h.espectadores = true;
    // Los saltos de la página hacia la línea de la grabación (el resultado tiene el suyo, al aparecer).
    const saltos: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      saltos.push(this);
    };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.sesion = { address: "GBBB" };
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(alarmaEnGrande()).toHaveLength(0);
    expect(grab().classList.contains("bad")).toBe(false);
    expect(lineaGrande()?.dataset.grabacion).toBe("en-la-pagina");
    // Ni el aviso que la espera muestra en grande ni el salto de página: los dos salen de `verError`.
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    expect(saltos).not.toContain(grab());
    expect(h.drawOnChain).not.toHaveBeenCalled();
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("otra-cuenta"));
    expect(grab().textContent).toBe(T.es.grabOtraCuenta);
    expect(avisosDeLaGrabacion()).toHaveLength(1);
    expect(boton().textContent).not.toBe(T.es.grabReintentar);
  });

  it("si al cerrar ya se pasó a otro sorteo, el motivo no se calla: un aviso arriba de la lista lleva a Mis sorteos", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    // Otro premio, otro sello: el sorteo de antes ya no está en pantalla.
    const state = await import("../state");
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect(aviso.textContent).toContain(T.es.grabAnterior);
    expect(aviso.closest("#sec-participants")).not.toBeNull();
    // El motivo no se escribió en el sorteo nuevo.
    expect(avisosDeLaGrabacion()).toHaveLength(0);
    const ir = aviso.querySelector("button") as HTMLButtonElement;
    expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    // El botón guarda de verdad el sorteo desde el sello en memoria, sin pasar por Mis sorteos.
    h.drawOnChain.mockClear();
    h.drawOnChain.mockReturnValue(new Promise(() => undefined));
    ir.click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    // Mientras guarda, el aviso sigue a la vista y el botón apagado dice que trabaja.
    const guardando = document.getElementById("grab-anterior") as HTMLElement;
    expect(guardando.textContent).toContain(T.es.grabAnteriorGuardando);
    const apagado = guardando.querySelector("button") as HTMLButtonElement;
    expect(apagado.disabled).toBe(true);
    expect(apagado.textContent).toBe(T.es.grabGuardando);
  });

  it("con la billetera propia, lo mismo: si al cerrar ya se pasó a otro sorteo, el aviso lleva a Mis sorteos", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    const state = await import("../state");
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")?.textContent).toContain(T.es.grabAnterior));
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("con la billetera propia y un lector de pantalla: la línea de la página no cambia mientras la sala mira, y al cerrar se dice y el foco va a Guardar el sorteo", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    const dichos: string[] = [];
    const oido = new MutationObserver(() => dichos.push(grab().textContent ?? ""));
    oido.observe(grab(), { childList: true, characterData: true, subtree: true });
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    await new Promise((r) => setTimeout(r, 400));
    expect(dichos.filter((x) => x.trim() !== "")).toEqual([]);
    expect(grab().textContent).toBe("");
    // La pantalla grande nació con su línea: no cambió con la sala mirando.
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(boton().disabled).toBe(false);
    expect(document.activeElement).toBe(boton());
    oido.disconnect();
  });

  it("con la billetera propia, el foco no se mueve si la persona ya está en otra cosa", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    const otra = document.createElement("input");
    document.body.appendChild(otra);
    otra.focus();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(document.activeElement).toBe(otra);
  });

  it("con la billetera propia y celulares mirando, la sala marca su enlace al coronar, no antes", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await new Promise((r) => setTimeout(r, 50));
    expect(h.corona).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(h.corona).toHaveBeenCalledTimes(1));
    const state = await import("../state");
    expect(h.corona.mock.calls[0]?.[0]).toBe(state.app.frozen);
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // Sigue probando mientras no se guarde.
    const { seguir } = h.corona.mock.calls[0]?.[1] as { seguir: () => boolean };
    expect(seguir()).toBe(true);
  });

  it("si al cerrar algún celular todavía no se enteró, la línea de la página dice que lo ven al guardarlo", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobarCelulares));
    expect(boton().disabled).toBe(false);
  });

  it("si todos los celulares ya se enteraron, la línea de siempre", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    h.todosMarcados = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
  });

  it("sin celulares mirando, no toca ningún enlace", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    expect(h.corona).not.toHaveBeenCalled();
  });
});

describe("los huecos que quedaban (issue 573, vuelta 3)", () => {
  it("con un error al cerrar, el motivo aparece y el foco va a Guardar el sorteo", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("error"));
    await vi.waitFor(() => expect(document.activeElement).toBe(boton()));
    expect(boton().textContent).toBe(T.es.grabReintentar);
  });

  it("con otra cuenta mientras la sala miraba y la que sorteó de vuelta al cerrar, el foco va a Guardar el sorteo", async () => {
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.sesion = { address: "GBBB" };
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    h.sesion = { address: "GAAA" };
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabFaltaGuardar));
    await vi.waitFor(() => expect(document.activeElement).toBe(boton()));
  });

  it("con un lector de pantalla, Guardando y Guardado no se dicen mientras la sala mira, y al cerrar se oye que quedó guardado", async () => {
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(grab().getAttribute("aria-live")).toBe("off");
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    expect(grab().getAttribute("aria-live")).toBe("off");
    const dichos: string[] = [];
    const oido = new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) dichos.push(n.textContent ?? "");
    });
    oido.observe(grab(), { childList: true, subtree: true });
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().getAttribute("aria-live")).toBe("polite"));
    await vi.waitFor(() => expect(dichos).toContain(T.es.grabGuardado));
    expect(grab().textContent).toContain(T.es.grabGuardado);
    oido.disconnect();
  });

  it("con un lector de pantalla, que quedó por guardar tampoco se dice mientras la sala mira", async () => {
    h.drawOnChain.mockRejectedValue(new TypeError("Failed to fetch"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"));
    expect(grab().getAttribute("aria-live")).toBe("off");
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().getAttribute("aria-live")).toBe("polite"));
    expect(grab().textContent).toBe(T.es.grabPendiente);
  });

  it("con la billetera propia, si el resultado falla al mostrarse, lo que falta se dice una sola vez", async () => {
    // Un Amigo secreto sale sin show: si el resultado falla al mostrarse, el sorteo lo vuelve a mostrar y pide el toque de
    // Guardar el sorteo otra vez. No es otra espera del mismo sorteo, que lo diría dos veces.
    h.sesion = { address: "GAAA", aMano: true };
    h.logoFalla = true;
    const state = await import("../state");
    state.app.drawn = null;
    state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Amigo secreto", round: V.quicknet.round, numWinners: V.list.length, raffleId: 7n } as never;
    const d = await import("./draw");
    const dichos: string[] = [];
    const oido = new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) dichos.push(n.textContent ?? "");
    });
    oido.observe(grab(), { childList: true, subtree: true });
    await d.draw();
    await vi.waitFor(() => expect(boton().disabled).toBe(false));
    await new Promise((r) => setTimeout(r, 600));
    oido.disconnect();
    expect(h.logoFalla).toBe(false);
    expect(dichos.filter((x) => x === T.es.grabAprobar)).toHaveLength(1);
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("el aviso del sorteo de antes se va si Mis sorteos lo guarda, y cambia de idioma con la página", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    // Cambia el idioma: el aviso se repinta como el resto de la página.
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect([...aviso.querySelectorAll<HTMLElement>("[data-i]")].map((n) => n.dataset.i)).toEqual(["grabAnterior", "grabAnteriorIr"]);
    // Mis sorteos lo guarda con Guardarlo ahora, sin pasar por el aviso: el aviso se va.
    await vi.waitFor(() => expect(h.entradas.some((x) => x.listHash === antes.listHash && x.porGrabar === true)).toBe(true));
    const { remember } = await import("./history");
    remember({ listHash: antes.listHash, round: antes.round, porGrabar: false } as never);
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).toBeNull());
  });

  it("si Mis sorteos ya no lo tiene por guardar cuando se crea el aviso (lo guardó otra pestaña), el aviso no sale", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    await vi.waitFor(() => expect(h.entradas.some((x) => x.listHash === antes.listHash && x.porGrabar === true)).toBe(true));
    // Otra pestaña lo guarda mientras la sala mira, y esta pasa a otro premio.
    const { remember } = await import("./history");
    remember({ listHash: antes.listHash, round: antes.round, porGrabar: false } as never);
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).toBeNull());
    await new Promise((r) => setTimeout(r, 700));
    expect(document.getElementById("grab-anterior")).toBeNull();
  });
  it("si Mis sorteos no tiene la fila (almacenamiento lleno o bloqueado), el aviso del sorteo anterior sale igual", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    // El almacenamiento no guardó la fila: Mis sorteos no lo tiene ni por guardar ni guardado.
    h.entradas = [];
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    // El resultado vuelve a anotar la fila: se espera a que lo haga y se borra, para que no quede ninguna.
    await vi.waitFor(() => expect(h.entradas.length).toBeGreaterThan(0));
    h.entradas = [];
    const state = await import("../state");
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect(aviso.textContent).toContain(T.es.grabAnteriorSinFila);
    const ir = aviso.querySelector("button") as HTMLButtonElement;
    expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    h.drawOnChain.mockClear();
    ir.click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
  });
});

describe("con la billetera propia, pasar a otro sorteo sin guardarlo", () => {
  /** El show, el anuncio y su cierre, con la billetera propia: la página espera el toque de Guardar el sorteo. */
  async function esperandoElToque(): Promise<typeof import("./draw")> {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(boton().textContent).toBe(T.es.grabReintentar);
    return d;
  }

  for (const [nombre, pasar] of [
    ["Siguiente premio", (d: typeof import("./draw")) => d.siguientePremio()],
    ["Otro sorteo con otra lista", (d: typeof import("./draw")) => d.newDraw("otraLista")],
  ] as const) {
    it(`${nombre} avisa que el de antes quedó sin guardar, con la acción para guardarlo`, async () => {
      const d = await esperandoElToque();
      pasar(d);
      await vi.waitFor(() => expect(document.getElementById("grab-anterior")?.textContent).toContain(T.es.grabAnterior));
      const ir = document.querySelector<HTMLButtonElement>("#grab-anterior button");
      expect(ir?.textContent).toBe(T.es.grabAnteriorIr);
      expect(h.drawOnChain).not.toHaveBeenCalled();
    });
  }

  it("si ya se guardó, pasar a otro sorteo no avisa nada", async () => {
    const d = await esperandoElToque();
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    boton().click();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"));
    d.newDraw("otraLista");
    await new Promise((r) => setTimeout(r, 300));
    expect(document.getElementById("grab-anterior")).toBeNull();
  });
});

describe("la línea de la billetera con celulares mirando (issue 621)", () => {
  it("se repinta cuando terminan de marcarse los enlaces: deja de decir que los celulares esperan", async () => {
    let resolver: () => void = () => undefined;
    h.coronaListo = new Promise<void>((r) => (resolver = r));
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    await vi.waitFor(() => expect(h.corona).toHaveBeenCalledTimes(1));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobarCelulares));
    h.todosMarcados = true;
    resolver();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
  });

  it("con el show de Siguiente premio en marcha, la línea no cambia ni se anuncia, y al cerrar se repinta", async () => {
    let resolver: () => void = () => undefined;
    h.coronaListo = new Promise<void>((r) => (resolver = r));
    h.sesion = { address: "GAAA", aMano: true };
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    await vi.waitFor(() => expect(h.corona).toHaveBeenCalledTimes(1));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobarCelulares));
    // La sala vuelve a mirar un show (el del premio que sigue): la línea no se repinta ni se anuncia.
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    h.todosMarcados = true;
    resolver();
    await dejarCorrer();
    expect(grab().textContent).toBe(T.es.grabAprobarCelulares);
    expect(grab().getAttribute("aria-live")).toBe("off");
    // Al cerrar el show, la línea dice lo que pasa ahora y la región vuelve a hablar.
    estadio.style.display = "none";
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    expect(grab().getAttribute("aria-live")).toBe("polite");
  });
});

describe("pasar a otro sorteo con la grabación en otra cuenta o en recuperar (issue 621)", () => {
  async function enEstado(estado: "otra-cuenta" | "recuperar"): Promise<typeof import("./draw")> {
    if (estado === "otra-cuenta") {
      h.espectadores = true;
      const d = await sellarEnGrande();
      await arrancarElShow(d);
      h.sesion = { address: "GBBB" };
      h.fin?.();
      await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
      await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
      cerrarLaGrande();
      await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("otra-cuenta"));
      return d;
    }
    h.existencia = "ausente";
    h.drawOnChain.mockRejectedValue(new Error("HostError: Error(Contract, #1)"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("recuperar"));
    return d;
  }

  for (const estado of ["otra-cuenta", "recuperar"] as const) {
    for (const [nombre, pasar] of [
      ["Otro sorteo", (d: typeof import("./draw")) => d.newDraw("otraLista")],
      ["Siguiente premio", (d: typeof import("./draw")) => d.siguientePremio()],
    ] as const) {
      it(`${nombre} con la grabación en ${estado} avisa lo que corresponde`, async () => {
        const d = await enEstado(estado);
        pasar(d);
        const texto = estado === "otra-cuenta" ? T.es.grabOtraCuenta : T.es.grabAnteriorRecuperar;
        await vi.waitFor(() => expect(document.getElementById("grab-anterior")?.textContent).toContain(texto));
      });
    }
  }
});

describe("el aviso del sorteo anterior sigue mientras falte guardarlo (issue 621)", () => {
  /** Deja el aviso a la vista: el sorteo falla, se pasa a otro premio y la sala cierra el anuncio. */
  async function conElAviso(): Promise<{ listHash: string; round: number }> {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    return { listHash: antes.listHash, round: antes.round };
  }

  it("si Mis sorteos no tiene la fila, un cambio de Mis sorteos no borra el aviso", async () => {
    await conElAviso();
    h.entradas = [];
    document.dispatchEvent(new CustomEvent("tinkazo:mis-sorteos"));
    await dejarCorrer();
    expect(document.getElementById("grab-anterior")).not.toBeNull();
  });

  it("si Mis sorteos todavía lo tiene por guardar, un cambio de Mis sorteos no borra el aviso", async () => {
    const sello = await conElAviso();
    h.entradas = [{ listHash: sello.listHash, round: sello.round, porGrabar: true }];
    document.dispatchEvent(new CustomEvent("tinkazo:mis-sorteos"));
    await dejarCorrer();
    expect(document.getElementById("grab-anterior")).not.toBeNull();
  });
});

describe("el aviso del sorteo anterior espera a que la sala cierre (issue 621)", () => {
  it("si el show del siguiente premio ya arrancó, el aviso no aparece ni se anuncia hasta que cierre", async () => {
    h.sesion = { address: "GAAA", aMano: true };
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(lineaGrande()?.textContent).toBe(T.es.grabEnLaPagina));
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabAprobar));
    const estadio = document.getElementById("stadium") as HTMLElement;
    d.newDraw("otraLista");
    estadio.style.display = "block";
    await dejarCorrer();
    expect(document.getElementById("grab-anterior")).toBeNull();
    estadio.style.display = "none";
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
  });

  it("si mientras la sala mira el show el sorteo se guarda por otra vía, al cerrar el aviso no sale", async () => {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    await vi.waitFor(() => expect(h.entradas.some((x) => x.listHash === antes.listHash && x.porGrabar === true)).toBe(true));
    // Se pasa a otro premio y el show del siguiente arranca: el aviso espera a que la sala cierre.
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.querySelector(".pantalla")).toBeNull());
    await dejarCorrer();
    // Mientras la sala miraba, otra pestaña lo guardó: al cerrar se vuelve a comprobar y el aviso no sale.
    const { remember } = await import("./history");
    remember({ listHash: antes.listHash, round: antes.round, porGrabar: false } as never);
    estadio.style.display = "none";
    await new Promise((r) => setTimeout(r, QUIETA_MS + 100));
    expect(document.getElementById("grab-anterior")).toBeNull();
  });
});

describe("textos del aviso del sorteo anterior (issue 621)", () => {
  it("el botón del aviso y el de Mis sorteos dicen lo mismo en español y en inglés", () => {
    expect(T.es.grabAnteriorIr).toBe(T.es.pendienteGrabarBtn);
    expect(T.en.grabAnteriorIr).toBe(T.en.pendienteGrabarBtn);
  });
});

describe("el aviso del sorteo anterior guarda desde acá (issue 621, cuarta vuelta)", () => {
  /** Deja el aviso a la vista con la causa `error`: el sorteo falla, se pasa a otro premio y la sala cierra el anuncio. */
  async function conElAviso(): Promise<{ listHash: string; round: number }> {
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    const antes = state.app.frozen as unknown as { listHash: string; round: number };
    await vi.waitFor(() => expect(h.entradas.some((x) => x.listHash === antes.listHash && x.porGrabar === true)).toBe(true));
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    return { listHash: antes.listHash, round: antes.round };
  }

  it("con la causa recuperar y sin fila en Mis sorteos, el aviso guarda desde acá y no manda a la lista", async () => {
    h.existencia = "ausente";
    h.drawOnChain.mockRejectedValue(new Error("HostError: Error(Contract, #1)"));
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    const state = await import("../state");
    await vi.waitFor(() => expect(h.entradas.length).toBeGreaterThan(0));
    h.entradas = [];
    await dejarCorrer();
    h.entradas = [];
    state.app.frozen = { ...(state.app.frozen as object), raffleId: 8n } as never;
    state.app.drawn = null;
    cerrarLaGrande();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).not.toBeNull());
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect(aviso.textContent).toContain(T.es.grabAnteriorSinFila);
    expect(aviso.textContent).not.toContain(T.es.grabAnteriorRecuperar);
    const ir = aviso.querySelector("button") as HTMLButtonElement;
    expect(ir.textContent).toBe(T.es.grabAnteriorIr);
    h.drawOnChain.mockClear();
    h.drawOnChain.mockReturnValue(new Promise(() => undefined));
    ir.click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    expect(location.hash).not.toBe("#mis-sorteos");
  });

  it("Guardarlo ahora dice que está guardando, con el botón apagado, y al guardar el aviso se va", async () => {
    await conElAviso();
    let soltar: (v: unknown) => void = () => undefined;
    h.drawOnChain.mockReturnValue(new Promise((r) => (soltar = r)));
    const ir = document.querySelector<HTMLButtonElement>("#grab-anterior button") as HTMLButtonElement;
    ir.click();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect(aviso.textContent).toContain(T.es.grabAnteriorGuardando);
    const boton = aviso.querySelector("button") as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toBe(T.es.grabGuardando);
    soltar({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")).toBeNull());
  });

  it("si Guardarlo ahora falla, el aviso vuelve con el motivo y la acción para guardar", async () => {
    await conElAviso();
    const ir = document.querySelector<HTMLButtonElement>("#grab-anterior button") as HTMLButtonElement;
    ir.click();
    await vi.waitFor(() => expect(document.querySelector<HTMLButtonElement>("#grab-anterior button")?.disabled).toBe(true));
    await vi.waitFor(() => expect(document.querySelector<HTMLButtonElement>("#grab-anterior button")?.disabled).toBe(false));
    const aviso = document.getElementById("grab-anterior") as HTMLElement;
    expect(aviso.textContent).toContain(T.es.grabAnterior);
    expect(aviso.textContent).not.toContain(T.es.grabAnteriorGuardando);
    const boton = aviso.querySelector("button") as HTMLButtonElement;
    expect(boton.textContent).toBe(T.es.grabAnteriorIr);
  });

  it("si Guardarlo ahora lo tiene otra cuenta, el aviso pide cambiarla en vez de irse en silencio", async () => {
    await conElAviso();
    h.sesion = { address: "GBBB" };
    const ir = document.querySelector<HTMLButtonElement>("#grab-anterior button") as HTMLButtonElement;
    ir.click();
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")?.textContent).toContain(T.es.grabOtraCuenta));
    const boton = document.querySelector<HTMLButtonElement>("#grab-anterior button") as HTMLButtonElement;
    expect(boton.textContent).toBe(T.es.grabAnteriorCuenta);
  });

  it("con otra cuenta el botón abre el panel y el aviso queda, y sin chip no manda a la lista vacía", async () => {
    h.espectadores = true;
    const d = await sellarEnGrande();
    await arrancarElShow(d);
    h.sesion = { address: "GBBB" };
    h.fin?.();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("en-la-pagina"));
    await vi.waitFor(() => expect(lineaGrande()).not.toBeNull());
    cerrarLaGrande();
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("otra-cuenta"));
    d.newDraw("otraLista");
    await vi.waitFor(() => expect(document.getElementById("grab-anterior")?.textContent).toContain(T.es.grabOtraCuenta));
    const caja = document.getElementById("wallet-box") as HTMLElement;
    const chip = document.createElement("button");
    chip.className = "cuenta-chip";
    const clic = vi.fn();
    chip.addEventListener("click", clic);
    caja.appendChild(chip);
    const ir = document.querySelector<HTMLButtonElement>("#grab-anterior button") as HTMLButtonElement;
    expect(ir.textContent).toBe(T.es.grabAnteriorCuenta);
    ir.click();
    expect(clic).toHaveBeenCalledTimes(1);
    expect(document.getElementById("grab-anterior")).not.toBeNull();
    // Sin chip en la cabecera, el aviso no se va ni manda a Mis sorteos, que no tiene el sorteo.
    chip.remove();
    ir.click();
    expect(clic).toHaveBeenCalledTimes(1);
    expect(document.getElementById("grab-anterior")).not.toBeNull();
    expect(location.hash).not.toBe("#mis-sorteos");
  });
});
