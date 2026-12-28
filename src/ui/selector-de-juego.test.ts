// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "../i18n";

/**
 * El selector de juegos y el ensayo (freeze.ts), 4 de noviembre de 2026:
 * - antes del resultado se elige y se cambia, también mientras llega el número;
 * - mientras corre el show el selector está apagado y dice por qué;
 * - con el resultado puesto, un toque en un juego lo vuelve a mostrar con ese juego (y nada más);
 * - sellar en el ensayo pide la pantalla completa en el toque, igual que un sorteo de verdad (`freeze-practica-grande.test.ts` mira el resto).
 */

const h = vi.hoisted(() => ({ ensayo: false, pedir: vi.fn(), nombres: ["Ana", "Beto"], juegos: [] as { game: string; fits: boolean }[], pedidos: [] as unknown[][] }));

vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async () => undefined,
  hideTxStatus: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: async () => {
    throw new Error("boom");
  },
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sello-seguro", async (orig) => ({ ...(await orig<typeof import("./sello-seguro")>()), leerPendiente: () => null, guardarPendiente: () => undefined, sellarSinDuplicar: async () => ({ raffleId: 1n, txHash: "H", round: 1, ts: 1 }) }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 3, enEnsayo: () => h.ensayo, enStand: () => false, sinGrabar: () => h.ensayo }));
vi.mock("./wallet-ui", () => ({ apruebaAMano: () => false, canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./participants", () => ({ cerrarLista: () => undefined, olvidarBorrador: () => undefined, parseNames: () => h.nombres, setList: () => undefined }));
vi.mock("./red", () => ({
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: async () => undefined,
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => true }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: (...a: unknown[]) => h.pedir(...a), soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: (...a: unknown[]) => (h.pedidos.push(a), { games: h.juegos }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

const JUEGOS = ["race", "sapo", "trompo", "chovena", "pinata", "wheel", "quien", "trueque", "teleferico", "oruro", "guajojo", "toborochi"];

function armarPagina(): void {
  document.body.innerHTML =
    `<button id="btn-freeze"></button><input id="prize" value=""><input id="nw" type="number" value="1"><div id="seal-status"></div>` +
    ["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "frozen-ts", "wheel-cap", "juego-actual", "rec-sel-nota"].map((id) => `<div id="${id}"></div>`).join("") +
    `<p id="juego-nota" hidden></p><div id="gamepick">${JUEGOS.map((g) => `<button id="g-${g}"><span>${g}</span></button>`).join("")}</div>`;
  Element.prototype.scrollIntoView = () => undefined;
}

const RESULTADO = { beacon: { round: 1, randomness: "00", signature: "00" }, winners: [0] } as never;

beforeEach(() => {
  vi.resetModules();
  h.ensayo = false;
  h.juegos = [];
  h.pedir.mockReset();
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
});

const nota = (): HTMLElement => document.getElementById("juego-nota") as HTMLElement;
const marcados = (): string[] => [...document.querySelectorAll("#gamepick button.on")].map((b) => b.id);

describe("el selector de juegos", () => {
  it("antes del resultado se elige y se cambia, y no dice nada", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    const { elegirJuego, pintarNotaDelJuego, alElegirDespuesDelResultado } = await import("./freeze");
    const alVer = vi.fn();
    alElegirDespuesDelResultado(alVer);
    elegirJuego("sapo");
    elegirJuego("trompo");
    expect(app.game).toBe("trompo");
    expect(marcados()).toEqual(["g-trompo"]);
    pintarNotaDelJuego();
    expect(nota().hidden).toBe(true);
    expect(alVer).not.toHaveBeenCalled();
  });

  it("junto al botón dice el juego que se va a ver: con más premios que carriles la carrera pasa a la ruleta, y se sabe antes de sortear", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = { names: Array.from({ length: 30 }, (_, i) => `Persona ${i}`), listHash: "ab", ts: 1, at: "", prize: "", round: 77, numWinners: 8 };
    const { elegirJuego, pintarJuego } = await import("./freeze"), dice = () => document.getElementById("juego-actual")?.textContent;
    elegirJuego("race");
    expect(dice()).toBe("race");
    app.frozen = { ...app.frozen, numWinners: 9 };
    pintarJuego();
    expect(dice()).toBe("wheel");
    expect(app.game).toBe("race");
  });

  it("en la espera, con nueve premios, la carrera no se ofrece y queda marcada la que sale", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = { names: Array.from({ length: 30 }, (_, i) => `Persona ${i}`), listHash: "ab", ts: 1, at: "", prize: "", round: 77, numWinners: 9 };
    h.juegos = ["race", "wheel", "pinata"].map((game) => ({ game, fits: true }));
    const { juegosParaElegir } = await import("./freeze"), dice = () => juegosParaElegir().map((o) => [o.game, o.elegido]);
    app.game = "race";
    expect(dice()).toEqual([["wheel", true], ["pinata", false]]);
    app.frozen = { ...app.frozen, numWinners: 8 };
    expect(dice()).toEqual([["race", true], ["wheel", false], ["pinata", false]]);
  });

  it("con la carrera de noche elegida, la espera la nombra a ella y se puede volver a elegir", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = { names: ["Ana", "Beto", "Nora"], listHash: "cd", ts: 1, at: "", prize: "", round: 78, numWinners: 1 };
    h.juegos = ["race", "wheel", "pinata"].map((game) => ({ game, fits: true }));
    const { juegosParaElegir } = await import("./freeze"), dice = () => juegosParaElegir().map((o) => [o.game, o.elegido]);
    app.game = "race";
    expect(dice()).toEqual([["race", true], ["wheel", false], ["pinata", false]]);
    app.game = "salar";
    expect(dice()).toEqual([["race", false], ["salar", true], ["wheel", false], ["pinata", false]]);
    // Va con lo que dice su juego: es la misma carrera.
    const [de, noche] = juegosParaElegir();
    expect({ ...noche, game: "", nombre: "", elegido: false }).toEqual({ ...de, game: "", nombre: "", elegido: false });
    // Se probó otro: sigue ahí para volver.
    app.game = "wheel";
    expect(dice()).toEqual([["race", false], ["salar", false], ["wheel", true], ["pinata", false]]);
    // Con más premios que carriles no se ofrece, y en otra lista tampoco: nadie la eligió.
    app.frozen = { ...app.frozen, names: Array.from({ length: 30 }, (_, i) => `Persona ${i}`), numWinners: 9 };
    app.game = "salar";
    expect(dice()).toEqual([["wheel", true], ["pinata", false]]);
    app.game = "race";
    app.frozen = { names: ["Ana", "Beto"], listHash: "ef", ts: 1, at: "", prize: "", round: 79, numWinners: 1 };
    expect(dice()).toEqual([["race", true], ["wheel", false], ["pinata", false]]);
  });

  it("en la espera de un orden de turnos la recomendación lo sabe, y con premios no", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = { names: ["Ana", "Beto", "Nora"], listHash: "ab", ts: 1, at: "", prize: "Turnos de octubre", round: 77, numWinners: 3 };
    const { juegosParaElegir } = await import("./freeze");
    juegosParaElegir();
    expect(h.pedidos.at(-1)).toEqual([3, 3, true]);
    app.frozen = { ...app.frozen, prize: "Tres poleras" };
    juegosParaElegir();
    expect(h.pedidos.at(-1)).toEqual([3, 3, false]);
  });

  it("con el sorteo mirándose en celulares desde el QR, el juego se cambia igual y el cambio queda anotado", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    app.game = "race";
    app.frozen = { names: ["Ana", "Beto"], listHash: "ab", ts: 1, at: "", prize: "", round: 77, raffleId: 5n };
    const r = await import("./espectadores-de-la-sala");
    r.olvidarEspectadores();
    r.anotarQrMostrado(app.frozen, "race", "normal", { id: "Ab12Cd34", clave: "k".repeat(22), permiso: "p", cambia: false, version: null, largo: 256, n: 1 });
    const avisos: Event[] = [];
    const oir = (e: Event): number => avisos.push(e);
    document.addEventListener("tinkazo:cambio-con-qr", oir);
    const { elegirJuego } = await import("./freeze");
    elegirJuego("sapo");
    document.removeEventListener("tinkazo:cambio-con-qr", oir);
    // Hasta el 16 de noviembre de 2026 quedaba el del QR y la nota decía que no se cambiaba.
    expect(app.game).toBe("sapo");
    expect(marcados()).toEqual(["g-sapo"]);
    expect(nota().hidden).toBe(true);
    // Queda anotado (la sala grabará después de su final) y la espera se entera para publicarlo.
    expect(r.cambioConQr(app.frozen)).toBe(true);
    expect(avisos).toHaveLength(1);
    r.olvidarEspectadores();
  });

  it("mientras corre el show está apagado y dice por qué; los toques no hacen nada", async () => {
    const { app } = await import("../state");
    app.drawn = RESULTADO;
    app.game = "race";
    const { elegirJuego, marcarShow, alElegirDespuesDelResultado } = await import("./freeze");
    const alVer = vi.fn();
    alElegirDespuesDelResultado(alVer);
    marcarShow(true);
    expect(document.getElementById("gamepick")?.hasAttribute("inert")).toBe(true);
    expect(nota().hidden).toBe(false);
    expect(nota().textContent).toBe(t("juegoEnShow"));
    elegirJuego("sapo");
    expect(alVer).not.toHaveBeenCalled();
    expect(app.game).toBe("race");
  });

  it("al terminar el show se enciende, y con el resultado puesto dice que sirve para verlo de nuevo", async () => {
    const { app } = await import("../state");
    app.drawn = RESULTADO;
    const { marcarShow } = await import("./freeze");
    marcarShow(true);
    marcarShow(false);
    expect(document.getElementById("gamepick")?.hasAttribute("inert")).toBe(false);
    expect(document.body.hasAttribute("data-show")).toBe(false);
    expect(nota().textContent).toBe(t("juegoVerDeNuevo"));
  });

  it("con el resultado puesto, tocar un juego lo vuelve a ver con él; el selector solo cambia cuando el show lo pide", async () => {
    const { app } = await import("../state");
    app.drawn = RESULTADO;
    app.game = "race";
    const { elegirJuego, alElegirDespuesDelResultado, setGame, juegoParaVerDeNuevo } = await import("./freeze");
    const alVer = vi.fn();
    alElegirDespuesDelResultado(alVer);
    elegirJuego("trompo");
    expect(alVer).toHaveBeenCalledWith("trompo");
    expect(app.game).toBe("race");
    setGame("sapo");
    expect(app.game).toBe("race");
    juegoParaVerDeNuevo("trompo");
    expect(app.game).toBe("trompo");
    expect(marcados()).toEqual(["g-trompo"]);
  });

  it("elegir desde la vitrina (#626) elige como el selector antes del resultado, y con el resultado o el show no hace nada", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    app.game = "race";
    const { elegirJuegoSinMas, marcarShow, alElegirDespuesDelResultado } = await import("./freeze");
    const alVer = vi.fn();
    alElegirDespuesDelResultado(alVer);
    elegirJuegoSinMas("sapo");
    expect(app.game).toBe("sapo");
    expect(marcados()).toEqual(["g-sapo"]);
    // Con el resultado puesto, pasar en la vitrina no lo vuelve a mostrar con otro juego.
    app.drawn = RESULTADO;
    elegirJuegoSinMas("trompo");
    expect(alVer).not.toHaveBeenCalled();
    expect(app.game).toBe("sapo");
    marcarShow(true);
    elegirJuegoSinMas("wheel");
    expect(app.game).toBe("sapo");
    marcarShow(false);
    expect(alVer).not.toHaveBeenCalled();
  });

  it("los botones de otro juego dejan el foco en el juego elegido, que lleva su tilde: un solo juego marcado", async () => {
    const { app } = await import("../state");
    app.drawn = null;
    const { irAlSelectorParaOtro, setGame } = await import("./freeze");
    setGame("race");
    irAlSelectorParaOtro();
    expect(document.activeElement?.id).toBe("g-race");
  });
});

describe("sellar en el ensayo", () => {
  it("pide la pantalla completa en el clic, como un sorteo de verdad", async () => {
    h.ensayo = true;
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.pedir).toHaveBeenCalledTimes(1);
  });

  it("en un sorteo de verdad la pide, en el clic", async () => {
    h.ensayo = false;
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.pedir).toHaveBeenCalledTimes(1);
  });
});
