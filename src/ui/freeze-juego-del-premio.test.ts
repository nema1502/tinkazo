// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SE_ELIGE_DESDE_S as DESDE_QUE_SE_ELIGE } from "./como-salen";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * El juego del primer premio (#773): al cerrar la lista ya es el que se va a jugar, que es el que anuncia la espera y leen los
 * celulares. Al soltar el sello vuelve el de todos. Con `recomendar.ts` de verdad, y la red de mentira.
 */
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  hideTxStatus: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => null,
  sealOnChain: async () => undefined,
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sello-seguro", async (orig) => ({
  ...(await orig<typeof import("./sello-seguro")>()),
  leerPendiente: () => null,
  guardarPendiente: () => undefined,
  sellarSinDuplicar: async (inicial: { round: number; ts: number }, o: { sellar: (r: number) => Promise<unknown> }) => {
    await o.sellar(inicial.round);
    return { raffleId: 1n, txHash: "H", round: inicial.round, ts: inicial.ts };
  },
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => undefined }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  billeteraEnOtraRed: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: "GAAA" }),
  frenarPorOtraRed: async () => false,
}));
vi.mock("./participants", async () => {
  const { canonicalList } = await import("../protocol/canonical");
  const caja = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;
  return {
    cerrarLista: () => undefined,
    listaBloqueada: () => false,
    olvidarBorrador: () => undefined,
    parseNames: () => canonicalList(caja().value),
    setList: (texto: string) => {
      caja().value = texto;
    },
  };
});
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
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
const bajados = vi.hoisted(() => ({ fn: vi.fn(async (_: readonly string[]) => undefined) }));
vi.mock("../games/bajar-los-de-los-premios", () => ({ bajarLosDeLosPremios: bajados.fn }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

const PAGINA = readFileSync(join(process.cwd(), "index.html"), "utf8");
// jsdom no trae scrollIntoView.
Element.prototype.scrollIntoView = () => undefined;
const NOMBRES = ["Ana", "Beto", "Ceci", "Dani", "Eli", "Fede"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";

sinIntervalosSueltos();

beforeEach(() => {
  vi.resetModules();
  bajados.fn.mockClear();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  document.body.dataset.mundo = "1";
  // Pasada la guarda de "recién se soltó el sorteo anterior".
  vi.spyOn(performance, "now").mockReturnValue(10_000);
});
afterEach(() => {
  delete document.body.dataset.mundo;
  vi.restoreAllMocks();
});

/** Una lista sellada, con la carrera elegida para todos y el Sapo para el Libro, que es el primero que ve la sala. */
async function sellada(prize = TRES, numWinners = 3, sealedAt = DESDE_QUE_SE_ELIGE): Promise<{ app: (typeof import("../state"))["app"]; freeze: typeof import("./freeze"); juegos: typeof import("./juego-por-premio") }> {
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
  const [{ app }, freeze, juegos, { listHash }, { bytesToHex }] = await Promise.all([import("../state"), import("./freeze"), import("./juego-por-premio"), import("../protocol/canonical"), import("../protocol/quicknet")]);
  juegos.ponerJuegoDelPremio("Libro", "sapo");
  app.frozen = app.drawn = null;
  freeze.elegirJuego("race");
  freeze.resumeFrozen({ names: NOMBRES, listHash: bytesToHex(listHash(NOMBRES)), sealedAt, prize, round: 9_000_000, numWinners });
  expect(app.frozen).not.toBeNull();
  return { app, freeze, juegos };
}

it("al cerrar la lista, el juego es el del primero que ve la sala, y al soltarla vuelve el de todos", async () => {
  const { app, freeze } = await sellada();
  expect(app.game).toBe("sapo");
  freeze.unfreeze(NOMBRES.join("\n"));
  expect(app.game).toBe("race");
});

it("al cerrar la lista baja también el juego de los otros premios, y con uno solo para todos no pide nada de más", async () => {
  await sellada();
  expect(bajados.fn.mock.calls.length).toBeGreaterThan(0);
  expect([...new Set(bajados.fn.mock.calls.at(-1)?.[0])]).toEqual(["race"]);
  bajados.fn.mockClear();
  await sellada("Bici", 1);
  expect(bajados.fn).not.toHaveBeenCalled();
});

it("con la lista armada ya bajan los juegos de todos los premios, antes del toque, y si van juntos no se pide nada de más", async () => {
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
  const [{ app, setSorteoPorArmar }, { refreshFreezeLabel }] = await Promise.all([import("../state"), import("./freeze")]);
  app.frozen = app.drawn = null;
  (document.getElementById("ta") as HTMLTextAreaElement).value = NOMBRES.join("\n");
  try {
    setSorteoPorArmar(() => ({ juego: "race", personas: NOMBRES.length, premios: 3 }));
    refreshFreezeLabel();
    await new Promise((r) => setTimeout(r, 20));
    expect(bajados.fn).not.toHaveBeenCalled();
    setSorteoPorArmar(() => ({ juego: "sapo", personas: NOMBRES.length, premios: 1, porPremio: true, juegos: ["sapo", "race", "wheel"] }));
    refreshFreezeLabel();
    await vi.waitFor(() => expect(bajados.fn).toHaveBeenCalledWith(["sapo", "race", "wheel"]));
    expect(app.frozen).toBeNull();
  } finally {
    setSorteoPorArmar(null);
  }
});

it("elegir otro en la espera cambia el primero y los que vienen", async () => {
  const { app, freeze, juegos } = await sellada();
  freeze.elegirJuego("toborochi");
  expect(app.game).toBe("toborochi");
  for (const p of ["Libro", "Termo", "Bici"]) expect(juegos.juegoDelPremio(p, { quedan: 5, todos: 6 }), p).toBe("toborochi");
  freeze.unfreeze("");
  expect(app.game).toBe("toborochi");
});

it("un orden de turnos no va de a uno: sale con el juego de siempre", async () => {
  const { app, juegos } = await sellada("Turnos", NOMBRES.length);
  expect(app.game).not.toBe("sapo");
  expect(juegos.terminarLosPremios()).toBeNull();
});

it("todos en un juego (#809): sale con el juego de todos, y retomado después de recargar también", async () => {
  // Sellado así antes de recargar: queda anotado con la lista y la ronda.
  const { listHash } = await import("../protocol/canonical"), { bytesToHex } = await import("../protocol/quicknet");
  const clave = `${bytesToHex(listHash(NOMBRES))}:9000000`;
  localStorage.setItem("tinkazo.en-un-juego", JSON.stringify([[clave, true]]));
  const { app, freeze } = await sellada("Libro");
  expect(app.frozen?.enUnJuego).toBe(true);
  expect(app.game).toBe("race");
  // Con la ruleta, lo que se promete es un giro por premio.
  const { paceSeconds } = await import("../state");
  const una = paceSeconds("normal");
  app.game = "wheel";
  expect(paceSeconds("normal")).not.toBe(una);
  freeze.unfreeze("");
  // Sellado de a uno, sale de a uno.
  localStorage.setItem("tinkazo.en-un-juego", JSON.stringify([[clave, false]]));
  const { app: otra, freeze: deNuevo } = await sellada("Libro");
  expect(otra.frozen?.enUnJuego).toBe(false);
  expect(otra.game).toBe("sapo");
  deNuevo.unfreeze("");
  // En otro aparato no hay nada anotado: sale como venía elegido, que es lo que dice el QR que los celulares ya leyeron.
  localStorage.clear();
  const { app: enOtro } = await sellada("Libro");
  expect(enOtro.frozen?.enUnJuego).toBe(true);
});

it("retomado uno sellado antes de que se pudiera elegir, los premios iguales salen de a uno: así los siguen los celulares que ya miran", async () => {
  localStorage.clear();
  const { app } = await sellada("Libro", 3, DESDE_QUE_SE_ELIGE - 60);
  expect(app.frozen?.enUnJuego).toBe(false);
  expect(app.game).toBe("sapo");
});

it("en la pantalla de siempre, el selector de duración sigue a la lista sellada, a sus premios y al juego", async () => {
  localStorage.clear();
  const { freeze } = await sellada(), { currentPace } = await import("../state"), { duracionDicha } = await import("./duracion");
  const opcion = (): string => document.querySelector(`#pace option[value="${currentPace()}"]`)?.textContent ?? "";
  const sapo = duracionDicha(currentPace());
  // El primero va en el sapo y los otros en el juego de todos: el tiempo es el de los tres.
  expect(sapo).toMatch(/ en total$/);
  expect(opcion()).toContain(sapo);
  // Otro juego dura otra cosa: lo dicen el selector y la línea de arriba.
  freeze.elegirJuego("race");
  const carrera = duracionDicha(currentPace());
  expect(carrera).toMatch(/ s por premio$/);
  expect(carrera).not.toBe(sapo);
  expect(opcion()).toContain(carrera);
  expect(document.getElementById("rec-head")?.textContent).toContain(carrera);
  // Al soltar el sello, el selector deja de decir lo de ese sorteo.
  freeze.unfreeze("");
  expect(opcion()).toContain(duracionDicha(currentPace()));
  expect(opcion()).not.toContain("por premio");
});
