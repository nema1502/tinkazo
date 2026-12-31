// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Nunca para (issue 482): un sorteo que ya quedó grabado por otro (un intento anterior cuya respuesta se perdió, Mis
 * sorteos en otra pestaña, o cualquiera: el contrato no pide firma para sortear) cuenta como guardado si tiene los mismos
 * ganadores que vio la sala. Hasta el 13 de diciembre de 2026, si el contrato decía que ya estaba sorteado y leerlo no
 * contestaba en ese momento, la página lo mostraba como error y ofrecía irse a otra página.
 *
 * Ahora queda por guardar con la línea calma, y el reintento solo de cada minuto lo vuelve a leer: con los mismos
 * ganadores queda guardado, sin otra firma; con otros, el error grave de siempre. Y con el portero caído, si otro lo graba
 * mientras tanto, la página se entera leyendo, sin preguntarle nada al portero.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};

const PORTERO = "https://pm.ejemplo";
const ESPERADOS = V.cases.find((c) => c.k === 1)?.winners ?? [];
const YA_SORTEADO = "HostError: Error(Contract, #2)";

const h = vi.hoisted(() => ({
  red: "testnet" as "testnet" | "mainnet",
  drawOnChain: vi.fn(),
  readDraw: vi.fn(),
  juego: vi.fn(),
  fin: null as null | (() => void),
  remember: vi.fn(),
  abrir: vi.fn(),
  consultas: 0,
}));

// Abrir el comprobante tiene su propia prueba (`abrir-comprobante.test.ts`): acá se mira que la herramienta lo pida y no se vaya.
vi.mock("./abrir-comprobante", () => ({ abrirElComprobante: (...a: unknown[]) => h.abrir(...a) }));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => ({ submitsItself: true, address: "GAAA" }) }));
vi.mock("./cuenta-lista-flujo", () => ({ faltaEnLaMemoria: () => false, cuentaListaParaGrabar: async () => true, abrirParaElError: async () => false }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  existenciaDelSorteo: async () => "existe",
  limpiarDetalle: () => undefined,
  readDraw: (...a: unknown[]) => h.readDraw(...a),
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
// Un intento y, si falla, mirar si ya quedó grabado: lo mismo que el de verdad, sin las esperas entre intentos.
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async (o: { intentar: () => Promise<unknown>; yaEsta: () => Promise<unknown> }) => {
    try {
      return { ok: true, valor: await o.intentar(), yaEstaba: false };
    } catch (error) {
      const ya = await o.yaEsta().catch(() => null);
      return ya ? { ok: true, valor: ya, yaEstaba: true } : { ok: false, error };
    }
  },
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
// El enlace de verdad comprime con lo que jsdom no trae.
vi.mock("../protocol/proof", async (orig) => ({ ...(await orig<typeof import("../protocol/proof")>()), proofUrl: async () => "https://comprobante.test/#1" }));
vi.mock("./red", () => ({ mostrarSinPatrocinio: async () => undefined }));
vi.mock("./modo-ui", () => ({ practicarEnPrueba: () => undefined, puedeCambiarDeModo: () => true }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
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
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined, piezaEnGrande: () => null, hechoConTinkazo: () => document.createElement("span") }));
vi.mock("./history", () => ({ remember: (...a: unknown[]) => h.remember(...a), renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: async () => undefined }));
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
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
/** Lo que se espera a que algo pase: la primera vez se bajan los módulos de la grabación, y con la máquina cargada tarda. */
const ESPERA = { timeout: 5000 };
/**
 * Mueve el reloj de a 10 segundos hasta que se cumpla `cond`. El reintento solo de cada minuto queda programado cuando
 * termina el intento de antes, que pasa por módulos que se bajan aparte: no se sabe en qué instante exacto.
 */
async function hastaQue(cond: () => void): Promise<void> {
  await vi.waitFor(
    async () => {
      await vi.advanceTimersByTimeAsync(10_000);
      cond();
    },
    { timeout: 8000, interval: 20 },
  );
}

async function sellar(): Promise<typeof import("./draw")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
  return import("./draw");
}

/** El sorteo, el show hasta el final y la grabación terminada en `estado`. */
async function sortearHasta(estado: string): Promise<typeof import("./draw")> {
  const d = await sellar();
  void d.draw();
  await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith(ESPERADOS), ESPERA);
  h.fin?.();
  await vi.waitFor(() => expect(grab().dataset.grabacion).toBe(estado), ESPERA);
  return d;
}

const grab = (): HTMLElement => document.getElementById("grab-estado") as HTMLElement;
const boton = (): HTMLButtonElement => document.getElementById("btn-draw") as HTMLButtonElement;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  vi.stubEnv("VITE_ALTA", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  h.red = "testnet";
  h.drawOnChain.mockReset().mockRejectedValue(new Error(YA_SORTEADO));
  h.readDraw.mockReset().mockResolvedValue(null);
  h.juego.mockReset();
  h.remember.mockReset();
  h.abrir.mockReset();
  h.fin = null;
  h.consultas = 0;
  // El portero, si se le pregunta, no contesta.
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: unknown) => {
      if (new URL(String(entrada instanceof Request ? entrada.url : entrada)).origin === new URL(PORTERO).origin) h.consultas++;
      throw new TypeError("Failed to fetch");
    }),
  );
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("lo que guarda el sorteo ya no se puede bajar", () => {
  const nueva = vi.fn(async () => true), yaSeDijo = vi.fn();
  let repone = true;
  beforeEach(() => {
    // Con la pantalla del mundo armada, que es la que repone el sorteo al recargar.
    repone = true;
    vi.doMock("./quien-repone", () => ({ alRecargarVuelve: () => repone }));
    vi.doMock("../version-nueva", async (orig) => ({ ...(await orig<typeof import("../version-nueva")>()), hayVersionNueva: nueva, yaSeDijo }));
    h.drawOnChain.mockReset().mockRejectedValue(new TypeError("Failed to fetch dynamically imported module: /assets/sorteo-seguro.js"));
    nueva.mockClear().mockResolvedValue(true);
    yaSeDijo.mockClear();
  });
  afterEach(() => {
    vi.doUnmock("./quien-repone");
    vi.doUnmock("../version-nueva");
  });

  it("porque se publicó otra versión: no dice que se guarda solo, ofrece recargar, y lo dice una sola vez", async () => {
    await sortearHasta("error");
    expect(grab().textContent).toBe(T.es.grabOtraVersion);
    // Al recargar falta otro toque, el de Guardar el sorteo: la tecla no promete que sigue sola.
    expect([boton().textContent, boton().disabled]).toEqual(["Recargar", false]);
    expect(yaSeDijo).toHaveBeenCalled();
    // Queda por guardar en Mis sorteos, y al recargar se lo encuentra.
    expect(h.remember).toHaveBeenCalledWith(expect.objectContaining({ id: "7", porGrabar: true }));
  });

  it("si nadie lo repone al recargar no lo promete, y lleva a Mis sorteos, donde se termina", async () => {
    repone = false;
    await sortearHasta("error");
    expect(grab().textContent).toBe(T.es.grabDesdeMis);
    expect([boton().textContent, boton().disabled]).toEqual(["Ir a Mis sorteos", false]);
    expect(h.remember).toHaveBeenCalledWith(expect.objectContaining({ id: "7", porGrabar: true }));
  });

  it.each([true, false])("sin internet el botón no recarga, que dejaba la página de error del navegador: lo dice y se queda (%s)", async (vuelve) => {
    repone = vuelve;
    const d = await sortearHasta("error"), { cuandoSeVa } = await import("../se-va"), seFue = vi.fn(), dice = boton().textContent;
    cuandoSeVa(seFue);
    void d.draw();
    await vi.waitFor(() => expect(grab().textContent).toBe(`No tenés internet. Cuando vuelva, tocá ${dice} otra vez.`), ESPERA);
    expect([seFue.mock.calls.length, location.hash, boton().textContent, boton().disabled]).toEqual([0, "", dice, false]);
    vi.stubGlobal("fetch", async () => new Response(null));
    // Volvió: la línea dice otra vez lo que falta, y no que no hay internet.
    await hastaQue(() => expect(grab().textContent).toBe(vuelve ? T.es.grabOtraVersion : T.es.grabDesdeMis));
    void d.draw();
    await vi.waitFor(() => expect(seFue).toHaveBeenCalledTimes(1), ESPERA);
    expect(location.hash).toBe(vuelve ? "" : "#mis-sorteos");
  });

  it("con premios por salir no ofrece recargar delante de la sala: lo dice con calma, y el botón sale con el último", async () => {
    const d = await sellar(), { app } = await import("../state");
    if (app.frozen) app.frozen.numWinners = 2;
    void d.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1), ESPERA);
    h.fin?.();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabFaltaGuardar), ESPERA);
    expect(app.drawn?.revelados).toBe(1);
    expect([grab().dataset.grabacion, grab().className, boton().textContent]).toEqual(["en-la-pagina", "txstatus", T.es.drawnDone]);
    d.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2), ESPERA);
    h.fin?.();
    await vi.waitFor(() => expect(grab().textContent).toBe(T.es.grabOtraVersion), ESPERA);
    expect([boton().textContent, boton().disabled]).toEqual(["Recargar", false]);
  });

  it("porque se cortó internet: es lo de siempre, se guarda solo", async () => {
    nueva.mockResolvedValue(false);
    await sortearHasta("pendiente");
    expect(grab().textContent).toBe(T.es.grabPendiente);
    expect(yaSeDijo).not.toHaveBeenCalled();
  });

  it("con internet andando, la primera vez no promete que se guarda solo: dice que falta, y prueba una vez más", async () => {
    nueva.mockResolvedValue(false);
    vi.stubGlobal("fetch", async () => new Response(null));
    await sortearHasta("pendiente");
    expect(grab().textContent).toBe(T.es.grabFaltaGuardar);
    expect([boton().textContent, boton().disabled]).toEqual([T.es.grabReintentar, false]);
  });

  it("si con internet andando la vuelta de cada minuto tampoco lo baja, el navegador se quedó con el fallo: ofrece recargar", async () => {
    nueva.mockResolvedValue(false);
    await sortearHasta("pendiente");
    vi.stubGlobal("fetch", async () => new Response(null));
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("error"));
    expect(grab().textContent).toBe(T.es.grabFaltaRecargar);
    expect(boton().textContent).toBe("Recargar");
    expect(yaSeDijo).not.toHaveBeenCalled();
  });
});

describe("un sorteo ya grabado por otro", () => {
  it("si leerlo todavía no contesta, queda por guardar con la línea calma, sin error ni otra página", async () => {
    await sortearHasta("pendiente");
    expect(grab().textContent).toBe(T.es.grabPendiente);
    expect(grab().className).not.toMatch(/\bbad\b/);
    // Ni "Ver este sorteo" ni el aviso de que ya tiene ganador: el ganador es este y se confirma solo.
    expect(boton().textContent).toBe(T.es.grabReintentar);
    expect(grab().textContent).not.toContain(T.es["errAnchor.alreadyDrawn"]);
  });

  it("cuando se deja leer con los mismos ganadores, cuenta como guardado, sin otra firma", async () => {
    const { REINTENTO_DE_LA_GRABACION_MS } = await sortearHasta("pendiente");
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    // Lo grabado ya se deja leer: es el mismo resultado que vio la sala.
    h.readDraw.mockResolvedValue({ winners: [...ESPERADOS], randomness: V.quicknet.randomness });
    await vi.advanceTimersByTimeAsync(REINTENTO_DE_LA_GRABACION_MS - 5_000);
    expect(grab().dataset.grabacion).toBe("pendiente");
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(grab().textContent).toContain(String(T.es.grabGuardado));
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(boton().textContent).toBe(T.es.drawnDone);
    await vi.waitFor(() => expect(h.remember).toHaveBeenLastCalledWith(expect.objectContaining({ id: "7", porGrabar: false })), ESPERA);
  });

  it("mientras no se deja leer, los reintentos solos solo leen: un servidor atrasado no hace pedir otra firma", async () => {
    await sortearHasta("pendiente");
    // El próximo intento de mandarlo pasaría: ese servidor todavía no ve el sorteo grabado.
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness });
    const lecturas = h.readDraw.mock.calls.length;
    await hastaQue(() => expect(h.readDraw.mock.calls.length).toBeGreaterThan(lecturas));
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(grab().dataset.grabacion).toBe("pendiente");
  });

  it("si después de dos lecturas sigue sin dejarse leer, deja de esperar y ofrece ver el sorteo grabado", async () => {
    const { LECTURAS_DE_LO_GRABADO } = await sortearHasta("pendiente");
    expect(LECTURAS_DE_LO_GRABADO).toBe(2);
    // La salida (Ver este sorteo) no tarda más que esos dos minutos, con un paso de reloj de holgura.
    let pasados = 0;
    await hastaQue(() => {
      pasados += 10_000;
      expect(grab().dataset.grabacion).toBe("recuperar");
    });
    expect(pasados).toBeLessThanOrEqual(180_000);
    await vi.waitFor(() => expect(boton().textContent).toBe(T.es.drawConsultar), ESPERA);
    expect(grab().textContent).toContain(T.es["errAnchor.alreadyDrawn"]);
    // Ya está en la red y solo queda mirarlo: la cuenta de quien salió en otra pestaña no se queda por él (#718).
    const { hayAlgoPorGuardar } = await import("./grabacion-en-curso");
    await vi.waitFor(() => expect(hayAlgoPorGuardar("GAAA")).toBe(false), ESPERA);
    const lecturas = h.readDraw.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(h.readDraw).toHaveBeenCalledTimes(lecturas);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("si la red no lo encuentra y no se sabe si llegó, solo queda verlo: la cuenta de quien salió no se queda por él (#718)", async () => {
    h.drawOnChain.mockReset().mockRejectedValue(new Error("HostError: Error(Contract, #1)"));
    const { hayAlgoPorGuardar } = await import("./grabacion-en-curso");
    await sortearHasta("recuperar");
    await vi.waitFor(() => expect(boton().textContent).toBe(T.es.drawConsultar), ESPERA);
    await vi.waitFor(() => expect(hayAlgoPorGuardar("GAAA")).toBe(false), ESPERA);
  });

  it("Ver este sorteo abre el comprobante en otra pestaña y la herramienta sigue donde estaba", async () => {
    const d = await sortearHasta("pendiente");
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("recuperar"));
    await vi.waitFor(() => expect(boton().textContent).toBe(T.es.drawConsultar), ESPERA);
    const state = await import("../state");
    const sello = state.app.frozen;
    await d.draw();
    // Pide abrir el comprobante de este sorteo (en otra pestaña, o en la misma si el navegador no la abre) una sola vez, y
    // la herramienta no rehace nada: el mismo sello y el mismo botón.
    expect(h.abrir).toHaveBeenCalledTimes(1);
    expect(h.abrir).toHaveBeenCalledWith("https://comprobante.test/?terminar#1");
    expect(state.app.frozen).toBe(sello);
    expect(boton().textContent).toBe(T.es.drawConsultar);
  });

  it("al volver a la pestaña mira el sorteo otra vez y, si ya quedó grabado, lo dice guardado", async () => {
    await sortearHasta("pendiente");
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("recuperar"));
    await vi.waitFor(() => expect(boton().textContent).toBe(T.es.drawConsultar), ESPERA);
    // En el comprobante, otra persona lo terminó: ahora se deja leer con los mismos ganadores.
    h.readDraw.mockResolvedValue({ winners: [...ESPERADOS], randomness: V.quicknet.randomness });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("guardado"), ESPERA);
    expect(boton().textContent).toBe(T.es.drawnDone);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("si el mismo sorteo vuelve a quedar sin confirmar, se mira una sola vez al volver a la pestaña", async () => {
    const puestos = new Set<unknown>();
    const poner = document.addEventListener.bind(document);
    const sacar = document.removeEventListener.bind(document);
    // Solo los de este sorteo: los que se ponen y se sacan desde acá, con el sorteo ya jugado.
    const d = await sortearHasta("pendiente");
    vi.spyOn(document, "addEventListener").mockImplementation(((tipo: string, fn: EventListener, o?: unknown) => {
      if (tipo === "visibilitychange") puestos.add(fn);
      poner(tipo, fn, o as never);
    }) as typeof document.addEventListener);
    vi.spyOn(document, "removeEventListener").mockImplementation(((tipo: string, fn: EventListener, o?: unknown) => {
      if (tipo === "visibilitychange") puestos.delete(fn);
      sacar(tipo, fn, o as never);
    }) as typeof document.removeEventListener);
    try {
      await hastaQue(() => expect(grab().dataset.grabacion).toBe("recuperar"));
      await vi.waitFor(() => expect(boton().textContent).toBe(T.es.drawConsultar), ESPERA);
      await vi.waitFor(() => expect(puestos.size).toBe(1), ESPERA);
      // La pantalla pasa un momento por otro sorteo, y vuelve a probar este: queda otra vez sin confirmar.
      const state = await import("../state");
      const sello = state.app.frozen;
      state.app.frozen = { ...sello } as never;
      await d.draw();
      state.app.frozen = sello;
      h.abrir.mockReset();
      void d.draw();
      await vi.waitFor(() => expect(grab().dataset.grabacion).toBe("pendiente"), ESPERA);
      await hastaQue(() => expect(grab().dataset.grabacion).toBe("recuperar"));
      await vi.waitFor(() => expect(boton().textContent).toBe(T.es.drawConsultar), ESPERA);
      expect(h.abrir).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(puestos.size).toBe(1), ESPERA);
      const lecturas = h.readDraw.mock.calls.length;
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.waitFor(() => expect(h.readDraw.mock.calls.length).toBe(lecturas + 1), ESPERA);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("si lo grabado tiene otros ganadores, lo dice como error grave y no lo da por guardado", async () => {
    await sortearHasta("pendiente");
    const otros = ESPERADOS.map((i) => (i + 1) % V.list.length);
    h.readDraw.mockResolvedValue({ winners: otros, randomness: V.quicknet.randomness });
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("no-coincide"));
    expect(grab().textContent).toBe(T.es.grabNoCoincide);
    // Ya no hay nada que guardar: el botón no queda ofreciéndolo.
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toBe(T.es.drawnDone);
    await vi.waitFor(() => expect(h.remember).toHaveBeenLastCalledWith(expect.objectContaining({ id: "7", noCoincide: true })), ESPERA);
  });

  it("con el portero caído, si otro lo graba mientras tanto, la página se entera leyendo, sin preguntarle al portero", async () => {
    h.red = "mainnet";
    // El sorteo no está grabado todavía: el portero no contesta y no se pide ninguna firma.
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness });
    await sortearHasta("pendiente");
    expect(h.drawOnChain).not.toHaveBeenCalled();
    // Lo graba otro (el servidor, Mis sorteos en otra pestaña): el reintento solo lo lee antes de preguntar nada.
    h.readDraw.mockResolvedValue({ winners: [...ESPERADOS], randomness: V.quicknet.randomness });
    const consultas = h.consultas;
    await hastaQue(() => expect(grab().dataset.grabacion).toBe("guardado"));
    expect(h.consultas).toBe(consultas);
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });
});
