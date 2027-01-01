// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOPE_DEL_3D } from "../games/tope-del-3d";

/**
 * La sala lanzada desde la espera en grande sigue la línea de tiempo común (`draw.ts`): trae el número con el pedido que
 * espera su nacimiento (el ancla), su tarjeta termina y su estadio arranca a la hora fija desde esa llegada, y con
 * celulares mirando graba mientras juega solo si va a la par; si no, después de mostrar quién gana. Sin celulares, como
 * siempre. Con la lista y el número de `docs/vectors.json`.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};

const h = vi.hoisted(() => ({
  drawOnChain: vi.fn(),
  fetchRound: vi.fn(),
  juego: vi.fn(),
  tope: 0,
  fin: null as null | (() => void),
  ancla: null as null | { llegada: number; retenido: boolean; idaYVuelta: number | null; firma: string | null },
  espera: null as null | Promise<unknown>,
  tarjetas: [] as unknown[][],
  horario: vi.fn(),
  show: null as null | Record<string, unknown>,
  alDia: vi.fn(),
  virtual: null as number | null,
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
vi.mock("../reloj-de-la-ronda", async (orig) => ({
  ...(await orig<typeof import("../reloj-de-la-ronda")>()),
  anclaDeLaRondaUnaVez: async () => h.ancla,
  anclaVirtual: () => h.virtual,
}));
vi.mock("../games/en-hora", async (orig) => ({
  ...(await orig<typeof import("../games/en-hora")>()),
  pedirHorario: (...a: unknown[]) => h.horario(...a),
  estadoDelShow: () => h.show,
  ponerseAlDiaAlVolver: () => h.alDia(),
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
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: () => undefined, pintarNotaDelJuego: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({
  CARD_SECONDS: 3.5,
  showGameCard: (...args: unknown[]) => {
    h.tarjetas.push(args);
    h.espera = (args[6] as Promise<unknown> | undefined) ?? null;
    return { ready: Promise.resolve(), hide: () => undefined, update: () => undefined };
  },
}));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void, tope: number) => {
    h.tope = tope;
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
const ESPERADOS = V.cases.find((c) => c.k === 3)?.winners ?? [];
const TX = "cd".repeat(32);
const SHOW_A_LA_PAR = { arranco: true, tardeAlArrancar: 0.05, reanclado: false, atraso: 0, seEscondio: false, oculto: false, retenido: false, retenidoS: 0, coronado: false };

async function sellar(): Promise<typeof import("../state")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.game = "race";
  state.setPace("normal");
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 3, raffleId: 7n } as never;
  return state;
}

/** Que se vio un QR de este sello, con el juego y la duración de la sala. */
async function conCelulares(juego = "race"): Promise<void> {
  const { app } = await import("../state");
  const r = await import("./espectadores-de-la-sala");
  r.anotarQrMostrado(app.frozen as never, juego as never, "normal", { id: "Ab12Cd34", clave: "k".repeat(22), permiso: "p", cambia: false, version: null, largo: 256, n: 1 });
}

beforeEach(async () => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  localStorage.clear();
  h.drawOnChain.mockReset().mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
  h.fetchRound.mockReset().mockResolvedValue({ round: V.quicknet.round, signature: V.quicknet.signature });
  h.juego.mockReset();
  h.horario.mockReset();
  h.fin = null;
  h.espera = null;
  h.tarjetas = [];
  h.show = null;
  h.alDia.mockReset();
  h.ancla = { llegada: 50_000, retenido: true, idaYVuelta: 80, firma: V.quicknet.signature };
  // La hora de la ronda en el reloj monótono de la sala, por la medida de su reloj: su número llegó a horario.
  h.virtual = 50_000 - 30;
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

describe("la sala lanzada desde la espera, a la hora del ancla", () => {
  it("usa el número que llegó con el ancla, y su tarjeta y su estadio van a la hora fija desde esa llegada", async () => {
    await sellar();
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([ESPERADOS[0]]));
    // El número es el del ancla: no se pidió otra vez.
    expect(h.fetchRound).not.toHaveBeenCalled();
    // La tarjeta termina a la llegada más 4,4 s (Normal), y el estadio arranca a esa misma hora.
    expect(await h.espera).toEqual({ terminaEn: 50_000 + 4_400 });
    expect(h.horario).toHaveBeenCalledWith({ inicio: 54_400 }, expect.objectContaining({ alCoronar: expect.any(Function) }));
    // Al 3D se lo espera hasta un segundo después de esa hora, no lo de siempre contado desde ahora (`topeDel3D`).
    expect(performance.now() + h.tope).toBeGreaterThan(54_400);
    expect(performance.now() + h.tope).toBeLessThan(54_400 + 1_500);
    h.fin?.();
    await sorteo;
  });

  it("sin ancla (el servicio que retiene no contestó) trae el número como siempre y cuenta desde su llegada", async () => {
    h.ancla = null;
    await sellar();
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(h.fetchRound).toHaveBeenCalledTimes(1);
    const hora = (await h.espera) as { terminaEn: number };
    expect(hora.terminaEn).toBeGreaterThan(4_000);
    h.fin?.();
    await sorteo;
  });

  it("lanzada con el botón (no adelantada) no lleva hora fija ni horario", async () => {
    await sellar();
    const { draw } = await import("./draw");
    const sorteo = draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(await h.espera).toBeUndefined();
    expect(h.horario).toHaveBeenCalledWith(null, undefined);
    expect(h.tope).toBeGreaterThan(TOPE_DEL_3D - 3_000);
    expect(h.tope).toBeLessThanOrEqual(TOPE_DEL_3D);
    h.fin?.();
    await sorteo;
  });
});

describe("con la cara nueva y las animaciones del sistema apagadas", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_MUNDO", "1");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("la sala tiene su tarjeta, su juego y la hora que se les dice a los celulares, como siempre", async () => {
    const { app } = await sellar();
    const empieza = vi.fn();
    (await import("../juntos/puente")).escucharAlSorteo({ empieza, mostro: vi.fn() });
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([ESPERADOS[0]]));
    expect(h.tarjetas).toHaveLength(1);
    expect(empieza).toHaveBeenCalledWith(app.frozen, 1, 54_400);
    h.fin?.();
    await sorteo;
    expect(document.getElementById("motion-note")?.style.display).toBe("none");
  });

  it("al celular de quien mira le toca la versión tranquila, en el mundo quieto y con su tarjeta, y si después sortea en esa página, el juego (#955)", async () => {
    const state = await sellar();
    const { showALaPar, draw } = await import("./draw");
    showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), deAUno: true });
    expect(h.tarjetas).toHaveLength(1);
    expect([state.skipMotion(), state.showTranquilo()]).toEqual([false, true]);
    const sorteo = draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect([state.skipMotion(), state.showTranquilo()]).toEqual([false, false]);
    h.fin?.();
    await sorteo;
  });
});

describe("el mundo quieto en el celular de quien mira (#955)", () => {
  it("dura lo que el juego de la sala, que con poca gente es más largo: no dice quién gana antes que ella", async () => {
    const mundoShow = vi.fn(async (..._a: unknown[]) => undefined);
    vi.doMock("../games/mundo", () => ({ mundoShow, precargarMundo: () => undefined }));
    vi.stubEnv("VITE_MUNDO", "1");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      const { app } = await sellar(), { showALaPar } = await import("./draw");
      app.drawn = { beacon: { round: V.quicknet.round, signature: V.quicknet.signature, randomness: V.quicknet.randomness }, winners: [...ESPERADOS] } as never;
      const jugar = async (horario: { inicio: number; dura?: number }): Promise<unknown> => {
        mundoShow.mockClear();
        showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), deAUno: true, conTarjeta: false }).jugar({ horario, avisos: {} }, () => undefined);
        await vi.waitFor(() => expect(mundoShow).toHaveBeenCalled());
        return mundoShow.mock.calls[0]?.[5];
      };
      expect(await jugar({ inicio: 50_000, dura: 34.5 })).toBe(34.5);
      // Lo que repasa va a su propio tiempo.
      expect(await jugar({ inicio: 50_000 })).toBeUndefined();
    } finally {
      vi.doUnmock("../games/mundo");
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

describe("con el enlace de la noche, cada show va a una hora que se les dice a los celulares", () => {
  const avisos = { empieza: vi.fn(), seVe: vi.fn(), mostro: vi.fn() };
  const conNoche = async (): Promise<void> => {
    avisos.empieza.mockReset();
    avisos.seVe.mockReset();
    avisos.mostro.mockReset();
    (await import("../juntos/puente")).escucharAlSorteo(avisos);
  };

  it("lanzado desde la espera, avisa la hora del ancla, y que mostró recién cuando se ve quién gana", async () => {
    const { app } = await sellar();
    await conNoche();
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(avisos.empieza).toHaveBeenCalledWith(app.frozen, 1, 54_400);
    expect(avisos.mostro).not.toHaveBeenCalled();
    // El estadio dice que se está por ver quién gana: a los celulares se les avisa antes del cartel.
    expect(avisos.seVe).not.toHaveBeenCalled();
    (h.horario.mock.calls.at(-1)?.[1] as { alVerse: () => void }).alVerse();
    expect(avisos.seVe).toHaveBeenCalledWith(app.frozen, 1);
    expect(avisos.mostro).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(avisos.mostro).toHaveBeenCalledWith(app.frozen, 1));
    await sorteo;
  });

  it("si se corta antes de tener resultado, no dice que mostró a nadie", async () => {
    await sellar();
    await conNoche();
    // Un número que no se puede leer: el sorteo se corta y el botón queda para probar de nuevo.
    h.ancla = { llegada: 50_000, retenido: true, idaYVuelta: 80, firma: "no es una firma" };
    const { draw } = await import("./draw");
    await draw({ adelantado: true });
    expect(document.querySelector<HTMLButtonElement>("#btn-draw")?.disabled).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.juego).not.toHaveBeenCalled();
    expect(avisos.mostro).not.toHaveBeenCalled();
  });

  it("lanzado con el botón también tiene hora: la misma tarjeta entera y la misma cuenta", async () => {
    await sellar();
    await conNoche();
    const { draw } = await import("./draw");
    const antes = performance.now();
    const sorteo = draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    const inicio = (h.horario.mock.calls.at(-1)?.[0] as { inicio: number }).inicio;
    expect(await h.espera).toEqual({ terminaEn: inicio });
    // 3,5 s de lectura desde que abrió la tarjeta, y 3 de cuenta.
    expect(inicio - antes).toBeGreaterThanOrEqual(6_500);
    expect(inicio - antes).toBeLessThan(9_000);
    h.fin?.();
    await sorteo;
  });

  it("Siguiente premio avisa su hora en el mismo toque, y lo que mostró cuando termina", async () => {
    const { app } = await sellar();
    await conNoche();
    const { draw, siguientePremio } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await sorteo;
    const antes = performance.now();
    siguientePremio();
    const [sello, n, inicio] = avisos.empieza.mock.calls.at(-1) as [unknown, number, number];
    expect(sello).toBe(app.frozen);
    expect(n).toBe(2);
    expect(inicio - antes).toBeGreaterThanOrEqual(6_500);
    expect(inicio - antes).toBeLessThan(7_500);
    expect(h.horario).toHaveBeenLastCalledWith({ inicio }, expect.objectContaining({ alCoronar: expect.any(Function) }));
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    (h.horario.mock.calls.at(-1)?.[1] as { alVerse: () => void }).alVerse();
    expect(avisos.seVe).toHaveBeenLastCalledWith(app.frozen, 2);
    expect(avisos.mostro).not.toHaveBeenCalledWith(app.frozen, 2);
    h.fin?.();
    expect(avisos.mostro).toHaveBeenLastCalledWith(app.frozen, 2);
  });

  it("sin él, Siguiente premio va como siempre, sin hora fija", async () => {
    await sellar();
    const { draw, siguientePremio } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await sorteo;
    siguientePremio();
    expect(h.horario).toHaveBeenLastCalledWith(null, undefined);
  });

  it("si avisar falla, el sorteo ni se entera", async () => {
    await sellar();
    (await import("../juntos/puente")).escucharAlSorteo({
      empieza: () => {
        throw new Error("sin internet");
      },
      mostro: () => {
        throw new Error("sin internet");
      },
    });
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([ESPERADOS[0]]));
    h.fin?.();
    await sorteo;
    expect(document.getElementById("winner-box")?.style.display).toBe("block");
  });

  it("el celular juega el show que sigue sin quienes ya ganaron, con el lugar de la sala", async () => {
    const { app } = await sellar();
    app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [...ESPERADOS], revelados: 1 };
    const { showALaPar } = await import("./draw");
    const s = showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), deAUno: true, antes: 1 });
    expect(h.tarjetas.at(-1)?.[12]).toMatchObject({ lugar: 2, total: 3, yaGanaron: [V.list[ESPERADOS[0] as number]] });
    s.jugar({ horario: { inicio: 0, retener: true, alcanzar: true }, avisos: {} }, () => undefined);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    // El juego recibe la lista sin quien ya ganó: el puesto del que sigue se corre con ella.
    const esperado = (ESPERADOS[1] as number) - ((ESPERADOS[0] as number) < (ESPERADOS[1] as number) ? 1 : 0);
    expect(h.juego).toHaveBeenCalledWith([esperado]);
  });

  it("lo que se vio en ese celular queda anotado como en la sala: el comprobante que manda abre con el mismo juego", async () => {
    const { app } = await sellar(), { round, signature, randomness } = V.quicknet;
    vi.stubGlobal("CompressionStream", undefined);
    const [{ showALaPar }, { enlaceDelComprobante }, { separarShow }, { decodeProof }] = await Promise.all([import("./draw"), import("./espectador"), import("./separar-show"), import("../protocol/proof")]);
    const manda = async () => {
      const enlace = await enlaceDelComprobante({ r: round, g: "race", p: "epico", w: 3, n: [...V.list], net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "7", h: 1 } as never, app.drawn!);
      const { show, ritmo } = separarShow(await decodeProof(new URL(enlace).hash));
      return [show, ritmo];
    };
    const mirar = async (antes: number, deAUno: boolean) => {
      showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), deAUno, antes }).jugar({ horario: { inicio: 0, retener: true, alcanzar: true }, avisos: {} }, () => undefined);
      await vi.waitFor(() => expect(h.fin).not.toBeNull());
      h.fin?.();
      h.fin = null;
    };
    app.drawn = { beacon: { round, randomness, signature }, winners: [...ESPERADOS] };
    await mirar(0, false);
    expect(await manda()).toEqual(["1:race.0.1.2", "epico"]);
    // De a uno, los tres. Si llegó tarde no sabe con qué se vio el primero, y no lo inventa.
    app.drawn = { beacon: { round, randomness, signature }, winners: [...ESPERADOS], revelados: 1 };
    for (const antes of [0, 1, 2]) await mirar(antes, true);
    expect(await manda()).toEqual(["1:race.0:race.1:race.2", "epico"]);
    app.drawn = { beacon: { round, randomness, signature }, winners: [...ESPERADOS], revelados: 1 };
    await mirar(1, true);
    expect(await manda()).toEqual([undefined, "epico"]);
    vi.unstubAllGlobals();
  });
});

describe("cuándo graba la sala", () => {
  it("sin celulares mirando, como siempre: mientras juega", async () => {
    await sellar();
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    expect(h.fin).not.toBeNull();
    h.fin?.();
    await sorteo;
  });

  it("con celulares y a la par, también mientras juega, y desde ahí la sala ya no se pausa al esconderse", async () => {
    await sellar();
    await conCelulares();
    h.show = SHOW_A_LA_PAR;
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    // Lo grabado suelta el final de los celulares: si la sala se esconde, al volver se pone al día (`en-hora.ts`).
    expect(h.alDia).toHaveBeenCalled();
    h.fin?.();
    await sorteo;
  });

  for (const [caso, preparar] of [
    ["su número no llegó con el pedido retenido", () => (h.ancla = { llegada: 50_000, retenido: false, idaYVuelta: 80, firma: V.quicknet.signature })],
    ["la ida y vuelta fue larga", () => (h.ancla = { llegada: 50_000, retenido: true, idaYVuelta: 900, firma: V.quicknet.signature })],
    ["su número llegó 1,8 s después de su hora (retenido igual)", () => (h.virtual = 50_000 - 1_800)],
    ["su reloj no se midió con una ronda que nace", () => (h.virtual = null)],
    ["su juego arrancó tarde y se reancló", () => (h.show = { ...SHOW_A_LA_PAR, reanclado: true })],
    ["su pestaña se escondió", () => (h.show = { ...SHOW_A_LA_PAR, seEscondio: true })],
    ["su pestaña está escondida justo al decidir", () => (h.show = { ...SHOW_A_LA_PAR, oculto: true })],
    ["su juego va atrasado", () => (h.show = { ...SHOW_A_LA_PAR, atraso: 0.6 })],
  ] as const) {
    it(`con celulares, si ${caso}, graba recién después de mostrar quién gana`, async () => {
      await sellar();
      await conCelulares();
      h.show = SHOW_A_LA_PAR;
      preparar();
      const { draw } = await import("./draw");
      const sorteo = draw({ adelantado: true });
      await vi.waitFor(() => expect(h.fin).not.toBeNull());
      await new Promise((r) => setTimeout(r, 50));
      expect(h.drawOnChain).not.toHaveBeenCalled();
      // Sin la par, la sala que se esconde sigue pausándose: graba recién después de mostrar quién gana.
      expect(h.alDia).not.toHaveBeenCalled();
      h.fin?.();
      await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
      await sorteo;
    });
  }

  it("con celulares que tienen otro juego (el QR quedó con el de antes), graba después de mostrar quién gana", async () => {
    await sellar();
    await conCelulares("sapo");
    h.show = SHOW_A_LA_PAR;
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.fin).not.toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(h.drawOnChain).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
    await sorteo;
  });

  it("con celulares, mientras la grabación espera, salir de la página pregunta", async () => {
    await sellar();
    await conCelulares();
    h.show = { ...SHOW_A_LA_PAR, reanclado: true };
    const { draw } = await import("./draw");
    const sorteo = draw({ adelantado: true });
    await vi.waitFor(() => expect(h.fin).not.toBeNull());
    const ev = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    h.fin?.();
    await sorteo;
    const despues = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(despues);
    expect(despues.defaultPrevented).toBe(false);
  });
});

describe("el show del celular a la par (showALaPar)", () => {
  /**
   * El estadio avisa que terminó en cualquier cierre: al final del juego, y también si un cuadro falla y se cierra
   * (`cuadro-seguro.ts`) o si el juego no se alcanzó a armar. Con el final retenido, cerrarse no quiere decir que mostró
   * quién gana: el celular tiene que seguir el camino sin show, que espera lo grabado y el final del juego.
   */
  for (const [caso, show, conShow] of [
    ["si el estadio se cierra con el final retenido, antes del cartel, cuenta como sin show", { ...SHOW_A_LA_PAR, retenido: true, coronado: false }, false],
    ["si se cierra con el final suelto pero antes del cartel, también", { ...SHOW_A_LA_PAR, coronado: false }, false],
    ["si se cierra después de mostrar el cartel, hubo show", { ...SHOW_A_LA_PAR, coronado: true }, true],
  ] as const) {
    it(caso, async () => {
      const state = await sellar();
      state.app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [...ESPERADOS] };
      const { showALaPar } = await import("./draw");
      const s = showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined) });
      const alTerminar = vi.fn();
      s.jugar({ horario: { inicio: 0, retener: true, alcanzar: true }, avisos: {} }, alTerminar);
      await vi.waitFor(() => expect(h.fin).not.toBeNull());
      h.show = show;
      h.fin?.();
      expect(alTerminar).toHaveBeenCalledWith(conShow);
    });
  }

  it("cortar un show avisa recién cuando el estadio se cerró: hasta ahí no puede salir otro", async () => {
    const state = await sellar();
    state.app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [...ESPERADOS] };
    const { showALaPar } = await import("./draw");
    const o = { personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined) };
    // Sin haber jugado no hay nada que esperar.
    await showALaPar(o).cancelar();
    const s = showALaPar(o);
    s.jugar({ horario: { inicio: 0, retener: true, alcanzar: true }, avisos: {} }, () => undefined);
    await vi.waitFor(() => expect(h.fin).not.toBeNull());
    const cerrado = vi.fn();
    void Promise.resolve(s.cancelar()).then(cerrado);
    await new Promise((r) => setTimeout(r, 0));
    expect(cerrado).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(cerrado).toHaveBeenCalledTimes(1));
  });

  /**
   * La tarjeta dice lo que la rueda va a hacer (issue 424): el celular de quien mira, sin la marca de que la sala muestra
   * todos en un solo show, gira una vez aunque haya tres premios, y la tarjeta tiene que saberlo. La sala siempre encadena.
   */
  for (const [caso, cadena] of [
    ["el celular del sorteo normal (el enlace sin c) le dice a la tarjeta que la ruleta no encadena", false],
    ["el celular de una campaña (el enlace con c) le dice que sí", true],
  ] as const) {
    it(caso, async () => {
      const state = await sellar();
      state.app.game = "wheel";
      state.setCadenaEnElShow(cadena);
      const { showALaPar } = await import("./draw");
      showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined) });
      expect(h.tarjetas).toHaveLength(1);
      const [juego, , premios, , , , , , , , , encadena] = h.tarjetas[0] ?? [];
      expect(juego).toBe("wheel");
      expect(premios).toBe(3);
      expect(encadena).toBe(cadena);
    });
  }

  it("con los premios de a uno, la tarjeta habla del primer premio y el juego corona solo el primer lugar, como la sala (issue 627)", async () => {
    const state = await sellar();
    state.app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [...ESPERADOS], revelados: 1 };
    const { showALaPar } = await import("./draw");
    const s = showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), deAUno: true });
    expect(h.tarjetas[0]?.[2]).toBe(1);
    s.jugar({ horario: { inicio: 0, retener: true, alcanzar: true }, avisos: {} }, () => undefined);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([ESPERADOS[0]]));
    expect(h.juego).toHaveBeenCalledTimes(1);
  });

  it("con premios distintos, el celular juega el último lugar con su placa, como el primer show de la sala (issue #630)", async () => {
    const state = await sellar();
    const premios = "1.er premio: Bici, 2.º premio: Parlante, 3.er premio: Polera";
    state.app.frozen = { ...(state.app.frozen as object), prize: premios } as never;
    state.app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [...ESPERADOS], revelados: 1 };
    const { showALaPar } = await import("./draw");
    const s = showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), deAUno: true, premio: premios });
    // La tarjeta habla de un premio, el del lugar 3 de 3, como la de la sala (`sortear`).
    expect(h.tarjetas[0]?.[2]).toBe(1);
    expect(h.tarjetas[0]?.[12]).toEqual({ lugar: 3, total: 3, yaGanaron: [] });
    let lugar: unknown = undefined;
    h.juego.mockImplementation(async () => {
      lugar = (await import("../state")).lugarDelShow();
    });
    s.jugar({ horario: { inicio: 0, retener: true, alcanzar: true }, avisos: {} }, () => undefined);
    // Corona al del último lugar, nunca al del premio mayor, y el juego sabe de qué lugar es el show.
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([ESPERADOS[2]]));
    expect(h.juego).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(lugar).toEqual({ lugar: 3, anteriores: [], total: 3 }));
  });

  it("antes de que nazca el número, la tarjeta del celular ya nombra los premios que trae el enlace", async () => {
    const state = await sellar();
    state.app.frozen = null;
    const premio = "1.er premio: Bici, 2.º premio: Parlante, 3.er premio: Polera";
    const { showALaPar } = await import("./draw");
    showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), premio, todos: true });
    expect(h.tarjetas[0]?.[2]).toBe(3);
    expect(h.tarjetas[0]?.[12]).toEqual({ lugar: 0, total: 3, yaGanaron: [], premios: ["Bici", "Parlante", "Polera"] });
    // De a uno, el premio de su lugar.
    showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), premio, deAUno: true });
    expect(h.tarjetas[1]?.[5]).toBe("Polera");
  });

  it("con premios iguales, si los que faltan no incluyen el primero, la tarjeta se entera", async () => {
    const state = await sellar();
    state.app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [...ESPERADOS] };
    const { showALaPar } = await import("./draw");
    showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined), deAUno: true, todos: true, antes: 1, premio: "Polera" });
    expect(h.tarjetas[0]?.[12]).toMatchObject({ lugar: 0, total: 3, sinElPrimero: true });
  });

  it("sin los premios de a uno (una campaña), la tarjeta y el juego llevan los tres lugares, como siempre", async () => {
    const state = await sellar();
    state.app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [...ESPERADOS] };
    const { showALaPar } = await import("./draw");
    const s = showALaPar({ personas: V.list.length, premios: 3, orden: false, resultado: Promise.resolve(undefined) });
    expect(h.tarjetas[0]?.[2]).toBe(3);
    s.jugar({ horario: { inicio: 0, retener: true, alcanzar: true }, avisos: {} }, () => undefined);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([...ESPERADOS]));
  });
});
