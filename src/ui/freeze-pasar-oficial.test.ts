// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El botón de pasar a Oficial que cuelga de la línea del modo, debajo de Sellar la lista (`pintarLineaDelModo`).
 *
 * Se ve solo cuando la línea muestra el aviso de Prueba: con el modo Oficial disponible, sin ser Ensayo, demo ni stand,
 * sin el plan B de seguir sin cuenta y con la billetera en su red. En Oficial no hay a qué pasar, y con la billetera en
 * la otra red la línea avisa cómo volver, sin ofrecer el salto. El toque pasa por `pasarAModo`, que respeta la guarda del
 * cambio de modo y recarga la página.
 */

const h = vi.hoisted(() => ({
  red: "testnet" as "testnet" | "mainnet",
  hayModo: true,
  otraRed: false,
  sinGrabar: false,
  sinCuenta: false,
  pasar: vi.fn(),
  confirmar: vi.fn(),
  sealOnChain: vi.fn(),
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get hayModoOficial() {
      return h.hayModo;
    },
    network: {
      ...o.network,
      get name() {
        return h.red;
      },
      contractId: "CREAL",
    },
  };
});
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
  sealOnChain: (...a: unknown[]) => h.sealOnChain(...a),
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
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c, origenActual: () => "" }));
vi.mock("../ensayo-modo", () => ({
  ENSAYO_ESPERA_S: 15,
  STAND_ESPERA_S: 15,
  enEnsayo: () => false,
  enStand: () => false,
  sinGrabar: () => h.sinGrabar,
}));
vi.mock("./sin-cuenta", () => ({ sinCuentaElegido: () => h.sinCuenta }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: "GAAA" }),
  billeteraEnOtraRed: () => h.otraRed,
  frenarPorOtraRed: async () => h.otraRed,
}));
vi.mock("./modo-ui", () => ({
  confirmarPrimerSelloOficial: () => h.confirmar(),
  marcarSellandoAhora: () => undefined,
  pasarAModo: (...a: unknown[]) => h.pasar(...a),
}));
vi.mock("./participants", () => ({
  cerrarLista: () => undefined,
  olvidarBorrador: () => undefined,
  parseNames: () => ["Ana", "Beto", "Carla"],
  setList: () => undefined,
}));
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
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({
  juegoPorDefecto: () => "race",
  juegoSiguiente: () => "race",
  rangoParaLeer: () => [0, 0],
  rangoVisible: () => [0, 0],
  recomendar: () => ({ games: [] }),
}));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

function armarPagina(): void {
  document.body.innerHTML =
    '<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><button id="sellar-oficial" style="display:none"></button>' +
    '<input id="prize" value="Una pizza"><input id="nw" type="number" value="1"><div id="seal-status"></div>' +
    '<button id="btn-draw"></button><button id="g-wheel"></button>';
  Element.prototype.scrollIntoView = () => undefined;
}

const linea = (): HTMLElement => document.getElementById("sellar-modo") as HTMLElement;
const boton = (): HTMLElement => document.getElementById("sellar-oficial") as HTMLElement;

beforeEach(() => {
  vi.resetModules();
  h.red = "testnet";
  h.hayModo = true;
  h.otraRed = false;
  h.sinGrabar = false;
  h.sinCuenta = false;
  h.pasar.mockReset();
  h.confirmar.mockReset();
  h.confirmar.mockResolvedValue(true);
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("el botón de pasar a Oficial debajo de Sellar", () => {
  it("en Prueba la línea lo muestra y tocarlo llama a pasarAModo(\"mainnet\") una sola vez", async () => {
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(linea().textContent).toBe(T.es.sealModeTest);
    expect(boton().style.display).toBe("");
    expect(boton().textContent).toBe(T.es.switchToLive);
    boton().click();
    expect(h.pasar).toHaveBeenCalledTimes(1);
    expect(h.pasar).toHaveBeenCalledWith("mainnet");
  });

  it("en Oficial no hay botón", async () => {
    h.red = "mainnet";
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(linea().textContent).toBe(T.es.sealModeOfficial);
    expect(boton().style.display).toBe("none");
  });

  it("no se ve en el Ensayo ni en la demo ni en el stand, que no graban", async () => {
    h.sinGrabar = true;
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(linea().style.display).toBe("none");
    expect(boton().style.display).toBe("none");
  });

  it("no se ve con el plan B de seguir sin cuenta", async () => {
    h.sinCuenta = true;
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(linea().style.display).toBe("none");
    expect(boton().style.display).toBe("none");
  });

  it("desaparece cuando la billetera está en otra red", async () => {
    h.otraRed = true;
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(linea().textContent).toBe(String(T.es.sealModeOtraRed).replace("{modo}", String(T.es.netTest)));
    expect(boton().style.display).toBe("none");
  });

  it("sin modo Oficial no hay botón", async () => {
    h.hayModo = false;
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(linea().style.display).toBe("none");
    expect(boton().style.display).toBe("none");
  });

  it("cambia de idioma con la página, como la línea", async () => {
    const { refreshFreezeLabel } = await import("./freeze");
    const { setLang } = await import("../i18n");
    refreshFreezeLabel();
    setLang("en");
    expect(linea().textContent).toBe(T.en.sealModeTest);
    expect(boton().textContent).toBe(T.en.switchToLive);
    setLang("es");
    expect(boton().textContent).toBe(T.es.switchToLive);
  });
});
