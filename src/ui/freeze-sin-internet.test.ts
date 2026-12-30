// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";
import type { Internet } from "../stellar/como-esta-internet";

/**
 * Internet se corta después de tocar Sortear, en `freeze.ts` de verdad: se dice en la tecla, y cuando vuelve sigue solo con la misma
 * lista. Si el primer sello se había mandado, antes de mandar otro se averigua (`sello-seguro.ts`): nunca quedan dos.
 */

const h = vi.hoisted(() => ({
  names: [] as string[],
  cuenta: "GAAA",
  sealOnChain: vi.fn(),
  resolver: vi.fn(),
  internet: "bien" as Internet,
  /** Lo que se le suma a la ronda con una billetera que se aprueba a mano. */
  aprobar: 0,
  /** La pregunta de la primera vez en Oficial: si deja seguir. */
  confirma: vi.fn(async () => true),
  cerrada: false,
  soltarElToque: vi.fn(),
  bajarAntes: vi.fn(async () => undefined),
  verLaRed: vi.fn(async (_tocadoEn?: number) => false),
  hayCuenta: true,
  recargar: vi.fn(),
  sellarConLlave: vi.fn(),
  seguirElMismoToque: vi.fn(),
}));

vi.mock("../stellar/como-esta-internet", async (orig) => ({ ...(await orig<typeof import("../stellar/como-esta-internet")>()), comoEstaInternet: async () => h.internet }));

vi.mock("./bajar-antes", () => ({ bajarAntes: h.bajarAntes }));
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  hideTxStatus: () => undefined,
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
  canAnchor: () => h.hayCuenta,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: h.cuenta }),
  frenarPorOtraRed: async () => false,
  recargarEnSuLugar: () => h.recargar(),
}));
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: () => h.confirma(), marcarSellandoAhora: () => undefined }));
vi.mock("./participants", () => ({
  cerrarLista: (v: boolean) => void (h.cerrada = v),
  olvidarBorrador: () => undefined,
  parseNames: () => h.names,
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
  soltarElToque: () => h.soltarElToque(),
  verLaRedTrasFallar: (en?: number) => h.verLaRed(en),
  verSinSello: () => undefined,
}));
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

const ids = ["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-entries", "k-digest", "k-status", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left", "wait-id", "entities", "gamepick", "rules-text", "rules-pre-text", "fund-box", "cuenta-aviso", "gate"];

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

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  h.names = ["Ana", "Beto"];
  h.internet = "bien";
  h.aprobar = 0;
  h.cerrada = false;
  h.soltarElToque.mockReset();
  h.bajarAntes.mockClear();
  h.verLaRed.mockClear();
  h.recargar.mockClear();
  h.hayCuenta = true;
  h.confirma.mockReset().mockResolvedValue(true);
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.sellarConLlave.mockReset();
  h.seguirElMismoToque.mockReset();
  h.resolver.mockReset();
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
});

describe("internet se corta después de tocar Sortear", () => {
  it("el sello que se mandó y no se sabe si entró: lo dice, espera, y al volver averigua y sigue con ese. No manda otro", async () => {
    const { SelloIncierto } = await import("../stellar/envio");
    h.sealOnChain.mockImplementationOnce(async (que: { round: number; organizer: string }) => {
      h.internet = "sin";
      throw new SelloIncierto({ organizer: que.organizer, listHash: "", round: que.round, count: 2, numWinners: 1, meta: "", desde: 1 } as never, new TypeError("Failed to fetch"));
    });
    h.resolver.mockResolvedValueOnce({ estado: "no-se-sabe", error: new TypeError("Failed to fetch") });
    const { freeze } = await import("./freeze");
    const { app } = await import("../state");
    const sello = freeze();
    await vi.waitFor(() => expect(linea()).toBe("No tenés internet. Sigo solo apenas vuelva."), espera);
    await vi.waitFor(() => expect(tecla().textContent).toBe("Esperando internet…"), espera);
    expect(tecla().disabled).toBe(true);
    expect(app.frozen).toBeNull();
    h.resolver.mockResolvedValue({ estado: "entro", raffleId: "7", hash: "H" });
    h.internet = "bien";
    dispatchEvent(new Event("online"));
    await sello;
    expect(app.frozen?.raffleId).toBe(7n);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("si no se llegó a mandar nada, al volver sella una sola vez", async () => {
    h.sealOnChain.mockImplementationOnce(async () => {
      h.internet = "sin";
      throw new Error("account-check-network");
    });
    const { freeze } = await import("./freeze");
    const { app } = await import("../state");
    const sello = freeze();
    await vi.waitFor(() => expect(tecla().textContent).toBe("Esperando internet…"), espera);
    h.internet = "bien";
    dispatchEvent(new Event("online"));
    await sello;
    expect(app.frozen?.raffleId).toBe(1n);
    expect(h.sealOnChain).toHaveBeenCalledTimes(2);
  });

  /** Se corta sin que el sello haya salido, y la tecla queda esperando. */
  const cortado = async () => {
    h.sealOnChain.mockImplementationOnce(async () => {
      h.internet = "sin";
      throw new Error("account-check-network");
    });
    const { freeze } = await import("./freeze");
    const { app } = await import("../state");
    const sello = freeze();
    await vi.waitFor(() => expect(tecla().textContent).toBe("Esperando internet…"), espera);
    return { sello, app };
  };
  const vuelve = (): void => {
    h.internet = "bien";
    dispatchEvent(new Event("online"));
  };

  it("se puede dejar: la tecla y la lista vuelven, y cuando vuelve internet no sella nada", async () => {
    const { sello, app } = await cortado();
    expect(h.cerrada).toBe(true);
    await vi.waitFor(() => expect(document.getElementById("sello-sin-internet-no")).not.toBeNull(), espera);
    document.getElementById("sello-sin-internet-no")?.click();
    await sello;
    expect([tecla().disabled, tecla().dataset.i, h.cerrada]).toEqual([false, "freeze", false]);
    expect([linea(), document.getElementById("seal-status")?.textContent]).toEqual(["", ""]);
    // La caja de la red tampoco lo sigue.
    expect(h.soltarElToque).toHaveBeenCalledTimes(1);
    vuelve();
    await new Promise((r) => setTimeout(r, 30));
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(app.frozen).toBeNull();
  });

  it("si vuelve mucho después del toque no sella sola: dice qué pasó y la tecla queda para tocarla", async () => {
    const { sello, app } = await cortado();
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 10 * 60_000);
    try {
      vuelve();
      await sello;
    } finally {
      reloj.mockRestore();
    }
    // Internet ya volvió: no manda a esperarlo.
    expect(document.getElementById("seal-status")?.textContent).toBe("La lista no se cerró. Ya podés probar de nuevo.");
    expect([tecla().disabled, tecla().dataset.i, h.cerrada]).toEqual([false, "freeze", false]);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(app.frozen).toBeNull();
  });

  it("el que salió solo desde la caja de la red vence contado desde el toque de la persona, no desde ese intento", async () => {
    h.sealOnChain.mockImplementationOnce(async () => {
      h.internet = "sin";
      throw new Error("account-check-network");
    });
    const { freeze } = await import("./freeze");
    const { app } = await import("../state");
    const sello = freeze({ saltarChequeo: true, tocadoEn: Date.now() - 119_500 });
    await sello;
    expect(document.getElementById("seal-status")?.textContent).toBe("Se cortó internet y la lista no se cerró. Cuando vuelva, probá de nuevo.");
    vuelve();
    await vi.waitFor(() => expect(document.getElementById("seal-status")?.textContent).toBe("La lista no se cerró. Ya podés probar de nuevo."), espera);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(app.frozen).toBeNull();
  });

  it("con internet andando faltó una parte de la página: no culpa al registro, y la tecla grande pasa a ser la de recargar", async () => {
    h.sealOnChain.mockRejectedValue(new TypeError("Failed to fetch dynamically imported module: https://example.org/a.js"));
    document.body.insertAdjacentHTML("beforeend", '<div class="falta-una-parte"></div>');
    const { freeze, refreshFreezeLabel } = await import("./freeze");
    await freeze();
    expect(document.getElementById("seal-status")?.textContent).toBe("Falta una parte de la página.");
    expect(document.querySelector(".falta-una-parte")).toBeNull();
    // Un solo botón, el grande. Si dijera Sortear, tocarla repetiría el mismo fallo.
    expect(document.querySelector("#seal-status-detalle")).toBeNull();
    expect([tecla().textContent, tecla().disabled, h.cerrada]).toEqual(["Recargar y seguir", false, false]);
    expect(h.verLaRed).not.toHaveBeenCalled();
    // Cambiar la lista o el idioma vuelve a pintar la tecla: sigue siendo la de recargar.
    refreshFreezeLabel();
    expect(tecla().textContent).toBe("Recargar y seguir");
    const veces = h.sealOnChain.mock.calls.length;
    await freeze();
    expect([h.recargar.mock.calls.length, h.sealOnChain.mock.calls.length]).toEqual([1, veces]);
  });

  it("si lo que cae es el registro, la caja recibe la hora del toque de la persona", async () => {
    h.sealOnChain.mockRejectedValue(new Error("rpc-timeout"));
    vi.doMock("../stellar/errores", async (orig) => ({ ...(await orig<typeof import("../stellar/errores")>()), errorKey: () => "rpcDown" }));
    try {
      const { freeze } = await import("./freeze"), tocadoEn = Date.now() - 60_000;
      await freeze({ saltarChequeo: true, tocadoEn });
      expect(h.verLaRed).toHaveBeenCalledWith(tocadoEn);
    } finally {
      vi.doUnmock("../stellar/errores");
    }
  });

  it("si al seguir solo lo frena una pregunta de antes, la tecla y la lista vuelven: no queda diciendo que espera internet", async () => {
    const { sello, app } = await cortado();
    h.confirma.mockResolvedValue(false);
    vuelve();
    await sello;
    expect(h.confirma).toHaveBeenCalledTimes(2);
    expect([tecla().disabled, tecla().dataset.i, h.cerrada]).toEqual([false, "freeze", false]);
    expect(tecla().textContent).not.toContain("internet");
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    expect(tecla().textContent).not.toContain("internet");
    expect(app.frozen).toBeNull();
  });

  it("un wifi que no contesta deja colgado el armado: no se lo espera, y si contesta después ese intento ya no firma", async () => {
    let contesta: () => void = () => undefined;
    const pasos: string[] = [];
    h.sealOnChain.mockImplementationOnce(async (_: unknown, onStep: (p: string) => void) => {
      onStep("simulating");
      await new Promise<void>((r) => (contesta = r));
      onStep("signing");
      pasos.push("firmó");
      return { raffleId: 9n, txHash: "VIEJO" };
    });
    const { freeze } = await import("./freeze");
    const { app } = await import("../state");
    const sello = freeze();
    await vi.waitFor(() => expect(tecla().textContent).toBe("simulating"), espera);
    h.internet = "mudo";
    dispatchEvent(new Event("offline"));
    await vi.waitFor(() => expect(linea()).toBe("Internet no contesta. Sigo solo apenas conteste."), espera);
    // Puede ser una conexión muy lenta: al sello se lo deja seguir, hasta que pasó un buen rato sin avanzar.
    expect([tecla().textContent, document.getElementById("sello-sin-internet-no")]).toEqual(["simulating", null]);
    const ahora = Date.now.bind(Date), reloj = vi.spyOn(Date, "now").mockImplementation(() => ahora() + 40_000);
    await vi.waitFor(() => expect(document.getElementById("sello-sin-internet-no")).not.toBeNull(), espera);
    expect(tecla().textContent).toBe("Esperando internet…");
    contesta();
    await new Promise((r) => setTimeout(r, 30));
    expect(pasos).toEqual([]);
    vuelve();
    await sello;
    expect(app.frozen?.raffleId).toBe(1n);
    expect(h.sealOnChain).toHaveBeenCalledTimes(2);
    expect(pasos).toEqual([]);
    reloj.mockRestore();
  });

  it("pedida la firma ya no se corta: puede haber entrado, y se espera a saberlo", async () => {
    let termina: (x: unknown) => void = () => undefined;
    h.sealOnChain.mockImplementationOnce(async (_: unknown, onStep: (p: string) => void) => {
      onStep("signing");
      return new Promise((r) => (termina = r));
    });
    const { freeze } = await import("./freeze");
    const { app } = await import("../state");
    const sello = freeze();
    await vi.waitFor(() => expect(tecla().textContent).toBe("signing"), espera);
    h.internet = "sin";
    dispatchEvent(new Event("offline"));
    await vi.waitFor(() => expect(linea()).toContain("No tenés internet"), espera);
    expect([tecla().textContent, document.getElementById("sello-sin-internet-no")]).toEqual(["signing", null]);
    vuelve();
    termina({ raffleId: 5n, txHash: "H" });
    await sello;
    expect(app.frozen?.raffleId).toBe(5n);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("con una billetera que se aprueba a mano no promete seguir solo, y no le abre su pedido sin un toque", async () => {
    h.aprobar = 45;
    let cortar: (e: Error) => void = () => undefined;
    h.sealOnChain.mockImplementationOnce((_: unknown, onStep: (p: string) => void) => {
      onStep("signing");
      return new Promise((_si, no) => (cortar = no));
    });
    const { freeze } = await import("./freeze");
    const sello = freeze();
    await vi.waitFor(() => expect(h.sealOnChain).toHaveBeenCalled(), espera);
    h.internet = "sin";
    dispatchEvent(new Event("offline"));
    await vi.waitFor(() => expect(linea()).toBe("No tenés internet."), espera);
    cortar(new Error("account-check-network"));
    await sello;
    expect(tecla().disabled).toBe(false);
    vuelve();
    await new Promise((r) => setTimeout(r, 30));
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("con internet andando, un error es un error: se dice, y la tecla vuelve", async () => {
    h.sealOnChain.mockRejectedValue(new Error("account-check-network"));
    const { freeze } = await import("./freeze");
    await freeze();
    expect(document.getElementById("seal-status")?.textContent).toBe("account-check-network");
    expect(tecla().disabled).toBe(false);
    // Ese toque terminó: un corte de más tarde no lo sigue.
    expect(h.soltarElToque).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("lo que baja tarde no le devuelve Sortear a la tecla mientras se sella", async () => {
    let listo: (x: unknown) => void = () => undefined;
    h.sealOnChain.mockImplementationOnce(() => new Promise((r) => (listo = r)));
    const { freeze, refreshFreezeLabel } = await import("./freeze");
    const sello = freeze();
    await vi.waitFor(() => expect(h.sealOnChain).toHaveBeenCalled(), espera);
    refreshFreezeLabel();
    expect(tecla().textContent).toBe("starting");
    expect(tecla().dataset.i).toBeUndefined();
    listo({ raffleId: 1n, txHash: "H" });
    await sello;
    expect(tecla().dataset.i).toBe("sealed");
  });
});

describe("la página recargada con la lista ya sellada", () => {
  /** El sello de Ana y Beto vuelve a su lugar, sin sortear. */
  const reponer = async () => {
    const freeze = await import("./freeze"), { app } = await import("../state"), { targetRound } = await import("../protocol/quicknet");
    const { listHash } = await import("../protocol/canonical"), { bytesToHex } = await import("@noble/hashes/utils.js");
    const sealedAt = Math.floor(Date.now() / 1000), names = ["Ana", "Beto"];
    freeze.resumeFrozen({ names, listHash: bytesToHex(listHash(names)), sealedAt, prize: "Una pizza", round: targetRound(sealedAt, 60), numWinners: 1, id: "7" });
    expect(app.frozen?.raffleId).toBe(7n);
    return { ...freeze, app };
  };

  it("lo que hace falta hasta guardar baja igual, también si la cuenta llega después que el sello", async () => {
    h.hayCuenta = false;
    const { refreshFreezeLabel, app } = await reponer();
    expect(h.bajarAntes).not.toHaveBeenCalled();
    h.hayCuenta = true;
    refreshFreezeLabel();
    expect(h.bajarAntes).toHaveBeenCalled();
    // Con el resultado ya puesto no hay sorteo que preparar.
    h.bajarAntes.mockClear();
    app.drawn = { winners: [0] } as never;
    refreshFreezeLabel();
    expect(h.bajarAntes).not.toHaveBeenCalled();
    app.drawn = null;
  });

  it("con la cuenta ya adentro baja al reponer el sello", async () => {
    await reponer();
    expect(h.bajarAntes).toHaveBeenCalled();
  });
});

describe("internet se corta con el sello de la llave en camino", () => {
  const C_DE_PRUEBA = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";

  /** Deja la página con lo de la llave cargado y un sello guardado de esta lista, como después de un F3-incierto. */
  async function conLaLlave() {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.doMock("./llave-sello", () => ({
      caminoDelBoton: () => false,
      pintarElBoton: () => undefined,
      avisarQuePideLaHuella: () => undefined,
      esperarElToque: () => undefined,
      seguirElMismoToque: (d: number) => h.seguirElMismoToque(d),
      sellarConLlave: (o: unknown, p: unknown) => h.sellarConLlave(o, p),
    }));
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    const huella = bytesToHex(listHash(h.names));
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([{ cuenta: C_DE_PRUEBA, huella, cantidad: 2, ganadores: 1, meta: "Una pizza", ronda: 7, nonce: "1", vence: 100, func: "AAAA", auth: "BBBB", desde: Date.now() }]));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
    return f;
  }

  afterEach(() => {
    vi.doUnmock("./llave-sello");
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it("con el sello de la llave en camino, si se corta internet espera y sigue solo cuando vuelve", async () => {
    let primera: (r: string) => void = () => undefined;
    let segunda: () => void = () => undefined;
    const p1 = new Promise<string>((r) => (primera = r));
    const p2 = new Promise<void>((r) => (segunda = r));
    const llamadas: Array<Record<string, unknown>> = [];
    h.sellarConLlave.mockImplementation((opciones: Record<string, unknown>) => {
      llamadas.push(opciones);
      return llamadas.length === 1 ? p1 : p2;
    });
    const { freeze } = await conLaLlave();
    const { app } = await import("../state");
    const sello = freeze();
    await vi.waitFor(() => expect(h.sellarConLlave).toHaveBeenCalledTimes(1), espera);
    h.internet = "sin";
    primera("sin-resolver");
    await new Promise((r) => setTimeout(r, 30));
    expect(linea()).toBe("No tenés internet. Sigo solo apenas vuelva.");
    expect(tecla().textContent).toBe("Esperando internet…");
    expect(tecla().disabled).toBe(true);
    h.internet = "bien";
    dispatchEvent(new Event("online"));
    await new Promise((r) => setTimeout(r, 50));
    expect(h.sellarConLlave).toHaveBeenCalledTimes(2);
    expect(h.seguirElMismoToque).toHaveBeenCalledTimes(1);
    expect(h.seguirElMismoToque).toHaveBeenCalledWith(expect.any(Number));
    segunda();
    await sello;
    expect(app.frozen).toBeNull();
    expect(linea()).toBe("");
  });
});
