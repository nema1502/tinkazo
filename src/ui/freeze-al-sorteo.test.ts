// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * El orden de lo que se mira antes de sellar en Oficial (`freeze.ts`) según `VITE_CUENTA_AL_SORTEO`. Apagada, el de siempre:
 * primero el acceso (el portero) y después la cuenta lista. Prendida, primero la cuenta lista, porque el paso de la cuenta
 * se abre ahí por primera vez y consigue él mismo el acceso. Si la persona sale del paso con Volver, no se pregunta el
 * acceso, no se sella, se suelta la pantalla completa, la lista queda abierta, el botón vuelve a su texto y no sale
 * ninguna caja. Lo demás, como en `freeze-cuenta-lista.test.ts`, de donde sale este armado.
 */

const h = vi.hoisted(() => ({
  orden: [] as string[],
  sealOnChain: vi.fn(),
  contar: vi.fn(),
  pedir: vi.fn(),
  soltar: vi.fn(),
  confirmar: vi.fn(),
  hayModo: true,
  canAnchor: false,
  otraRed: true,
  sinGrabar: false,
  grande: false,
  frenadas: 0,
  /** Cómo contesta `frenarPorOtraRed`, si no es enseguida: la billetera tarda en decir su red. */
  frenarCon: null as null | (() => Promise<boolean>),
  /** Lo que devuelve la revisión de la cuenta, y lo que hace con las opciones que recibe antes de devolverlo. */
  gate: vi.fn(),
  /** La billetera activa, para saber si el paso aplica cuando el flujo no bajó. */
  billetera: { submitsItself: true } as unknown,
  /** El flujo del paso no baja (`romperFlujo`). */
  flujoRoto: false,
  /** La revisión del acceso (`sin-sorteos.ts`): lo que devuelve. */
  acceso: vi.fn(),
  /** Las cajas de la red que se mostraron. */
  cajas: [] as string[],
}));
vi.mock("../stellar/cobro-oficial", async (orig) => ({ ...(await orig<typeof import("../stellar/cobro-oficial")>()), cobroPorUso: () => true }));
vi.mock("./sin-sorteos", () => ({ accesoParaSellar: (...a: unknown[]) => h.acceso(...a), esSinSorteos: () => false }));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get hayModoOficial() {
      return h.hayModo;
    },
    network: { ...o.network, name: "mainnet", contractId: "CREAL" },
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
/**
 * El flujo del paso. Un solo simulacro para todo el archivo: la descarga fallida no se arma con `vi.doMock` ni con
 * `vi.resetModules`, porque `doMock` solo deja el cambio en una cola y lo aplica la próxima descarga de cualquier módulo.
 * Si otra importación que quedó suelta de un caso anterior se lleva esa cola y todavía no terminó de registrarla, la
 * importación del caso de ahora ve el simulacro viejo, el paso "baja" y se sella (la falla de a ratos, solo con la
 * máquina cargada). Acá la falla la decide `h.flujoRoto`, que se lee en el momento: no hay cola ni orden que respetar.
 * Al resolver `await import()` el motor lee `then` del módulo; si eso lanza, la importación se rechaza, igual que una
 * descarga cortada, y cae en el `catch` de `freeze.ts`.
 */
vi.mock("./cuenta-lista-flujo", () => ({
  get then() {
    if (h.flujoRoto) throw new TypeError("Failed to fetch dynamically imported module");
    return undefined;
  },
  cuentaListaParaGrabar: (...a: unknown[]) => h.gate(...a),
}));
/** La descarga del flujo del paso falla, como en el wifi de un evento. Cada caso empieza con el flujo sano (`beforeEach`). */
const romperFlujo = (): void => {
  h.flujoRoto = true;
};
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => h.billetera }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: (...a: unknown[]) => h.contar(...a), errorContable: (c: string) => c, origenActual: () => "" }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, sinGrabar: () => h.sinGrabar }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  canAnchor: () => h.canAnchor,
  claveDeSellar: () => "freeze",
  currentSession: () => {
    h.orden.push("sesion");
    return { address: "GAAA" };
  },
  billeteraEnOtraRed: () => h.otraRed,
  frenarPorOtraRed: async () => {
    h.frenadas++;
    return h.frenarCon ? h.frenarCon() : h.otraRed;
  },
}));
vi.mock("./modo-ui", () => ({
  confirmarPrimerSelloOficial: () => {
    h.orden.push("confirmar");
    return h.confirmar();
  },
  marcarSellandoAhora: (v: boolean) => void h.orden.push(`sellando:${String(v)}`),
}));
vi.mock("./participants", () => ({
  cerrarLista: (v: boolean) => void h.orden.push(`cerrarLista:${String(v)}`),
  olvidarBorrador: () => undefined,
  parseNames: () => ["Ana", "Beto"],
  setList: () => undefined,
}));
vi.mock("./red", () => ({
  chequearAntesDeSellar: async () => {
    h.orden.push("chequear");
    return true;
  },
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: async (o: { motivo: string }) => void h.cajas.push(o.motivo),
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => h.grande }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: (...a: unknown[]) => h.pedir(...a), soltarPantallaCompleta: () => h.soltar() }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

function armarPagina(): void {
  document.body.innerHTML = `<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><input id="prize" value="Una pizza"><input id="nw" type="number" value="1"><div id="seal-status"></div>${["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left"].map((id) => `<div id="${id}"></div>`).join("")}<button id="btn-draw"></button><button id="g-wheel"></button>`;
  Element.prototype.scrollIntoView = () => undefined;
}

sinIntervalosSueltos();

beforeEach(() => {
  vi.resetModules();
  h.orden = [];
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.contar.mockReset();
  h.pedir.mockReset();
  h.soltar.mockReset();
  h.confirmar.mockReset();
  h.confirmar.mockResolvedValue(true);
  h.hayModo = true;
  h.canAnchor = false;
  h.otraRed = true;
  h.sinGrabar = false;
  h.grande = false;
  h.frenadas = 0;
  h.frenarCon = null;
  h.canAnchor = true;
  h.otraRed = false;
  h.billetera = { submitsItself: true };
  h.flujoRoto = false;
  h.gate.mockReset();
  h.gate.mockImplementation(async () => {
    h.orden.push("cuenta");
    return true;
  });
  h.acceso.mockReset();
  h.acceso.mockImplementation(async () => {
    h.orden.push("acceso");
    return true;
  });
  h.cajas = [];
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
  // Fuera de los modos que cuida la puerta del premio (`freeze-premio.test.ts`): esto mira la revisión de la cuenta.
  vi.stubEnv("VITE_RAMPA", "pollar");
});


afterEach(() => {
  vi.unstubAllEnvs();
});

describe("prendida, la cuenta lista va antes que el acceso", () => {
  beforeEach(() => vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1"));

  it("la cuenta se revisa una vez, antes que el acceso, y después se sella", async () => {
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.gate).toHaveBeenCalledTimes(1);
    expect(h.gate.mock.calls[0]?.[0]).toBe("sello");
    expect(h.acceso).toHaveBeenCalledTimes(1);
    expect(h.orden.indexOf("cuenta")).toBeLessThan(h.orden.indexOf("acceso"));
    expect(h.orden.indexOf("acceso")).toBeLessThan(h.orden.indexOf("confirmar"));
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("le pasa al paso el botón, la pantalla completa que suelta al abrirse y la que pide su botón del final", async () => {
    h.grande = true;
    h.gate.mockImplementation(async (_para: string, o: { volverA: unknown; alAbrir: () => void; alSeguir: () => void }) => {
      expect(o.volverA).toBe(document.getElementById("btn-freeze"));
      o.alAbrir();
      expect(h.soltar).toHaveBeenCalledTimes(1);
      o.alSeguir();
      return true;
    });
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.pedir).toHaveBeenCalledTimes(2);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("con Volver: ni el acceso, ni el sello, ni una caja, y la lista queda abierta con el botón como estaba", async () => {
    h.grande = true;
    h.gate.mockImplementation(async (_para: string, o: { alRevisar: (b: boolean) => void }) => {
      o.alRevisar(true);
      o.alRevisar(false);
      return false;
    });
    const { app } = await import("../state");
    app.frozen = null;
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.acceso).not.toHaveBeenCalled();
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.confirmar).not.toHaveBeenCalled();
    expect(h.cajas).toEqual([]);
    expect(app.frozen).toBeNull();
    expect(h.orden).not.toContain("cerrarLista:true");
    expect(h.soltar).toHaveBeenCalledTimes(1);
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    expect(btn.textContent).toBe(t("freeze"));
  });

  it("si el acceso no deja seguir después del paso, no se sella", async () => {
    h.acceso.mockResolvedValue(false);
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.gate).toHaveBeenCalledTimes(1);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("Usar un cupón le pide al paso el campo del cupón", async () => {
    const { freeze } = await import("./freeze");
    await freeze({ saltarChequeo: true, conCupon: true }).catch(() => undefined);
    expect(h.gate.mock.calls[0]?.[1]).toMatchObject({ cupon: "escribir" });
  });

  it("sin el pedido del cupón, el paso no lo pide", async () => {
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect((h.gate.mock.calls[0]?.[1] as { cupon?: string }).cupon).toBeUndefined();
  });
});

describe.each([
  ["sin definir", undefined],
  ["con 0", "0"],
])("apagada (%s), el orden de siempre", (_, valor) => {
  beforeEach(() => {
    if (valor !== undefined) vi.stubEnv("VITE_CUENTA_AL_SORTEO", valor);
  });

  it("primero el acceso y después la cuenta lista, una vez cada una", async () => {
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.acceso).toHaveBeenCalledTimes(1);
    expect(h.gate).toHaveBeenCalledTimes(1);
    expect(h.orden.indexOf("acceso")).toBeLessThan(h.orden.indexOf("cuenta"));
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("si el acceso no deja seguir, la cuenta ni se mira", async () => {
    h.acceso.mockResolvedValue(false);
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.gate).not.toHaveBeenCalled();
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("Usar un cupón sigue pasando por el acceso y no por la cuenta", async () => {
    const { freeze } = await import("./freeze");
    await freeze({ saltarChequeo: true, conCupon: true }).catch(() => undefined);
    expect(h.acceso.mock.calls[0]?.[1]).toMatchObject({ cupon: true });
    expect((h.gate.mock.calls[0]?.[1] as { cupon?: string }).cupon).toBeUndefined();
  });
});
