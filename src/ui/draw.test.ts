// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Issue #102: «Siguiente premio» de a un lugar.
 *
 * Con más de un lugar sellado, el primer show muestra solo el primer lugar y «Siguiente premio»
 * muestra el que sigue del mismo resultado, con su show, sin sellar de nuevo. Al terminar los
 * lugares sellados, vuelve a lo de hoy: sellar entre quienes quedan. La lógica pura de la
 * progresión se prueba acá; el flujo de la sala (qué muestra y cuándo no sella), con la pantalla.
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
  /** El lugar del show que el juego ve al arrancar (`lugarDelShow`, issue 424). */
  lugares: [] as unknown[],
  fin: null as null | (() => void),
  unfreeze: vi.fn(),
  fetchRound: vi.fn(),
  /** La tarjeta de cómo se juega (`showGameCard`): sus argumentos, y no se muestra. */
  tarjeta: vi.fn(),
  /** El sello es el de una campaña (`en-curso.ts`). */
  campana: false,
  /** La sala mostró el QR de quien mira (`hayEspectadores`), y a quién le escribe los lugares (`seguirLosLugares`). */
  espectadores: false,
  seguir: vi.fn(),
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
  unfreeze: (...a: unknown[]) => h.unfreeze(...a),
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: (...a: unknown[]) => h.tarjeta(...a) }));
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
  esSorteoDeCampana: (raffleId: bigint | undefined) => h.campana && raffleId === 7n,
}));
vi.mock("./espectadores-de-la-sala", async (orig) => {
  const real = await orig<typeof import("./espectadores-de-la-sala")>();
  return { ...real, hayEspectadores: (...a: Parameters<typeof real.hayEspectadores>) => h.espectadores || real.hayEspectadores(...a) };
});
vi.mock("./corona-de-la-sala", () => ({
  marcarLaCorona: async () => 0,
  seguirMarcando: () => ({ todos: () => true, listo: Promise.resolve() }),
  seguirLosLugares: (...a: unknown[]) => {
    h.seguir(...a);
    return { todos: () => true, listo: Promise.resolve() };
  },
}));
vi.mock("./campana-resultado-real", () => ({ alRevelarReal: () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  playPixi: async (_g: unknown, _n: unknown, winners: number[], _b: unknown, fin: () => void) => {
    h.fin = fin;
    // Lo que el juego ve al arrancar: el estado de esta carga de módulos (las pruebas los recargan en cada caso).
    const { lugarDelShow } = await import("../state");
    h.lugares.push(lugarDelShow());
    h.juego([...winners]);
    return true;
  },
}));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const TX = "cd".repeat(32);
/** Un resultado de 3 lugares (la sala ve uno por vez). El orden de `winners` es el orden de los premios. */
const ESPERADOS = V.cases.find((c) => c.k === 3)?.winners ?? [];
const P1 = ESPERADOS[0] ?? -1;
const P2 = ESPERADOS[1] ?? -1;
const P3 = ESPERADOS[2] ?? -1;
const N1 = V.list[P1] ?? "";
const N2 = V.list[P2] ?? "";
const N3 = V.list[P3] ?? "";

/** Un sello confirmado con la lista y la ronda de los vectores, con la cantidad sellada de lugares. */
async function sellarCon(numWinners: number, prize = "Una pizza"): Promise<typeof import("../state")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize, round: V.quicknet.round, numWinners, raffleId: 7n } as never;
  return state;
}

const cards = (): string => document.getElementById("winner-cards")?.textContent ?? "";

beforeEach(() => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  h.drawOnChain.mockReset().mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
  h.juego.mockReset();
  h.lugares = [];
  h.unfreeze.mockReset();
  h.fin = null;
  h.campana = false;
  h.espectadores = false;
  h.seguir.mockReset();
  h.tarjeta.mockReset().mockReturnValue(null);
  h.fetchRound.mockReset().mockResolvedValue({ round: V.quicknet.round, signature: V.quicknet.signature });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

describe("la lógica pura de la progresión de lugares", () => {
  const w = [10, 3, 7];
  it("el lugar que sigue avanza de a uno, en el orden de `winners`", async () => {
    const { lugarQueSigue } = await import("./draw");
    expect(lugarQueSigue(w, 0)).toEqual({ indice: 0, lugar: 1, total: 3 });
    expect(lugarQueSigue(w, 1)).toEqual({ indice: 1, lugar: 2, total: 3 });
    expect(lugarQueSigue(w, 2)).toEqual({ indice: 2, lugar: 3, total: 3 });
  });

  it("sin lugares por mostrar, «Siguiente premio» vuelve a sellar entre quienes quedan", async () => {
    const { lugarQueSigue, lugaresSinMostrar } = await import("./draw");
    expect(lugarQueSigue(w, 3)).toBeNull();
    expect(lugarQueSigue(w, 99)).toBeNull();
    expect(lugaresSinMostrar(w, 3)).toBe(0);
    expect(lugaresSinMostrar(w, 99)).toBe(0);
  });

  it("sin la progresión en marcha no hay lugar que seguir: es el comportamiento de antes", async () => {
    const { lugarQueSigue, lugaresSinMostrar } = await import("./draw");
    expect(lugarQueSigue(w, undefined)).toBeNull();
    expect(lugaresSinMostrar(w, undefined)).toBe(0);
  });

  it("con un solo lugar sellado no hay progresión: se muestra y se pasa al próximo sello", async () => {
    const { lugarQueSigue } = await import("./draw");
    expect(lugarQueSigue([9], 0)).toBeNull();
    expect(lugarQueSigue([9], 1)).toBeNull();
  });

  it("sin un sorteo sellado, ningún lugar dice premio", async () => {
    const { premioDelLugar } = await import("./draw");
    expect(premioDelLugar(1)).toBe("");
    expect(premioDelLugar(2)).toBe("");
  });

  it("con un premio por lugar sellado, cada lugar dice el suyo y uno sin premio no dice nada", async () => {
    await sellarCon(3, "1.er premio: Bici, 3.er premio: Libro");
    const { premioDelLugar } = await import("./draw");
    expect([1, 2, 3].map(premioDelLugar)).toEqual(["Bici", "", "Libro"]);
  });

  it("con un solo premio para todos, ningún lugar dice premio, como antes", async () => {
    await sellarCon(3);
    const { premioDelLugar } = await import("./draw");
    expect(premioDelLugar(2)).toBe("");
  });
});

describe("un sello con tres lugares y un premio por lugar", () => {
  it("la línea del lugar y la tarjeta dicen el premio del lugar que la sala está viendo", async () => {
    await sellarCon(3, "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro");
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(document.getElementById("lugar-actual")?.textContent).toBe("Lugar 1 de 3: Bici");
    expect(cards()).toContain("Se lleva: Bici");
    expect(cards()).not.toContain("Termo");
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("lugar-actual")?.textContent).toBe("Lugar 2 de 3: Termo"));
    expect(cards()).toContain("2.º premio: Termo");
    expect(cards()).not.toContain("#2");
    expect(cards()).not.toContain("Libro");
  });

  it("la tarjeta de cómo se juega dice el premio del lugar que se juega, no el de los tres", async () => {
    await sellarCon(3, "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro");
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    // El premio es el sexto argumento de `showGameCard`.
    expect(h.tarjeta.mock.calls[0]?.[5]).toBe("Bici");
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    expect(h.tarjeta.mock.calls.at(-1)?.[5]).toBe("Termo");
  });

  it("con un solo premio para todos, la tarjeta dice ese premio entero, como siempre", async () => {
    await sellarCon(3, "Una pizza");
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(h.tarjeta.mock.calls[0]?.[5]).toBe("Una pizza");
  });
});

describe("un sello con tres lugares", () => {
  it("el primer show muestra solo el primer lugar, con el contador y la línea de la verdad", async () => {
    const { app } = await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    // Solo el primer lugar en la pantalla, aunque el resultado ya trae los tres.
    expect(h.juego).toHaveBeenCalledWith([P1]);
    expect(app.drawn?.winners).toEqual(ESPERADOS);
    expect(app.drawn?.revelados).toBe(1);
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(cards()).not.toContain(N2);
    expect(document.getElementById("lugar-actual")?.textContent).toMatch(/1 de 3/);
    expect(document.getElementById("lugar-actual")?.style.display).not.toBe("none");
    // La verdad a la sala, en corto: los lugares ya están decididos, nadie los elige después.
    const fijos = document.getElementById("lugares-fijos");
    expect(fijos?.style.display).not.toBe("none");
    expect(fijos?.textContent).toMatch(/ya están decididos/);
    // El comprobante ya lleva los tres lugares, en el orden de la sala.
    expect(document.getElementById("proof")?.textContent).toContain(`winners=[${ESPERADOS.join(",")}]`);
    // La fila de lo que sigue habla del lugar que viene, no de las personas del próximo sello.
    expect(document.getElementById("again-left")?.textContent).toMatch(/2 de 3/);
    expect((document.getElementById("btn-again-sin") as HTMLButtonElement).textContent).toBe("Siguiente premio");
  });

  it("«Siguiente premio» muestra el segundo y después el tercero, sin unfreeze ni sello nuevo", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));

    // Segundo lugar: su show, sin abrir la lista.
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    expect(h.unfreeze).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("lugar-actual")?.textContent).toMatch(/2 de 3/));
    expect(cards()).toContain(N2);
    expect(cards()).not.toContain(N3);
    expect(app.drawn?.revelados).toBe(2);

    // Tercero.
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P3]));
    expect(h.unfreeze).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    // Con el último a la vista ya no falta ninguno: cada tarjeta lleva su número y la línea del lugar se va.
    await vi.waitFor(() => expect(document.getElementById("lugar-actual")?.style.display).toBe("none"));
    expect(cards()).toContain(N3);

    // Al terminar los tres: vuelve a lo de hoy, sellar entre quienes quedan.
    siguientePremio();
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(app.drawn).toBeNull();
    expect((document.getElementById("btn-draw") as HTMLButtonElement).dataset.i).toBe("draw");
  });

  it("con celulares mirando, cada lugar se les escribe recién con su show terminado, y sin celulares no (issue 627)", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    // Sin QR mostrado, nadie a quien escribirle.
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.seguir).not.toHaveBeenCalled();
    // Con el QR mostrado: mientras juega el tercero, todavía nada. Con el show terminado y el lugar a la vista, sí.
    h.espectadores = true;
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P3]));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.seguir).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(h.seguir).toHaveBeenCalledTimes(1));
    expect(h.seguir).toHaveBeenCalledWith(app.frozen, 3);
    expect(cards()).toContain(N3);
  });

  it("la tarjeta del primer show habla de un premio: el cartel del final corona a uno solo", async () => {
    await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    // La primera es la de `sortear`, antes del número: la que la sala lee mientras espera.
    expect(h.tarjeta.mock.calls[0]?.[2]).toBe(1);
  });

  it("desde el segundo lugar, la página encuadra la tarjeta de quien acaba de ganar", async () => {
    const encuadrados: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      encuadrados.push(this);
    };
    await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    // El primero, como siempre: la sección entera.
    await vi.waitFor(() => expect(encuadrados.at(-1)?.id).toBe("sec-draw"));
    const antes = encuadrados.length;
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(encuadrados.length).toBeGreaterThan(antes));
    const ultimo = encuadrados.at(-1);
    expect(ultimo?.classList.contains("winner-card")).toBe(true);
    expect(ultimo?.textContent).toContain(N2);
    expect(ultimo?.textContent).not.toContain(N1);
  });

  it("la vista de la sala vuelve a «Siguiente premio» de siempre cuando se terminan los lugares", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    for (let lugar = 1; lugar <= 3; lugar++) {
      if (lugar > 1) {
        siguientePremio();
        // El show nuevo montó: el `fin` de la prueba es el del lugar de ahora.
        await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(lugar));
      }
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(lugar));
    }
    // Con los tres lugares vistos, la fila vuelve a hablar de personas, como antes de este issue.
    const left = document.getElementById("again-left")?.textContent ?? "";
    expect(left).not.toMatch(/de 3/);
    expect(left).toMatch(/quedan|Quedan/);
  });
});

describe("cada Siguiente premio le dice al juego su lugar (issue 424)", () => {
  it("el juego sabe el lugar y quiénes ganaron antes, solo en Siguiente premio, y al terminar se olvida", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    const state = await import("../state");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    // El primer show es el de siempre: sin lugar.
    expect(h.lugares[0]).toBeNull();
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(state.lugarDelShow()).toBeNull();

    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(h.lugares[1]).toEqual({ lugar: 2, anteriores: [P1], total: 3 });
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    expect(state.lugarDelShow()).toBeNull();

    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    expect(h.lugares[2]).toEqual({ lugar: 3, anteriores: [P1, P2], total: 3 });
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    expect(state.lugarDelShow()).toBeNull();
  });

  it("Ver de nuevo repite los lugares que la sala ya vio, sin lugar del show", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio, verDeNuevo } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    // Con 1 de 3 a la vista, juega uno.
    verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(h.juego).toHaveBeenLastCalledWith([P1]);
    expect(h.lugares[1]).toBeNull();
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(1));
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    // Con 2 de 3, juega dos: los que la sala ya vio, nunca el que todavía espera.
    verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(4));
    expect(h.juego).toHaveBeenLastCalledWith([P1, P2]);
    expect(h.lugares[3]).toBeNull();
  });

  it("la campaña, Ver de nuevo y un solo lugar juegan sin lugar", async () => {
    h.campana = true;
    await sellarCon(3);
    const { draw, verDeNuevo } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    expect(h.lugares[0]).toBeNull();
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N3));
    verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(h.lugares[1]).toBeNull();
    // Sin la progresión de a uno, Ver de nuevo juega todos.
    expect(h.juego).toHaveBeenLastCalledWith(ESPERADOS);
  });
});

describe("el sorteo de una campaña con tres premios", () => {
  it("se juega en un solo show con los tres lugares: su panel no tiene «Siguiente premio»", async () => {
    h.campana = true;
    const { app } = await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(h.juego).toHaveBeenCalledWith(ESPERADOS);
    expect(app.drawn?.revelados).toBeUndefined();
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(cards()).toContain(N2);
    expect(cards()).toContain(N3);
    expect(document.getElementById("lugar-actual")?.style.display).toBe("none");
  });

  it("su tarjeta sigue hablando de los tres premios, como el cartel del final", async () => {
    h.campana = true;
    await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(h.tarjeta.mock.calls[0]?.[2]).toBe(3);
  });
});

describe("con un solo lugar sellado no cambia nada", () => {
  it("se muestra como hoy y «Siguiente premio» abre la lista sin el ganador", async () => {
    const { app } = await sellarCon(1);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    expect(app.drawn?.revelados).toBeUndefined();
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    // Sin contador de lugares: no hay de a uno que seguir.
    expect(document.getElementById("lugar-actual")?.style.display).toBe("none");
    // Y «Siguiente premio» vuelve a lo de hoy de una.
    siguientePremio();
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(app.drawn).toBeNull();
  });
});

describe("por qué no hay Otro premio se ve, y lo demás de esa línea queda para el lector", () => {
  it("con una sola persona sin premio la línea lo dice a la vista, con su ícono", async () => {
    const state = await import("../state");
    state.app.drawn = null;
    state.app.frozen = { names: ["Ana Quispe", "Beto Mamani"], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
    h.drawOnChain.mockResolvedValue({ winners: [0], randomness: V.quicknet.randomness, txHash: TX });
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([0]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain("Ana Quispe"));
    const linea = document.getElementById("again-left") as HTMLElement;
    await vi.waitFor(() => expect(linea.textContent).toBe("Queda una sola persona sin premio: para otro sorteo, usá otra lista."));
    expect(linea.classList.contains("sr-only")).toBe(false);
    expect(linea.dataset.ico).toBe("info");
  });

  it("con gente para otro premio, cuántos quedan es para el lector de pantalla", async () => {
    await sellarCon(1);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    const linea = document.getElementById("again-left") as HTMLElement;
    await vi.waitFor(() => expect(linea.textContent).toMatch(/[Qq]uedan/));
    expect(linea.classList.contains("sr-only")).toBe(true);
    expect(linea.dataset.ico).toBeUndefined();
  });
});

describe("con lugares sin mostrar no se pierde a nadie que ya ganó (issue 529)", () => {
  const noEsta = (): number => document.querySelectorAll("#winner-cards [data-ausente]").length;
  const otraLista = (): string | undefined => document.getElementById("btn-again-nueva")?.style.display;
  const linea = (): string => document.getElementById("lugares-fijos")?.textContent ?? "";

  /** Sortea lo sellado y deja a la vista los primeros `vistos` lugares. */
  async function mostrar(vistos: number): Promise<typeof import("./draw")> {
    const m = await import("./draw");
    const { app } = await import("../state");
    await m.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    for (let lugar = 2; lugar <= vistos; lugar++) {
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(lugar));
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(lugar));
    }
    return m;
  }

  it("tres lugares con dos mostrados: ni No está ni Usar otra lista, y una línea dice qué va primero", async () => {
    const { app } = await sellarCon(3);
    const { newDraw } = await mostrar(2);
    expect(cards()).toContain(N2);
    expect(noEsta()).toBe(0);
    expect(otraLista()).toBe("none");
    expect(linea()).toBe("Todos los lugares ya están decididos. Primero se muestran los que faltan.");
    expect(document.querySelector("#mas-resultado > summary")?.textContent ?? "").not.toContain("Otra lista");
    // Tampoco por otro camino: la tercera persona sigue en el resultado.
    newDraw("ausente", 1);
    newDraw("otraLista");
    expect(h.unfreeze).not.toHaveBeenCalled();
    expect(app.drawn?.winners).toEqual(ESPERADOS);
    // El comprobante lleva los tres desde el principio.
    expect(document.getElementById("proof")?.textContent).toContain(`winners=[${ESPERADOS.join(",")}]`);
  });

  it("la línea cambia de idioma con lo demás", async () => {
    await sellarCon(3);
    await mostrar(1);
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(linea()).toBe("Every place is already decided. The ones left are shown first.");
    setLang("es");
    expect(linea()).toContain("Primero se muestran los que faltan.");
  });

  it("con los tres mostrados vuelven No está, en los tres, y Usar otra lista", async () => {
    const { app } = await sellarCon(3);
    const { newDraw } = await mostrar(3);
    expect(noEsta()).toBe(3);
    expect(otraLista()).not.toBe("none");
    expect(linea()).toBe("Todos los lugares ya están decididos.");
    newDraw("ausente", 1);
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(app.drawn).toBeNull();
    // Ninguno de los tres vuelve a la lista del reemplazo.
    const quedan = String(h.unfreeze.mock.calls[0]?.[0]).split("\n");
    for (const n of [N1, N2, N3]) expect(quedan).not.toContain(n);
  });

  it("con un solo lugar no cambia nada: No está y Usar otra lista, como siempre", async () => {
    await sellarCon(1);
    const { newDraw } = await mostrar(1);
    expect(noEsta()).toBe(1);
    expect(otraLista()).not.toBe("none");
    newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });

  it("un orden de turnos sale entero: Usar otra lista queda a la vista", async () => {
    await sellarCon(V.list.length, "Turnos");
    const m = await import("./draw");
    await m.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).not.toBe(""));
    expect(noEsta()).toBe(0);
    expect(otraLista()).not.toBe("none");
    m.newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });

  it("un Amigo secreto sale entero: Usar otra lista es lo único de la fila", async () => {
    await sellarCon(V.list.length, "Amigo secreto");
    const m = await import("./draw");
    await m.draw();
    await vi.waitFor(() => expect(cards()).not.toBe(""));
    expect(noEsta()).toBe(0);
    expect(otraLista()).not.toBe("none");
    m.newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });

  it("un sorteo retomado después de recargar sigue la misma regla", async () => {
    const { app } = await sellarCon(3);
    // Lo que arma `resumeFrozen` (freeze.ts): sin el logo, con la fecha y la transacción del sello.
    app.frozen = { ...(app.frozen as NonNullable<typeof app.frozen>), at: "16/12/2026", sealTx: TX };
    await mostrar(2);
    expect(noEsta()).toBe(0);
    expect(otraLista()).toBe("none");
  });

  it("si lo grabado no coincide, los lugares no se pueden seguir mostrando: Usar otra lista es la salida", async () => {
    h.drawOnChain.mockResolvedValue({ winners: [...ESPERADOS].reverse(), randomness: V.quicknet.randomness, txHash: TX });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { app } = await sellarCon(3);
    const { newDraw } = await mostrar(1);
    await vi.waitFor(() => expect(app.drawn?.noCoincide).toBe(true));
    expect(otraLista()).not.toBe("none");
    newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });
});
