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
  cuenta: "GAAA" as string | null,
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
  yaNoSigueSola: vi.fn(),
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
  currentSession: () => (h.cuenta === null ? null : { address: h.cuenta }),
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
  h.yaNoSigueSola.mockReset();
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
      yaNoSigueSola: () => h.yaNoSigueSola(),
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

  type Pagina = { esperaInternet?: () => Promise<boolean> };
  /** Los toques que tomó la llave, con lo que se le pidió a cada uno. */
  let pedidos: Array<Record<string, unknown>> = [];

  /** Toca Sortear, y el sello de la llave queda sin saberse con internet cortado. Desde el segundo pedido contesta `despues`. */
  async function cortado(despues: () => Promise<void> | null = async () => undefined, opciones: Record<string, unknown> = {}, antesDelCorte: () => void = () => undefined) {
    pedidos = [];
    let seCorta: () => void = () => undefined;
    const corte = new Promise<void>((r) => (seCorta = r));
    let laPantalla = "sin decidir";
    h.sellarConLlave.mockImplementation((o: Record<string, unknown>, p: Pagina) => {
      pedidos.push(o);
      if (pedidos.length > 1) return despues();
      return corte.then(async () => void (laPantalla = (await p.esperaInternet?.()) ? "no sale" : "sale"));
    });
    const { freeze } = await conLaLlave();
    const { app } = await import("../state");
    const sello = freeze(opciones);
    await vi.waitFor(() => expect(h.sellarConLlave).toHaveBeenCalledTimes(1), espera);
    antesDelCorte();
    h.internet = "sin";
    seCorta();
    return { sello, app, laPantalla: () => laPantalla };
  }
  const esperando = () => vi.waitFor(() => expect(tecla().textContent).toBe("Esperando internet…"), espera);
  const vuelve = (): void => {
    h.internet = "bien";
    dispatchEvent(new Event("online"));
  };

  it("espera sin la pantalla del fallo encima, y al volver pregunta una vez por ese sello, sin pedir que firme", async () => {
    let termina: () => void = () => undefined;
    const { sello, laPantalla } = await cortado(() => new Promise<void>((r) => (termina = r)));
    await esperando();
    expect(laPantalla()).toBe("no sale");
    expect(linea()).toBe("No tenés internet. Sigo solo apenas vuelva.");
    expect(tecla().disabled).toBe(true);
    vuelve();
    await vi.waitFor(() => expect(pedidos).toHaveLength(2), espera);
    expect(pedidos[1]).toEqual({ soloPreguntar: true });
    termina();
    await sello;
    expect(linea()).toBe("");
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("con internet andando no espera nada: la pantalla del fallo sale como siempre", async () => {
    let laPantalla: boolean | undefined;
    // Como la de verdad: primero espera su sello, y recién después pregunta.
    h.sellarConLlave.mockImplementation(async (_o: unknown, p: Pagina) => {
      await Promise.resolve();
      laPantalla = await p.esperaInternet?.();
    });
    const { freeze } = await conLaLlave();
    await freeze();
    expect(laPantalla).toBe(false);
    expect(h.sellarConLlave).toHaveBeenCalledTimes(1);
    expect(tecla().textContent).not.toBe("Esperando internet…");
  });

  it("sin un sello guardado por el que preguntar no sigue sola, aunque se haya cortado: haría falta otro desbloqueo", async () => {
    const { sello, laPantalla } = await cortado(undefined, {}, () => localStorage.removeItem("tinkazo.llave.testnet.pendiente"));
    await sello;
    expect(laPantalla()).toBe("sale");
    vuelve();
    await new Promise((r) => setTimeout(r, 30));
    expect(h.sellarConLlave).toHaveBeenCalledTimes(1);
  });

  it("si se deja con No sortear ahora, volver internet no pregunta ni sella", async () => {
    const { sello, app } = await cortado();
    await vi.waitFor(() => expect(document.getElementById("sello-sin-internet-no")).not.toBeNull(), espera);
    document.getElementById("sello-sin-internet-no")?.click();
    await sello;
    vuelve();
    await new Promise((r) => setTimeout(r, 30));
    expect(pedidos).toHaveLength(1);
    expect([linea(), tecla().textContent === "Esperando internet…", app.frozen]).toEqual(["", false, null]);
    expect(h.yaNoSigueSola).toHaveBeenCalledTimes(1);
  });

  it("pasados los dos minutos del toque no pregunta sola", async () => {
    const { sello } = await cortado();
    await esperando();
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 121_000);
    try {
      vuelve();
      await sello;
    } finally {
      reloj.mockRestore();
    }
    expect(pedidos).toHaveLength(1);
    expect(linea()).toBe("");
    // La tecla se queda diciendo que ya no sigue sola: la promesa no se va callada.
    expect(h.yaNoSigueSola).toHaveBeenCalledTimes(1);
  });

  it("la línea deja de prometer que sigue sola apenas vence el toque, aunque el sello todavía esté en camino", async () => {
    let termina: () => void = () => undefined;
    h.sellarConLlave.mockImplementation(() => new Promise<void>((r) => (termina = r)));
    const { freeze } = await conLaLlave();
    const sello = freeze();
    h.internet = "sin";
    dispatchEvent(new Event("offline"));
    await vi.waitFor(() => expect(linea()).toBe("No tenés internet. Sigo solo apenas vuelva."), espera);
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 121_000);
    try {
      await vi.waitFor(() => expect(linea()).toBe("No tenés internet."), espera);
    } finally {
      reloj.mockRestore();
    }
    termina();
    await sello;
  });

  it("mientras pregunta sola por ese sello, que puede volver a mandarse, salir de la página pide confirmación", async () => {
    const frena = (): boolean => !dispatchEvent(new Event("beforeunload", { cancelable: true }));
    let termina: () => void = () => undefined;
    const { sello } = await cortado(() => new Promise<void>((r) => (termina = r)));
    await esperando();
    expect(frena()).toBe(true);
    vuelve();
    await vi.waitFor(() => expect(pedidos).toHaveLength(2), espera);
    expect(frena()).toBe(true);
    termina();
    await sello;
    expect(frena()).toBe(false);
    expect(h.yaNoSigueSola).not.toHaveBeenCalled();
  });

  it("si mientras se miraba internet entró otra persona, no espera nada en nombre de la de antes", async () => {
    try {
      h.sellarConLlave.mockImplementation(async (_o: unknown, p: Pagina) => {
        await Promise.resolve();
        h.internet = "sin";
        await p.esperaInternet?.();
        h.cuenta = "GBBB";
      });
      const { freeze } = await conLaLlave();
      await freeze();
      expect(h.sellarConLlave).toHaveBeenCalledTimes(1);
      expect(tecla().textContent).not.toBe("Esperando internet…");
      expect(document.getElementById("sello-sin-internet-no")).toBeNull();
    } finally {
      h.cuenta = "GAAA";
    }
  });

  it("un toque que ya venía esperando vence contado desde que la persona tocó", async () => {
    const { sello, laPantalla } = await cortado(undefined, { tocadoEn: Date.now() - 121_000 });
    await sello;
    expect(laPantalla()).toBe("sale");
    expect(pedidos).toHaveLength(1);
  });

  it.each([
    ["la lista cambió", () => void (h.names = ["Ana", "Beto", "Nora"])],
    ["entró otra persona", () => void (h.cuenta = "GBBB")],
  ])("si mientras esperaba %s, no pregunta ni sella", async (_que, cambia) => {
    try {
      const { sello } = await cortado();
      await esperando();
      cambia();
      vuelve();
      await sello;
      expect(pedidos).toHaveLength(1);
      expect(h.sealOnChain).not.toHaveBeenCalled();
    } finally {
      h.cuenta = "GAAA";
    }
  });

  it("si se cierra la sesión mientras espera, deja de prometer que sigue sola antes de que vuelva internet", async () => {
    const { sello } = await cortado();
    try {
      await esperando();
      expect(linea()).toBe("No tenés internet. Sigo solo apenas vuelva.");
      h.cuenta = null;
      document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
      await vi.waitFor(() => expect(linea()).toBe("No tenés internet."), espera);
    } finally {
      vuelve();
      await sello;
      h.cuenta = "GAAA";
    }
    expect(pedidos).toHaveLength(1);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it.each([
    ["se cerró la sesión, la lista se abre: nadie más la iba a abrir, y la tecla quedaba apagada", null, false],
    ["sigue la misma, la lista sigue cerrada hasta saber en qué quedó", "GAAA", true],
  ])("si al volver internet %s", async (_que, cuenta, cerrada) => {
    try {
      const { sello } = await cortado(() => null, {}, () => void (h.cerrada = true));
      await esperando();
      h.cuenta = cuenta;
      vuelve();
      await sello;
      expect(h.cerrada).toBe(cerrada);
      expect(h.sealOnChain).not.toHaveBeenCalled();
      // El sello guardado sigue siendo de quien lo pidió.
      expect(localStorage.getItem("tinkazo.llave.testnet.pendiente")).toContain(C_DE_PRUEBA);
    } finally {
      h.cuenta = "GAAA";
    }
  });

  it("si otra pestaña ya resolvió ese sello, la llave no toma el pedido y la tecla vuelve a ser de la persona", async () => {
    const { sello } = await cortado(() => null);
    await esperando();
    vuelve();
    await sello;
    expect(pedidos).toHaveLength(2);
    expect(tecla().textContent).not.toBe("Esperando internet…");
    // El camino de la otra cuenta tampoco lo toma.
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("Seguir sin sello con el sello de la llave en duda no pasa al modo libre: lo toma la llave, que pregunta", async () => {
    h.sellarConLlave.mockResolvedValue(undefined);
    const { freeze } = await conLaLlave();
    const { app } = await import("../state");
    await freeze({ sinSello: true, saltarChequeo: true, sinLlave: true });
    expect(h.sellarConLlave).toHaveBeenCalledTimes(1);
    expect(app.frozen).toBeNull();
  });
});
