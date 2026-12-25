// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que haría el sello (`queHariaElSello`, freeze.ts), que la vitrina de juegos (#626) mira antes de sellar para mostrar
 * siempre lo que se va a jugar. Es la misma cuenta del sello (`juegoDelSello`, la que usa `showFrozen`): el de siempre para
 * la lista (D02), el que sigue después de Siguiente premio, la ruleta en un orden de turnos, y nada que cambiar si se eligió a
 * mano. La recomendación es la de verdad: lo demás que importa freeze.ts se reemplaza como en selector-de-juego.test.ts.
 */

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
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 3, enEnsayo: () => false, enStand: () => false, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({ apruebaAMano: () => false, canAnchor: () => true, claveDeSellar: () => "freeze", currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./participants", () => ({ cerrarLista: () => undefined, olvidarBorrador: () => undefined, parseNames: () => [], setList: () => undefined }));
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
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

const JUEGOS = ["race", "sapo", "trompo", "chovena", "pinata", "wheel", "quien", "trueque", "teleferico", "oruro", "guajojo", "toborochi"];

/** La página mínima del selector, con el premio y cuántos ganan escritos. */
function armarPagina(premio: string, ganan: number): void {
  document.body.innerHTML =
    `<button id="btn-freeze"></button><input id="prize"><input id="nw" type="number"><div id="seal-status"></div>` +
    ["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "frozen-ts", "wheel-cap", "juego-actual", "rec-sel-nota"].map((id) => `<div id="${id}"></div>`).join("") +
    `<p id="juego-nota" hidden></p><div id="gamepick">${JUEGOS.map((g) => `<button id="g-${g}"><span>${g}</span></button>`).join("")}</div>`;
  (document.getElementById("prize") as HTMLInputElement).value = premio;
  (document.getElementById("nw") as HTMLInputElement).value = String(ganan);
}

beforeEach(async () => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  armarPagina("", 1);
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = null;
  app.game = "race";
});

describe("lo que haría el sello, para la vitrina de juegos", () => {
  it("si nadie eligió a mano, el de siempre para la lista: con 3 personas la carrera, con 40 el que se recomienda primero", async () => {
    const { queHariaElSello } = await import("./freeze");
    const { juegoPorDefecto } = await import("./recomendar");
    expect(queHariaElSello(3)).toEqual({ turnos: false, juego: "race", premio: "" });
    const con40 = queHariaElSello(40);
    expect(con40).toEqual({ turnos: false, juego: juegoPorDefecto(40, 1, false), premio: "" });
    // Con 40 la carrera entra por tandas, pero el sello pone otro: la vitrina tiene que mostrar ese.
    expect(con40.juego).not.toBe("race");
  });

  it("en un orden de turnos de cinco (Turnos, ganan los cinco), la ruleta", async () => {
    armarPagina("Turnos", 5);
    const { queHariaElSello } = await import("./freeze");
    expect(queHariaElSello(5)).toEqual({ turnos: true, juego: "wheel", premio: "Turnos" });
  });

  it("después de elegir a mano, el sello no cambia el juego: no hay nada que la vitrina tenga que poner", async () => {
    const { queHariaElSello, elegirJuego } = await import("./freeze");
    elegirJuego("sapo");
    expect(queHariaElSello(3)).toEqual({ turnos: false, juego: null, premio: "" });
  });

  it("si lo elegido a mano deja de servir, la vitrina lo suelta y vuelve a mandar el que pondría el sello", async () => {
    const { queHariaElSello, elegirJuego, soltarElElegido } = await import("./freeze");
    const { juegoPorDefecto } = await import("./recomendar");
    elegirJuego("trompo");
    expect(queHariaElSello(40).juego).toBeNull();
    soltarElElegido();
    expect(queHariaElSello(40).juego).toBe(juegoPorDefecto(40, 1, false));
  });

  it("después de Siguiente premio, el que sigue en la rotación, como al sellar", async () => {
    const { queHariaElSello, rotarJuego } = await import("./freeze");
    const { juegoSiguiente } = await import("./recomendar");
    const { app } = await import("../state");
    app.game = "race";
    rotarJuego();
    expect(queHariaElSello(6)).toEqual({ turnos: false, juego: juegoSiguiente(6, "race", 1), premio: "" });
  });

  it("la carrera de noche vuelve con la lista guardada, el premio que sigue sale con otro juego que no es la carrera, y sin su llave no vuelve", async () => {
    const { juegoSiguiente, JUEGO_DE_SIEMPRE } = await import("./recomendar");
    const { reponerJuego, juegoParaGuardar } = await import("./juego-del-borrador"), { app } = await import("../state");
    await import("./freeze");
    const guardado = { juego: "salar", aMano: true, anterior: null };
    reponerJuego(guardado);
    expect([app.game, juegoParaGuardar()]).toEqual(["race", null]);
    vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
    reponerJuego(guardado);
    expect([app.game, juegoParaGuardar()]).toEqual(["salar", guardado]);
    for (const n of [3, 12, 30]) {
      expect(juegoSiguiente(n, "salar"), String(n)).toBe(juegoSiguiente(n, "race"));
      expect(juegoSiguiente(n, "salar"), String(n)).not.toBe(JUEGO_DE_SIEMPRE);
    }
    vi.unstubAllEnvs();
  });

  it("en un orden de turnos la carrera de noche va hasta donde va la carrera", async () => {
    vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
    const { app } = await import("../state"), { dejarUnJuegoQueSirva } = await import("./freeze");
    for (const [n, queda] of [[6, "salar"], [12, "wheel"]] as const) {
      armarPagina("Turnos", n);
      app.game = "salar";
      dejarUnJuegoQueSirva(Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), "Turnos");
      expect(app.game, String(n)).toBe(queda);
    }
    vi.unstubAllEnvs();
  });

  it("cada cambio de juego avisa con tinkazo:juego, una vez, para que la vitrina lo siga", async () => {
    const { setGame } = await import("./freeze");
    const avisos: string[] = [];
    const oir = (e: Event): void => void avisos.push((e as CustomEvent<{ juego: string }>).detail.juego);
    document.addEventListener("tinkazo:juego", oir);
    setGame("sapo");
    setGame("sapo");
    setGame("trompo");
    document.removeEventListener("tinkazo:juego", oir);
    expect(avisos).toEqual(["sapo", "trompo"]);
  });
});
