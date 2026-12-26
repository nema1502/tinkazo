// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";
import type { Internet } from "../stellar/como-esta-internet";

/**
 * No sortear ahora, con el sello (`freeze.ts`) y la caja de la red (`red.ts`) de verdad: después de dejar de esperar, la caja puede
 * aparecer sola y la red volver, y nada de eso puede publicar un sello. Un sello no se deshace.
 */

const h = vi.hoisted(() => ({
  names: [] as string[],
  cuenta: "GAAA",
  sealOnChain: vi.fn(),
  resolver: vi.fn(),
  internet: "bien" as Internet,
  aprobar: 0,
  confirma: vi.fn(async () => true),
  cerrada: false,
}));

vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => h.internet }));

vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  hideTxStatus: () => undefined,
  limpiarDetalle: () => undefined,
  margenParaAprobar: async () => h.aprobar,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: (...a: unknown[]) => h.resolver(...a),
  sealOnChain: (...a: unknown[]) => h.sealOnChain(...a),
  selloSinGrabar: () => false,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c, origenActual: () => "" }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  billeteraEnOtraRed: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: h.cuenta }),
  frenarPorOtraRed: async () => false,
}));
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: () => h.confirma(), marcarSellandoAhora: () => undefined }));
vi.mock("./participants", () => ({
  cerrarLista: (v: boolean) => void (h.cerrada = v),
  olvidarBorrador: () => undefined,
  parseNames: () => h.names,
  setList: () => undefined,
}));
// La caja de la red es la de verdad. Lo que ella mide, no: la prueba dice si hay internet.
const VERDE = { nivel: "verde", caso: null, casos: [], red: "testnet", rpc: null, pagador: "patrocinado", costoXlm: 0.1, rojoXlm: 1, ms: 10, ledger: 1, protocolo: 30, inclusionP90: 100, saldoXlm: null, restaurar: false, sinInternet: false, sinChequeo: false, motivo: "ok" };
vi.mock("../stellar/chequeo-red", async (orig) => {
  const real = await orig<typeof import("../stellar/chequeo-red")>();
  return {
    ...real,
    chequearRed: async () => {
      const bien = { ...VERDE, hora: Date.now() } as never;
      return h.internet === "bien" ? bien : real.sinInternetConLaCaja(bien);
    },
  };
});
vi.mock("../stellar/rpc-red", () => ({ rpcRed: () => ({ actual: () => "https://rpc.example.org", lista: () => [] }) }));
vi.mock("./chequeo-red-sdk", () => ({ cuentaDeMuestra: async () => h.cuenta, armarSelloDeMuestra: async () => ({ xdr: "" }) }));
vi.mock("./detalle-error", () => ({ ponerDetalle: () => undefined }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => "pedida", soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

const ids = ["names", "red-estado", "red-fila", "freeze-hint", "free-rule", "sec-frozen", "k-n", "k-entries", "k-digest", "k-status", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left", "wait-id", "entities", "gamepick", "rules-text", "rules-pre-text", "fund-box", "cuenta-aviso", "gate"];

function armarPagina(): void {
  document.body.innerHTML =
    `<div>${ids.map((id) => `<div id="${id}"></div>`).join("")}</div>` +
    '<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><input id="prize" value="Una pizza"><input id="nw" type="number" value="1"><div id="seal-status"></div>' +
    '<textarea id="ta"></textarea><button id="btn-draw"></button><button id="g-wheel"></button>';
  Element.prototype.scrollIntoView = () => undefined;
}

sinIntervalosSueltos();

const tecla = (): HTMLButtonElement => document.getElementById("btn-freeze") as HTMLButtonElement;
const linea = (): string => document.getElementById("sello-sin-internet")?.textContent ?? "";
const espera = { timeout: 8000, interval: 20 };
const caja = (): HTMLElement => document.getElementById("red-estado") as HTMLElement;

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  h.names = ["Ana", "Beto"];
  h.internet = "bien";
  h.aprobar = 0;
  h.cerrada = false;
  h.confirma.mockReset().mockResolvedValue(true);
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.resolver.mockReset();
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
});

/** Se toca Sortear, se corta internet con el sello en camino, y la tecla queda esperando. */
async function cortado() {
  h.sealOnChain.mockImplementationOnce(async () => {
    h.internet = "sin";
    throw new Error("account-check-network");
  });
  const { freeze, firmaSola } = await import("./freeze");
  const { iniciarRed } = await import("./red");
  const { app } = await import("../state");
  iniciarRed({ sellar: (o) => freeze(o), firmaSola });
  const nombres = document.getElementById("names") as HTMLElement;
  nombres.innerHTML = "<span>Ana</span><span>Beto</span>";
  const sello = freeze();
  await vi.waitFor(() => expect(document.getElementById("sello-sin-internet-no")).not.toBeNull(), espera);
  return { sello, app };
}

/** La caja aparece sola, como al volver a la pestaña con la red todavía mala. */
async function apareceLaCaja(): Promise<void> {
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() => expect(caja().textContent).toContain("No tenés internet"), espera);
}

it("después de No sortear ahora la caja aparece, la red vuelve, y no sale ningún sello", async () => {
  const { sello, app } = await cortado();
  document.getElementById("sello-sin-internet-no")?.click();
  await sello;
  await apareceLaCaja();
  expect(caja().textContent).not.toContain("sigo solo");
  h.internet = "bien";
  dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(caja().style.display).toBe("none"), espera);
  // Lo que hubiera sellado sale enseguida de que la caja se va: se le da su tiempo.
  await new Promise((r) => setTimeout(r, 200));
  expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  expect(app.frozen).toBeNull();
  expect([tecla().disabled, tecla().dataset.i]).toEqual([false, "freeze"]);
});
