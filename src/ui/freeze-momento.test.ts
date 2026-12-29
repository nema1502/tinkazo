// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El momento del sorteo con el ingreso propio, en `freeze.ts` de verdad (#557): la tecla dice antes del toque lo que va a pasar, y
 * el toque hace eso. Si dice Elegir tu cuenta para sellar o Recibir mis sorteos del mes, no sella ni abre otra cosa. La sesión propia nunca
 * sigue por el camino del proveedor, y la pregunta Este sorteo cuenta no sale al sellar. Con la bandera apagada, como hoy. Lo
 * simulado es la llave del botón, la red y la página, como en `freeze-llave.test.ts`.
 */

const h = vi.hoisted(() => {
  const conLlave = vi.fn();
  const h = {
    sinGrabar: false,
    /** Quién pidió el sello, si ya no es quien está adentro. */
    quien: undefined as string | undefined,
    sesion: { address: "GSESION", label: "Google" } as { address: string; label: string } | null,
    remember: vi.fn(),
    /** Mis sorteos de quien está adentro. */
    historia: [] as Array<Record<string, unknown>>,
    recordarPremio: vi.fn(),
    sealOnChain: vi.fn(),
    esperar: vi.fn(),
    /** La caja de la red: la que puso sola la revisión previa, y la que salió después de un toque (un sello que no entró). */
    cajaPrevia: false,
    cajaDelToque: false,
    limpiarRed: vi.fn(),
    /** El camino del botón es el de la llave. */
    tomaElBoton: false,
    conLlave,
    /** La llave toma el toque (sella) o lo deja al camino de hoy. */
    porLaLlave: true,
    confirmar: vi.fn(async () => true),
    /** La cuenta del proveedor, para quien eligió Sellar de otra forma. */
    proveedor: vi.fn(),
    /** Las pantallas de fallo de la llave que se abrieron. */
    fallos: [] as string[],
    /** Qué iba a hacer el toque cada vez que la tecla avisó de la huella (#850). */
    avisos: [] as string[],
    /** El módulo de la llave ya bajó (`laLlave`). */
    conModulo: true,
    /** Hay una sala de campaña de empresa viva en este navegador, y la lista es la que pasó su panel. */
    salaDeCampana: false,
    listaDeCampana: false,
    /** La llave del botón: el toque sella enseguida, con la cuenta de este aparato (una C) como organizadora en el contrato. */
    moduloDeLaLlave: () => ({
      laLlave: () => (h.conModulo ? { mostrarFallo: (f: string) => void h.fallos.push(f) } : null),
      accionesSinLista: (volverA: unknown) => ({ sellar: () => undefined, otraForma: () => undefined, volverA, modo: "test", salidas: {} }),
      caminoDelBoton: (): boolean => h.tomaElBoton,
      pintarElBoton: () => undefined,
      avisarQuePideLaHuella: (btn: HTMLElement) => void h.avisos.push(btn.dataset.momento ?? "sellar"),
      esperarElToque: (seguir: () => void) => h.esperar(seguir),
      seguirElMismoToque: () => undefined,
      sellarConLlave: (_o: unknown, p: { alQuedarSellada: (d: Record<string, unknown>) => void }) => {
        conLlave();
        if (!h.porLaLlave) return null;
        p.alQuedarSellada({ ...(h.quien ? { quien: h.quien } : {}), names: ["Ana", "Beto"], hash: "07".repeat(32), prize: "Una mochila", numWinners: 1, round: 123, ts: 1_800_000_000, raffleId: 42n, sealTx: "ab".repeat(32), cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW" });
        return Promise.resolve();
      },
    }),
  };
  return h;
});

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "testnet", contractId: "CREAL" } };
});
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async () => undefined,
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
vi.mock("../campana/en-curso", async (orig) => ({
  ...(await orig<typeof import("../campana/en-curso")>()),
  hayCampanaActiva: () => h.salaDeCampana,
  esListaDeCampana: () => h.listaDeCampana,
  campanaDeLaLista: () => null,
  listaCambiadaDeLaCampana: () => false,
}));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c, origenActual: () => "" }));
vi.mock("./sello-seguro", async (orig) => ({
  ...(await orig<typeof import("./sello-seguro")>()),
  leerPendiente: () => null,
  guardarPendiente: () => undefined,
  sellarSinDuplicar: async (inicial: { round: number; ts: number }, o: { sellar: (r: number) => Promise<unknown> }) => {
    await o.sellar(inicial.round);
    return { raffleId: 1n, txHash: "H", round: inicial.round, ts: inicial.ts };
  },
}));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => false, enStand: () => false, sinGrabar: () => h.sinGrabar }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  canAnchor: () => true,
  claveDeSellar: () => "freeze",
  currentSession: () => h.sesion,
  estadoDeLaCuenta: () => ({ estado: h.sesion ? "dentro" : "fuera" }),
  billeteraEnOtraRed: () => false,
  frenarPorOtraRed: async () => false,
  cerrarSesion: () => undefined,
  openPicker: () => undefined,
}));
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: () => h.confirmar(), marcarSellandoAhora: () => undefined, pasarAModo: () => true, puedeCambiarDeModo: () => true }));
vi.mock("./participants", () => ({ cerrarLista: () => undefined, olvidarBorrador: () => undefined, parseNames: () => ["Ana", "Beto"], setList: () => undefined }));
vi.mock("./red", () => ({
  cajaDeLaRevisionPrevia: () => h.cajaPrevia,
  chequearAntesDeSellar: async () => true,
  hayAccionDeRed: () => h.cajaPrevia || h.cajaDelToque,
  limpiarRed: () => h.limpiarRed(),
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
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: (...a: unknown[]) => h.recordarPremio(...a) }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: (...a: unknown[]) => h.remember(...a), renderHistory: () => undefined, historyOf: () => h.historia }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));
// La llave del botón: el toque sella enseguida. Lo que tiene que bajar tarde o nunca lo cambia cada prueba con `vi.doMock` (el
// resultado de esta fábrica queda guardado aunque se reinicien los módulos).
vi.mock("./llave-sello", () => h.moduloDeLaLlave());

function armarPagina(): void {
  document.body.innerHTML = `<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><input id="prize" value="Una mochila"><input id="nw" type="number" value="1"><div id="seal-status"></div>${["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left"].map((id) => `<div id="${id}"></div>`).join("")}<button id="btn-draw"></button><button id="g-wheel"></button>`;
  Element.prototype.scrollIntoView = () => undefined;
}

const PROPIA = { address: `tk:${"a".repeat(64)}`, label: "Tinkazo" };
const calma = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.resetModules();
  h.sinGrabar = false;
  h.quien = undefined;
  h.sesion = PROPIA;
  h.remember.mockReset();
  h.historia = [];
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.conLlave.mockReset();
  h.confirmar.mockReset();
  h.confirmar.mockResolvedValue(true);
  h.porLaLlave = true;
  h.proveedor.mockReset();
  h.fallos = [];
  h.avisos = [];
  h.conModulo = true;
  h.salaDeCampana = false;
  h.listaDeCampana = false;
  localStorage.clear();
  armarPagina();
  // La llave de la red de prueba, que es la red de la página en estas pruebas.
  vi.stubEnv("VITE_LLAVE", "prueba");
  vi.stubEnv("VITE_INGRESO_PROPIO", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** La tecla y el ingreso, con lo que se leyó con la página quieta. */
async function preparar(lecturas: Parameters<typeof import("../ingreso/tecla").anotarDelMomento>[0] = {}) {
  const f = await import("./freeze");
  const tecla = await import("../ingreso/tecla");
  const hechas: string[] = [];
  tecla.ponerAcciones({
    "abrir-preparar": () => void hechas.push("preparar"),
    "abrir-proveedor": () => {
      hechas.push("proveedor");
      h.proveedor();
    },
    // La ventana de la otra forma de sellar, que nombra a dónde va antes de ir (#792).
    "ofrecer-otra-forma": () => {
      hechas.push(tecla.enElMomento() ? "otra forma, con el sello en curso" : "otra forma");
    },
    "recibir-del-mes": () => void hechas.push("recibir"),
    "abrir-sumar": () => void hechas.push("sumar"),
    "abrir-navegador": () => void hechas.push("navegador"),
  });
  tecla.anotarDelMomento({ aparato: "sirve", quedan: null, delMes: false, ahoraNo: false, redCaida: false, leida: true, de: h.sesion?.address ?? null, ...lecturas });
  f.refreshFreezeLabel();
  await calma();
  return { f, hechas };
}

/** Este aparato tiene la llave de quien está adentro. */
async function conLaLlaveEnElAparato(): Promise<void> {
  const { marcaPara } = await import("../llave/dueno");
  localStorage.setItem("tinkazo.llave.testnet.cuentas", JSON.stringify([{ cuenta: "C", dueno: marcaPara(PROPIA.address) }]));
}

const tecla = (): string => document.getElementById("btn-freeze")?.textContent ?? "";

describe("con el ingreso propio", () => {
  it("sin la llave en este aparato la tecla dice Preparar esta compu, y su toque abre eso: no sella", async () => {
    const { f, hechas } = await preparar({ tipo: "compu" });
    expect(tecla()).toBe("Preparar esta compu");
    await f.freeze();
    expect(hechas).toEqual(["preparar"]);
    expect(h.conLlave).not.toHaveBeenCalled();
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("sin sorteos y con los del mes para pedir, la tecla lo dice antes del toque, y el toque los pide", async () => {
    await conLaLlaveEnElAparato();
    const { f, hechas } = await preparar({ quedan: 0, delMes: true });
    expect(tecla()).toBe("Recibir mis sorteos del mes");
    await f.freeze();
    expect(hechas).toEqual(["recibir"]);
    expect(h.conLlave).not.toHaveBeenCalled();
  });

  it("la tecla avisa de la huella cuando ya sabe qué hace su toque, no antes (#850)", async () => {
    await conLaLlaveEnElAparato();
    const { f } = await preparar({ quedan: 0, delMes: true });
    f.refreshFreezeLabel();
    expect(h.avisos.at(-1)).toBe("recibir-del-mes");
    // Con los sorteos ya recibidos, la misma pintada que la deja en Sellar es la que avisa: no hace falta otra.
    (await import("../ingreso/tecla")).anotarDelMomento({ quedan: 4, delMes: false });
    f.refreshFreezeLabel();
    expect(h.avisos.at(-1)).toBe("sellar");
  });

  it("con la llave y sorteos, la tecla dice Sellar y el toque sella con la llave", async () => {
    await conLaLlaveEnElAparato();
    const { f, hechas } = await preparar({ quedan: 4 });
    expect(tecla()).not.toMatch(/Elegir tu cuenta para sellar/);
    // Lo que pasa después del sello toca partes de la página que acá no están.
    await f.freeze().catch(() => undefined);
    expect(hechas).toEqual([]);
    expect(h.conLlave).toHaveBeenCalledTimes(1);
  });

  it("si la llave no toma el toque, la sesión propia no sigue por el camino del proveedor, y el toque no queda mudo", async () => {
    await conLaLlaveEnElAparato();
    h.porLaLlave = false;
    const { f } = await preparar({ quedan: 4 });
    await f.freeze();
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.confirmar).not.toHaveBeenCalled();
    // La pantalla de fallo de la llave, con Probar de nuevo y Sellar de otra forma.
    expect(h.fallos).toEqual(["F3"]);
    expect(h.proveedor).not.toHaveBeenCalled();
  });

  it("si lo de la llave no bajó, la línea junto a la tecla dice que pruebe de nuevo", async () => {
    await conLaLlaveEnElAparato();
    h.porLaLlave = false;
    h.conModulo = false;
    const { f } = await preparar({ quedan: 4 });
    await f.freeze();
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(document.getElementById("llave-espera")?.textContent).toBe("No pudimos preparar tu desbloqueo. Revisá tu conexión y tocá Sellar otra vez.");
  });

  it("Sellar de otra forma desde una pantalla de la llave abre su ventana, que dice antes a dónde va, y nunca la cuenta del proveedor sola (#792)", async () => {
    await conLaLlaveEnElAparato();
    h.porLaLlave = false;
    const { f, hechas } = await preparar({ quedan: 4 });
    await f.freeze({ sinLlave: true } as Parameters<typeof f.freeze>[0]);
    expect(hechas).toEqual(["otra forma"]);
    expect(h.proveedor).not.toHaveBeenCalled();
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("los sorteos que quedan son de quien los leyó: con otra persona adentro no frenan la tecla", async () => {
    await conLaLlaveEnElAparato();
    const { f } = await preparar({ quedan: 0, delMes: false, de: `tk:${"b".repeat(64)}` });
    expect(tecla()).not.toBe("Sumar sorteos");
    await f.freeze().catch(() => undefined);
    expect(h.conLlave).toHaveBeenCalledTimes(1);
  });

  it("Ahora no anotado en el aparato cambia la tecla en la pintada siguiente, sin otra lectura", async () => {
    const { f } = await preparar({ tipo: "celular" });
    expect(tecla()).toBe("Preparar este celular");
    const { anotarAhoraNo } = await import("../llave/sin-resolver");
    anotarAhoraNo("testnet", Date.now(), PROPIA.address, localStorage);
    f.refreshFreezeLabel();
    const { teclaDe } = await import("../ingreso/tecla");
    expect(teclaDe({ red: "testnet", sesion: PROPIA, retomando: false, llave: false, ganadores: 1 })).toBe("proveedor");
    // Con otra frase: lo que abre es otra cosa.
    expect(tecla()).toBe("Elegir tu cuenta para sellar");
  });

  it.each([
    ["sin la llave en este aparato", {}],
    ["sin sorteos que alcancen", { quedan: 0 }],
    ["sin una respuesta firme del estado", { leida: false, fallo: PROPIA.address }],
  ] as const)("en la demo, el ensayo o el stand (%s) la tecla es la de siempre, y su toque no abre otra cosa", async (_caso, lecturas) => {
    h.sinGrabar = true;
    const { f, hechas } = await preparar(lecturas);
    const btn = document.getElementById("btn-freeze") as HTMLButtonElement;
    expect(btn.dataset.momento).toBeUndefined();
    expect(tecla()).not.toMatch(/Preparar|Sumar|Retomando|Probar/);
    await f.freeze().catch(() => undefined);
    expect(hechas).toEqual([]);
    expect(document.getElementById("llave-espera")).toBeNull();
  });

  it("sin una respuesta firme del estado no ofrece preparar: la tecla espera, y su toque dice por qué", async () => {
    const { f, hechas } = await preparar({ leida: false });
    expect(tecla()).toBe("Retomando tu cuenta…");
    await f.freeze();
    expect(hechas).toEqual([]);
    expect(document.getElementById("llave-espera")?.textContent).toBe("Estamos retomando tu cuenta. Un momento.");
  });

  it("con la cuenta del proveedor, Este sorteo cuenta se pregunta como siempre: no la aceptó en la ventana propia", async () => {
    h.sesion = { address: "GSESION", label: "Google" };
    h.porLaLlave = false;
    const { f } = await preparar();
    await f.freeze().catch(() => undefined);
    await calma();
    expect(h.confirmar).toHaveBeenCalled();
  });

  it("el sello en curso queda anotado para el ingreso, desde el toque hasta que termina", async () => {
    await conLaLlaveEnElAparato();
    const tecla = await import("../ingreso/tecla");
    let durante = false;
    h.conLlave.mockImplementation(() => void (durante = tecla.enElMomento()));
    const { f } = await preparar({ quedan: 4 });
    await f.freeze().catch(() => undefined);
    expect(durante).toBe(true);
  });
});

describe("una lista de campaña de empresa con la sesión propia", () => {
  it("la tecla dice Elegir tu cuenta para sellar esta lista antes del toque, y su toque lleva a la cuenta del proveedor: no sella ni muestra un fallo", async () => {
    await conLaLlaveEnElAparato();
    h.salaDeCampana = true;
    h.listaDeCampana = true;
    const { f, hechas } = await preparar({ quedan: 4 });
    expect(tecla()).toBe("Elegir tu cuenta para sellar esta lista");
    await f.freeze();
    expect(hechas).toEqual(["proveedor"]);
    expect(h.conLlave).not.toHaveBeenCalled();
    expect(h.fallos).toEqual([]);
  });

  it("si el toque llega a sellar igual, dice por qué junto a la tecla, sin la pantalla de fallo de preparar el aparato", async () => {
    await conLaLlaveEnElAparato();
    // La tecla no la vio (la sala se abrió recién en otra pestaña), pero el sello sí: la llave no sella listas de campaña.
    h.listaDeCampana = true;
    h.porLaLlave = false;
    const { f } = await preparar({ quedan: 4 });
    await f.freeze();
    expect(h.fallos).toEqual([]);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(document.getElementById("llave-espera")?.textContent).toBe("Esta lista es de una campaña y se sella con tu cuenta de Google.");
    // Y la tecla dice ahora lo que hace su toque: nunca una línea sin una acción.
    expect(tecla()).toBe("Elegir tu cuenta para sellar esta lista");
  });

  it("fuera de una campaña, nada cambia: la tecla dice Sellar", async () => {
    await conLaLlaveEnElAparato();
    h.salaDeCampana = true;
    await preparar({ quedan: 4 });
    expect(tecla()).not.toMatch(/Elegir tu cuenta para sellar/);
  });
});

describe("un sello de esta lista que quedó en duda (#608)", () => {
  it("aunque este aparato ya no tenga la llave, la tecla no dice Preparar y su toque no lo abre: pregunta por el sello primero", async () => {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    const huella = bytesToHex(listHash(["Ana", "Beto"]));
    // El sello guardado de un toque anterior que no se sabe si entró, y la cuenta de este aparato ya olvidada por perdida.
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", huella, cantidad: 2, ganadores: 1, meta: "Una mochila", ronda: 7, nonce: "1", vence: 100, func: "AAAA", auth: "BBBB", desde: Date.now() }]));
    // Tras recargar, la lectura de la lista se adelanta a la descarga de la llave.
    let liberar!: () => void;
    const descarga = new Promise<void>((resolve) => (liberar = resolve));
    vi.doMock("./llave-sello", async () => {
      await descarga;
      return h.moduloDeLaLlave();
    });
    try {
      const { f, hechas } = await preparar({ tipo: "celular" });
      expect(tecla()).not.toBe("Preparar este celular");
      expect(document.getElementById("btn-freeze")?.dataset.momento).toBeUndefined();
      await f.freeze();
      expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
      expect(h.conLlave).not.toHaveBeenCalled();
      await calma();
      expect(hechas).toEqual([]);
      expect(h.proveedor).not.toHaveBeenCalled();
    } finally {
      liberar();
      await calma();
      vi.doMock("./llave-sello", () => h.moduloDeLaLlave());
    }
  });
});

describe("la tecla de quien ya tiene la llave", () => {
  it("justo después de Siguiente premio no dice Preparar: la guarda del doble toque no es la llave", async () => {
    await conLaLlaveEnElAparato();
    const { f, hechas } = await preparar({ quedan: 4, tipo: "celular" });
    try {
      f.unfreeze("");
    } catch {
      /* la página de la prueba no tiene todo lo que suelta el sorteo: la guarda ya quedó puesta */
    }
    f.refreshFreezeLabel();
    expect(tecla()).not.toMatch(/Preparar/);
    // El toque apurado no abre preparar: la guarda lo frena, como a todos.
    await f.freeze().catch(() => undefined);
    expect(hechas).toEqual([]);
  });
});

describe("lo que el toque va a necesitar", () => {
  it("quien verifica el número se baja con la página quieta y la lista lista, una sola vez: al sellar no se baja nada (#705)", async () => {
    const hechos: string[] = [];
    class Hilo {
      constructor(url: URL) {
        hechos.push(url.pathname);
      }
      terminate(): void {}
    }
    vi.stubGlobal("Worker", Hilo);
    try {
      const { f } = await preparar({ quedan: 4 });
      expect(hechos).toHaveLength(1);
      expect(hechos[0]).toContain("bls.worker");
      f.refreshFreezeLabel();
      expect(hechos).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sin conexión no se pide: un archivo que no baja no se vuelve a intentar. Al volver la red se pide con la pintada que sigue", async () => {
    let hechos = 0;
    vi.stubGlobal("Worker", class {
      constructor() {
        hechos++;
      }
      terminate(): void {}
    });
    const red = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const { f } = await preparar({ quedan: 4 });
      expect(hechos).toBe(0);
      red.mockReturnValue(true);
      f.refreshFreezeLabel();
      expect(hechos).toBe(1);
    } finally {
      red.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe("con la bandera apagada, como hoy", () => {
  it("la tecla no cambia y el toque sigue a la llave", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    const { f, hechas } = await preparar();
    expect(tecla()).not.toMatch(/Elegir tu cuenta para sellar/);
    await f.freeze().catch(() => undefined);
    expect(hechas).toEqual([]);
  });

  it("con la cuenta del proveedor, Este sorteo cuenta se pregunta como siempre", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    h.sesion = { address: "GSESION", label: "Google" };
    h.porLaLlave = false;
    const { f } = await preparar();
    await f.freeze().catch(() => undefined);
    await calma();
    expect(h.confirmar).toHaveBeenCalled();
  });
});

describe("un toque de Sellar que espera para seguir solo", () => {
  it("sigue siendo el momento del sorteo: el ingreso no ve la página quieta, y al seguir sella aunque la tecla haya cambiado", async () => {
    await conLaLlaveEnElAparato();
    let seguir: (() => void) | null = null;
    let tecla: typeof import("../ingreso/tecla") | null = null;
    // La llave deja el toque esperando (el aparato que se mira, lo que baja) y lo sigue sola después, como `esperarElToque`.
    vi.doMock("./llave-sello", () => ({
      ...h.moduloDeLaLlave(),
      sellarConLlave: (_o: unknown, p: { sellar: () => void }) => {
        h.conLlave();
        if (seguir === null) {
          seguir = () => p.sellar();
          tecla?.anotarToqueQueEspera(Date.now() + 30_000);
        }
        return Promise.resolve();
      },
    }));
    try {
      tecla = await import("../ingreso/tecla");
      let quieta = 0;
      document.addEventListener(tecla.AVISO_QUIETA, () => void quieta++);
      const { f, hechas } = await preparar({ quedan: 4 });
      await f.freeze().catch(() => undefined);
      expect(h.conLlave).toHaveBeenCalledTimes(1);
      // El toque terminó su primera vuelta pero sigue esperando: nada se ofrece encima.
      expect(tecla.enElMomento()).toBe(true);
      expect(quieta).toBe(0);
      // Mientras espera, la tecla pasaría a pedir los del mes. El toque que sigue es el de Sellar que la persona leyó.
      tecla.anotarDelMomento({ quedan: 0, delMes: true, de: PROPIA.address });
      (seguir as unknown as () => void)();
      await calma();
      expect(hechas).toEqual([]);
      expect(h.conLlave).toHaveBeenCalledTimes(2);
    } finally {
      vi.doMock("./llave-sello", () => h.moduloDeLaLlave());
    }
  });

  it("mientras el toque espera que baje lo de la llave, sigue siendo el momento, y al seguir sella aunque la tecla haya cambiado", async () => {
    await conLaLlaveEnElAparato();
    let llegar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (llegar = r));
    let seguir: (() => void) | null = null;
    h.esperar.mockImplementation((s: () => void) => void (seguir = s));
    vi.doMock("./llave-sello", async () => {
      await llega;
      return { ...h.moduloDeLaLlave(), sellarConLlave: () => (h.conLlave(), Promise.resolve()) };
    });
    try {
      const tecla = await import("../ingreso/tecla");
      let quieta = 0;
      document.addEventListener(tecla.AVISO_QUIETA, () => void quieta++);
      const f = await import("./freeze");
      tecla.anotarDelMomento({ aparato: "sirve", quedan: 4, delMes: false, ahoraNo: false, redCaida: false, leida: true, de: PROPIA.address });
      f.refreshFreezeLabel();
      await f.freeze().catch(() => undefined);
      expect(h.conLlave).not.toHaveBeenCalled();
      expect(tecla.enElMomento()).toBe(true);
      expect(quieta).toBe(0);
      llegar();
      for (let i = 0; i < 10; i++) await calma();
      expect(seguir).not.toBeNull();
      expect(tecla.enElMomento()).toBe(true);
      expect(quieta).toBe(0);
      tecla.anotarDelMomento({ quedan: 0, delMes: true, de: PROPIA.address });
      (seguir as unknown as () => void)();
      await calma();
      expect(h.conLlave).toHaveBeenCalledTimes(1);
    } finally {
      h.esperar.mockReset();
      vi.doMock("./llave-sello", () => h.moduloDeLaLlave());
    }
  });

  it("si el toque deja de esperar sin seguir, recién ahí la página queda quieta", async () => {
    const tecla = await import("../ingreso/tecla");
    let quieta = 0;
    document.addEventListener(tecla.AVISO_QUIETA, () => void quieta++);
    tecla.anotarSelloEnCurso(true);
    tecla.anotarToqueQueEspera(Date.now() + 30_000);
    tecla.anotarSelloEnCurso(false);
    expect(tecla.enElMomento()).toBe(true);
    expect(quieta).toBe(0);
    tecla.anotarToqueQueEspera(null);
    expect(tecla.enElMomento()).toBe(false);
    expect(quieta).toBe(1);
  });

  it("pasado su tope, el toque se suelta solo", async () => {
    vi.useFakeTimers();
    try {
      const tecla = await import("../ingreso/tecla");
      let quieta = 0;
      document.addEventListener(tecla.AVISO_QUIETA, () => void quieta++);
      tecla.anotarToqueQueEspera(Date.now() + 30_000);
      expect(tecla.enElMomento()).toBe(true);
      vi.advanceTimersByTime(30_001);
      expect(tecla.enElMomento()).toBe(false);
      expect(quieta).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
