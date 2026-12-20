// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * La compuerta del sello en modo Oficial (`freeze.ts`, «Dejá tu cuenta lista»). Con la cuenta lista, el sello sigue sin
 * esperar; si falta algo, el paso se abre antes de la confirmación del primer sello y de cerrar la lista, suelta la
 * pantalla completa que pidió el toque, y su botón del final la vuelve a pedir. Si la persona sale, no se sella nada.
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
  /** Lo que devuelve la compuerta, y lo que hace con las opciones que recibe antes de devolverlo. */
  gate: vi.fn(),
  /** La billetera activa, para saber si el paso aplica cuando el flujo no bajó. */
  billetera: { submitsItself: true } as unknown,
  /** El flujo del paso no baja (`romperFlujo`). */
  flujoRoto: false,
  /** Lo que el flujo adelanta con la página quieta (`adelantarLoDelSello`). */
  adelantar: vi.fn(),
  /** Con qué se pidió el chequeo de la red en cada toque. */
  chequeoCon: [] as unknown[][],
  /** Las veces que se pidió la hora de la red para un sorteo sin sello (`conocerLaHora`). */
  hora: vi.fn(),
  /** Si la hora pedida contestó y sigue al día (`laHoraEstaAlDia`). */
  horaAlDia: true,
}));

vi.mock("../stellar/hora-de-la-red", async (orig) => ({
  ...(await orig<typeof import("../stellar/hora-de-la-red")>()),
  conocerLaHora: () => h.hora(),
  laHoraEstaAlDia: () => h.horaAlDia,
}));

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
  adelantarLoDelSello: () => h.adelantar(),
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
  chequearAntesDeSellar: async (...a: unknown[]) => {
    h.orden.push("chequear");
    h.chequeoCon.push(a);
    return true;
  },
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
  h.adelantar.mockReset();
  h.hora.mockReset();
  h.hora.mockResolvedValue(undefined);
  h.horaAlDia = true;
  h.chequeoCon = [];
  h.gate.mockReset();
  h.gate.mockImplementation(async () => {
    h.orden.push("compuerta");
    return true;
  });
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
  // Fuera de los modos que cuida la puerta del premio (`freeze-premio.test.ts`): esto mira la compuerta de la cuenta.
  vi.stubEnv("VITE_RAMPA", "pollar");
});


afterEach(() => {
  vi.unstubAllEnvs();
});

describe("la compuerta del sello en modo Oficial", () => {
  it("con la cuenta lista, sella; la compuerta va antes de la confirmación del primer sello y de cerrar la lista", async () => {
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.gate).toHaveBeenCalledTimes(1);
    expect(h.gate.mock.calls[0]?.[0]).toBe("sello");
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    const o = h.orden;
    expect(o.indexOf("compuerta")).toBeLessThan(o.indexOf("confirmar"));
    expect(o.indexOf("compuerta")).toBeLessThan(o.indexOf("cerrarLista:true"));
    expect(o.indexOf("compuerta")).toBeLessThan(o.indexOf("sellando:true"));
  });

  it("si la persona sale del paso, no se sella nada y se suelta la pantalla completa que pidió el toque", async () => {
    h.grande = true;
    h.gate.mockResolvedValue(false);
    const { app } = await import("../state");
    app.frozen = null;
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.confirmar).not.toHaveBeenCalled();
    expect(app.frozen).toBeNull();
    expect(h.pedir).toHaveBeenCalledTimes(1);
    expect(h.soltar).toHaveBeenCalledTimes(1);
  });

  it("al abrirse el paso suelta la pantalla completa; su botón del final la pide de nuevo y el sello sigue con la misma lista", async () => {
    h.grande = true;
    h.gate.mockImplementation(async (_para: string, o: { alAbrir: () => void; alSeguir: () => void; alRevisar: (b: boolean) => void }) => {
      o.alRevisar(true);
      expect((document.getElementById("btn-freeze") as HTMLButtonElement).disabled).toBe(true);
      o.alRevisar(false);
      o.alAbrir();
      expect(h.soltar).toHaveBeenCalledTimes(1);
      o.alSeguir();
      return true;
    });
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.pedir).toHaveBeenCalledTimes(2);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    const arg = h.sealOnChain.mock.calls[0]?.[0] as { count: number };
    expect(arg.count).toBe(2);
  });

  it("sin cuenta (modo libre) o en la demo, la compuerta no se mira", async () => {
    h.canAnchor = false;
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.gate).not.toHaveBeenCalled();
  });

  it("al empezar a sellar, los avisos de tardanza y de listo se van y los de no cargó de otros módulos quedan", async () => {
    const { avisarQueListo, avisarQueNoCargo, avisarQueTarda } = await import("./aviso-no-cargo");
    avisarQueNoCargo();
    avisarQueTarda(1);
    avisarQueListo();
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(document.querySelectorAll(".cl-cuenta")).toHaveLength(0);
    expect(document.querySelectorAll(".cl-no-cargo")).toHaveLength(1);
  });

  it("si el paso no se pudo bajar, con una cuenta de Google no sella, pero lo dice con el aviso de volver a cargar", async () => {
    romperFlujo();
    const { freeze } = await import("./freeze");
    const { t } = await import("../i18n");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    const aviso = document.querySelector(".cl-no-cargo");
    expect(aviso?.textContent).toContain(t("clNoCargo"));
    expect((document.getElementById("btn-freeze") as HTMLButtonElement).disabled).toBe(false);
  });

  it("el toque mira la red con lo que se midió con la página quieta, sin volver a preguntarle (#576)", async () => {
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.chequeoCon).toEqual([[{ conLoSabido: true }]]);
  });

  it("si el paso no se pudo bajar, con billetera propia sella como siempre y no avisa nada", async () => {
    romperFlujo();
    h.billetera = { submitsItself: false };
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".cl-no-cargo")).toBeNull();
  });
});

/** Lo que el toque necesita de la cuenta se baja y se lee con la página quieta, al pintar la tecla (#576). */
describe("lo que el toque necesita, con la página quieta", () => {
  /** Pinta la tecla, como al abrir la herramienta o al cambiar la lista. Si lanza, la prueba lo dice. */
  const pintar = (f: typeof import("./freeze")): void => {
    f.refreshFreezeLabel();
  };

  it("al pintar la tecla, el flujo de la cuenta baja y adelanta lo que el sello va a leer", async () => {
    const f = await import("./freeze");
    pintar(f);
    await vi.waitFor(() => expect(h.adelantar).toHaveBeenCalled());
  });

  it("en la demo o sin una cuenta que selle no se adelanta nada", async () => {
    const f = await import("./freeze");
    h.sinGrabar = true;
    pintar(f);
    h.sinGrabar = false;
    h.canAnchor = false;
    pintar(f);
    await vi.dynamicImportSettled();
    expect(h.adelantar).not.toHaveBeenCalled();
  });

  it("desde el toque no se adelanta nada: el sello en curso es del toque", async () => {
    const f = await import("./freeze");
    h.gate.mockImplementation(async () => {
      pintar(f);
      return true;
    });
    await f.freeze().catch(() => undefined);
    await vi.dynamicImportSettled();
    expect(h.adelantar).not.toHaveBeenCalled();
  });

  it("si lo adelantado lanza, el toque sigue y sella como siempre", async () => {
    const f = await import("./freeze");
    h.adelantar.mockImplementation(() => {
      throw new Error("se rompió");
    });
    pintar(f);
    await vi.waitFor(() => expect(h.adelantar).toHaveBeenCalled());
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("si la descarga de lo adelantado falla con la página quieta, el toque sigue y sella como siempre", async () => {
    const f = await import("./freeze");
    romperFlujo();
    pintar(f);
    await vi.dynamicImportSettled();
    expect(h.adelantar).not.toHaveBeenCalled();
    // La red volvió para el toque.
    h.flujoRoto = false;
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("en la demo o sin cuenta, la hora se pide al pintar la tecla y el toque no la vuelve a esperar", async () => {
    const f = await import("./freeze");
    h.canAnchor = false;
    pintar(f);
    await vi.waitFor(() => expect(h.hora).toHaveBeenCalledTimes(1));
    // Otra pintada enseguida no la vuelve a pedir.
    pintar(f);
    await f.freeze().catch(() => undefined);
    expect(h.hora).toHaveBeenCalledTimes(1);
  });

  it("en la demo o sin cuenta, si la hora pedida con la página quieta no contestó, el toque la vuelve a pedir", async () => {
    const f = await import("./freeze");
    h.canAnchor = false;
    h.horaAlDia = false;
    pintar(f);
    await vi.waitFor(() => expect(h.hora).toHaveBeenCalledTimes(1));
    await f.freeze().catch(() => undefined);
    expect(h.hora).toHaveBeenCalledTimes(2);
  });
});
