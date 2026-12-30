// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "Ver de nuevo con otro juego" y "Probar otro juego" (`verDeNuevo` en draw.ts): el mismo resultado, contado por otro
 * juego. Lo que importa es lo que NO hace: no sortea, no graba, no toca la cadena, no cuenta ni vuelve a revelar, y
 * le pasa al juego los mismos ganadores y la misma ronda.
 */

const h = vi.hoisted(() => ({
  drawOnChain: vi.fn(),
  readDraw: vi.fn(),
  contar: vi.fn(),
  juego: vi.fn(),
  /** Cuántos premios quedan después de cada show, como lo sabe el juego al arrancar. */
  faltan: [] as number[],
  orden: [] as string[],
  alElegir: null as ((g: string) => void) | null,
  alCerrar: null as (() => Promise<void>) | null,
}));

vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async () => undefined,
  existenciaDelSorteo: async () => "presente",
  limpiarDetalle: () => undefined,
  readDraw: (...a: unknown[]) => h.readDraw(...a),
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: (...a: unknown[]) => h.contar(...a), contarPractica: (...a: unknown[]) => h.contar(...a), errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("./freeze", () => ({
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
  alElegirDespuesDelResultado: (f: (g: string) => void) => (h.alElegir = f),
  irAlSelectorParaOtro: () => h.orden.push("selector"),
  juegoParaVerDeNuevo: async (g: string) => {
    h.orden.push(`juego:${g}`);
    const { app } = await import("../state");
    app.game = g as never;
  },
  marcarShow: (en: boolean) => h.orden.push(en ? "show" : "fin"),
  pintarNotaDelJuego: () => h.orden.push("nota"),
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => false }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => undefined }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, rutaDe: () => "" }));
// El show sin WebGL (`games/mundo/`): el "juego" solo anota con qué lo llamaron y termina.
vi.mock("../games/mundo", () => ({
  mundoShow: async (_g: string, names: string[], winners: number[], beacon: { round: number }, fin: () => void) => {
    h.juego(names, winners, beacon.round);
    h.faltan.push((await import("../games/vineta/chau")).losQueFaltan(winners.length));
    if (h.alCerrar) await h.alCerrar();
    // Como los juegos de verdad: se esconde el estadio y se avisa en el mismo instante.
    document.getElementById("stadium")?.style.setProperty("display", "none");
    fin();
  },
}));

const BEACON = { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) };

async function prepararEstado(): Promise<{ drawn: unknown }> {
  const { app } = await import("../state");
  app.frozen = { names: ["Ana", "Beto", "Carla"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 777, raffleId: 5n } as never;
  app.drawn = { beacon: BEACON, winners: [2] } as never;
  app.game = "race";
  return { drawn: app.drawn };
}

beforeEach(() => {
  vi.resetModules();
  for (const m of [h.drawOnChain, h.readDraw, h.contar, h.juego]) m.mockReset();
  h.orden = [];
  h.faltan = [];
  h.alElegir = null;
  document.body.innerHTML = `<button id="btn-draw"></button><div id="draw-status"></div><div id="winner-cards">Carla</div><div id="leyenda-box"></div><div id="lore-box"></div><button id="btn-replay"></button><button id="btn-otro-juego"></button>`;
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("sin red: verDeNuevo no la toca"));
  history.replaceState(null, "", "/?instant=1");
});

describe("al terminar, el teclado vuelve a la página que el juego tapaba", () => {
  const enfocar = HTMLElement.prototype.focus;
  const conInert = (e: Element): boolean => e.closest("[inert]") !== null;
  let soltar = (): void => undefined;
  beforeEach(async () => {
    document.body.innerHTML = `<main id="pagina">${document.body.innerHTML}<button id="mundo-juego">Sapo</button></main><div id="stadium" style="display:none"></div>`;
    // Como en el navegador: lo que está apagado con `inert` no recibe el foco. jsdom no lo cuida.
    HTMLElement.prototype.focus = function (this: HTMLElement, o?: FocusOptions) {
      if (!conInert(this)) enfocar.call(this, o);
    };
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get: () => document.body });
    const { cuidarLoTapado } = await import("./lo-tapado");
    soltar = cuidarLoTapado();
    const estadio = document.getElementById("stadium") as HTMLElement;
    h.juego.mockImplementation(() => void (estadio.style.display = "block"));
    h.alCerrar = async () => {
      // El juego se ve un rato, y la página de atrás queda apagada.
      await vi.waitFor(() => expect(conInert(document.getElementById("mundo-juego") as HTMLElement)).toBe(true));
      (document.activeElement as HTMLElement).blur();
    };
  });
  afterEach(() => {
    soltar();
    h.alCerrar = null;
    HTMLElement.prototype.focus = enfocar;
    Reflect.deleteProperty(HTMLElement.prototype, "offsetParent");
  });

  it("vuelve a quien lo pidió", async () => {
    await prepararEstado();
    const { verDeNuevo } = await import("./draw");
    document.getElementById("mundo-juego")?.focus();
    verDeNuevo("sapo");
    await vi.waitFor(() => expect(h.orden).toContain("fin"));
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("mundo-juego"));
  });

  it("también con la escena de quien ganó, que se cierra un instante después del juego", async () => {
    await prepararEstado();
    const { ponerPantallaDelShow } = await import("./show/enganche"), { verDeNuevo } = await import("./draw");
    const escena = document.createElement("div");
    escena.className = "sala pantalla sg";
    document.body.dataset.mundo = "1";
    ponerPantallaDelShow({
      empieza: () => document.body.append(escena),
      termina: () => queueMicrotask(() => {
        escena.remove();
        document.dispatchEvent(new Event("tinkazo:destapar"));
      }),
      tarjeta: () => undefined,
    } as never);
    try {
      document.getElementById("mundo-juego")?.focus();
      verDeNuevo("sapo");
      await vi.waitFor(() => expect(h.orden).toContain("fin"));
      await vi.waitFor(() => expect(document.activeElement?.id).toBe("mundo-juego"));
    } finally {
      ponerPantallaDelShow(null);
      delete document.body.dataset.mundo;
    }
  });

  it("lo que sigue a un juego encuentra la página ya encendida", async () => {
    await prepararEstado();
    const { showDelEspectador } = await import("./draw");
    const apagada = await new Promise<boolean>((listo) => showDelEspectador(null)?.jugar(() => listo(conInert(document.getElementById("mundo-juego") as HTMLElement))));
    expect(apagada).toBe(false);
  });
});

describe("ver de nuevo con otro juego", () => {
  it("cuenta el mismo resultado por el juego nuevo: mismos ganadores, misma ronda, sin sortear ni grabar", async () => {
    const { drawn } = await prepararEstado();
    const { app } = await import("../state");
    const { verDeNuevo } = await import("./draw");
    verDeNuevo("sapo");
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    expect(h.juego).toHaveBeenCalledWith(["Ana", "Beto", "Carla"], [2], 777);
    // El juego es el nuevo, el resultado es el mismo objeto de antes.
    expect(app.game).toBe("sapo");
    expect(app.drawn).toBe(drawn);
    // Nada de cadena, de red, de contador, ni un ganador nuevo en la página.
    expect(h.drawOnChain).not.toHaveBeenCalled();
    expect(h.readDraw).not.toHaveBeenCalled();
    expect(h.contar).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(document.getElementById("winner-cards")?.textContent).toBe("Carla");
  });

  it("la pantalla nueva del show sabe que es una repetición: no guarda el lugar de un resultado que no llega", async () => {
    await prepararEstado();
    const { app } = await import("../state"), { ponerPantallaDelShow } = await import("./show/enganche"), { verDeNuevo } = await import("./draw");
    const empieza = vi.fn();
    document.body.dataset.mundo = "1";
    ponerPantallaDelShow({ empieza, termina: () => undefined, tarjeta: () => undefined } as never);
    try {
      verDeNuevo();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
      expect(empieza).toHaveBeenLastCalledWith(expect.objectContaining({ ganadores: [2], sinResultado: true }));
      // Con premios distintos, un show por lugar, y todos igual.
      app.frozen = { ...app.frozen, prize: "1.er premio: Bici, 2.º premio: Termo" } as never;
      app.drawn = { beacon: BEACON, winners: [2, 0], revelados: 2 } as never;
      verDeNuevo();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
      expect(empieza.mock.calls.slice(1).map(([s]) => [s.lugar, s.sinResultado])).toEqual([[2, true], [1, true]]);
    } finally {
      ponerPantallaDelShow(null);
      delete document.body.dataset.mundo;
    }
  });

  it("apaga el selector mientras corre el show y lo enciende al terminar", async () => {
    await prepararEstado();
    const { verDeNuevo } = await import("./draw");
    verDeNuevo("sapo");
    await vi.waitFor(() => expect(h.orden).toContain("fin"));
    expect(h.orden.indexOf("show")).toBeGreaterThan(-1);
    expect(h.orden.indexOf("show")).toBeLessThan(h.orden.indexOf("fin"));
  });

  it("sin resultado no hace nada: no hay qué volver a ver", async () => {
    const { app } = await import("../state");
    app.frozen = null;
    app.drawn = null;
    const { verDeNuevo, elegirOtroJuegoParaVer } = await import("./draw");
    verDeNuevo("sapo");
    elegirOtroJuegoParaVer();
    expect(h.juego).not.toHaveBeenCalled();
    expect(h.orden).toEqual([]);
  });

  it("un toque en el selector con el resultado puesto lo vuelve a ver con ese juego", async () => {
    await prepararEstado();
    await import("./draw");
    expect(h.alElegir).toBeTypeOf("function");
    h.alElegir?.("trompo");
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    expect(h.orden).toContain("juego:trompo");
  });

  it("los botones de «otro juego» llevan al selector", async () => {
    await prepararEstado();
    const { elegirOtroJuegoParaVer } = await import("./draw");
    elegirOtroJuegoParaVer();
    expect(h.orden).toEqual(["selector"]);
  });

  it("y con la herramienta nueva a la vista abren la ventana de los juegos, que es donde se eligen", async () => {
    await prepararEstado();
    const { elegirOtroJuegoParaVer } = await import("./draw");
    const nombre = document.createElement("button");
    nombre.id = "mundo-juego";
    nombre.addEventListener("click", () => h.orden.push("ventana de juegos"));
    document.body.append(nombre);
    elegirOtroJuegoParaVer();
    expect(h.orden, "sin la herramienta nueva, solo el selector").toEqual(["selector"]);
    document.body.setAttribute("data-mundo-vivo", "");
    h.orden.length = 0;
    elegirOtroJuegoParaVer();
    expect(h.orden).toEqual(["selector", "ventana de juegos"]);
    expect(document.activeElement, "la ventana devuelve el foco a quien lo tenía al abrirse").toBe(nombre);
    document.body.removeAttribute("data-mundo-vivo");
    nombre.remove();
  });

  it("repite los lugares que la sala ya vio: uno de tres, dos de tres, y sin la progresión de a uno, todos (issue 424)", async () => {
    const { app } = await import("../state");
    const { verDeNuevo } = await import("./draw");
    app.frozen = { names: ["Ana", "Beto", "Carla", "Dani", "Eva"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 777, raffleId: 5n } as never;
    app.game = "race";
    const { losQueFaltan } = await import("../games/vineta/chau");
    for (const [revelados, esperados, faltan] of [[1, [2], 2], [2, [2, 0], 1], [3, [2, 0, 4], 0], [undefined, [2, 0, 4], 0]] as const) {
      h.faltan = [];
      app.drawn = { beacon: BEACON, winners: [2, 0, 4], ...(revelados !== undefined ? { revelados } : {}) } as never;
      h.juego.mockReset();
      verDeNuevo();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
      expect(h.juego, `revelados ${String(revelados)}`).toHaveBeenCalledWith(["Ana", "Beto", "Carla", "Dani", "Eva"], [...esperados], 777);
      // Quien no ganó esos sigue en juego para los que faltan: el juego no lo despide.
      await vi.waitFor(() => expect(h.faltan).toEqual([faltan]));
      await vi.waitFor(() => expect((document.getElementById("btn-replay") as HTMLButtonElement).disabled).toBe(false));
      expect(losQueFaltan(1)).toBe(0);
      // El resultado no cambia: solo lo que se vuelve a mostrar.
      expect((app.drawn as unknown as { winners: number[] }).winners).toEqual([2, 0, 4]);
    }
  });

  it("con premios distintos repite en el orden en que la sala los vio, un show por lugar y sin quienes ya ganaron (issue #630)", async () => {
    const { app } = await import("../state");
    const { verDeNuevo } = await import("./draw");
    const nombres = ["Ana", "Beto", "Carla", "Dani", "Eva"];
    app.frozen = { names: nombres, listHash: "00".repeat(32), ts: 1, at: "", prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", round: 777, raffleId: 5n } as never;
    app.game = "race";
    // El lugar 3 lo ganó Eva, el 2 Ana y el 1 Carla. La sala los ve del 3 al 1.
    const shows = {
      1: [[nombres, [4]]],
      2: [[nombres, [4]], [["Ana", "Beto", "Carla", "Dani"], [0]]],
      3: [[nombres, [4]], [["Ana", "Beto", "Carla", "Dani"], [0]], [["Beto", "Carla", "Dani"], [1]]],
    } as const;
    for (const revelados of [1, 2, 3] as const) {
      app.drawn = { beacon: BEACON, winners: [2, 0, 4], revelados } as never;
      h.juego.mockReset();
      verDeNuevo();
      const esperados = shows[revelados];
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(esperados.length));
      esperados.forEach(([lista, ganador], j) => expect(h.juego.mock.calls[j], `revelados ${revelados}, show ${j + 1}`).toEqual([[...lista], [...ganador], 777]));
      // La repetición terminó: se puede volver a ver.
      await vi.waitFor(() => expect((document.getElementById("btn-replay") as HTMLButtonElement).disabled).toBe(false));
    }
  });

  it("con una sola persona en juego, ese premio gana sola: sin show con quienes ya ganaron (issue #630)", async () => {
    const { app } = await import("../state");
    const { verDeNuevo } = await import("./draw");
    app.frozen = { names: ["Ana", "Beto", "Carla"], listHash: "00".repeat(32), ts: 1, at: "", prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro", round: 777, raffleId: 5n } as never;
    app.drawn = { beacon: BEACON, winners: [2, 0, 1], revelados: 3 } as never;
    app.game = "race";
    verDeNuevo();
    await vi.waitFor(() => expect((document.getElementById("btn-replay") as HTMLButtonElement).disabled).toBe(false));
    // El lugar 3 (Beto) con los tres y el 2 (Ana) sin Beto. El 1 (Carla) queda sola: no hay juego.
    expect(h.juego.mock.calls).toEqual([
      [["Ana", "Beto", "Carla"], [1], 777],
      [["Ana", "Carla"], [0], 777],
    ]);
  });

  it("un show a la vez: mientras uno corre, otro toque no monta un segundo", async () => {
    await prepararEstado();
    // El primer juego no termina hasta que se lo diga la prueba.
    let terminar: () => void = () => undefined;
    vi.doMock("../games/mundo", () => ({
      mundoShow: async (_g: string, _n: string[], _w: number[], b: { round: number }, fin: () => void) => {
        h.juego(b.round);
        terminar = fin;
      },
    }));
    const { verDeNuevo } = await import("./draw");
    verDeNuevo("sapo");
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    verDeNuevo("trompo");
    await new Promise((r) => setTimeout(r, 20));
    expect(h.juego).toHaveBeenCalledTimes(1);
    terminar();
    vi.doUnmock("../games/mundo");
  });
});
