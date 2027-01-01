// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * La pantalla completa con el ingreso propio, en `freeze.ts` de verdad (#656): si la llave no toma el toque de Sellar, la sesión propia
 * no sella por otro camino, así que el toque no pide la pantalla completa (antes la pedía y la soltaba enseguida, y el proyector
 * saltaba a grande con la pantalla de un fallo). Con la cuenta del proveedor, como siempre. Junto a la tecla no aparece ninguna forma de
 * sellar sin la llave. La misma página de mentira que `freeze-momento.test.ts`.
 */

const h = vi.hoisted(() => {
  const conLlave = vi.fn();
  const h = {
    sinGrabar: false,
    /** Quién pidió el sello, si ya no es quien está adentro. */
    quien: undefined as string | undefined,
    sesion: { address: "GSESION", label: "Google" } as { address: string; label: string } | null,
    remember: vi.fn(),
    /** La caja de Seguir sin sello, y lo que insiste solo. */
    verSinSello: vi.fn(),
    reintentar: vi.fn(() => ({ fin: new Promise(() => undefined), cancelar: () => undefined, reintentarYa: () => undefined })),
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
    confirmar: vi.fn(async (_enElToque?: () => void) => true),
    /** Falta la pregunta del primer sello en Oficial. */
    faltaConfirmar: false,
    /** La cuenta del proveedor, para quien eligió Sellar de otra forma. */
    proveedor: vi.fn(),
    /** Los pedidos de pantalla completa. */
    pedirGrande: vi.fn(),
    /** Las pantallas de fallo de la llave que se abrieron. */
    fallos: [] as string[],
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
      avisarQuePideLaHuella: () => undefined,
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
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: (f?: () => void) => h.confirmar(f), haceFaltaConfirmar: () => h.faltaConfirmar, yaConfirmoPrimerOficial: () => !h.faltaConfirmar, marcarSellandoAhora: () => undefined, pasarAModo: () => true, puedeCambiarDeModo: () => true }));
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
  verSinSello: async (...a: unknown[]) => h.verSinSello(...a),
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => true }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: (...a: unknown[]) => h.pedirGrande(...a), soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: (...a: unknown[]) => h.recordarPremio(...a) }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./espera", () => ({ mostrarEspera: () => false, esperaAbierta: () => false, nacioElNumero: () => undefined, pintarNumerosVistos: () => undefined }));
vi.mock("./sin-sello", () => ({ reintentarSello: () => h.reintentar() }));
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

// La cuenta regresiva de una lista que quedó cerrada no sigue en la prueba siguiente.
sinIntervalosSueltos();

const PROPIA = { address: `tk:${"a".repeat(64)}`, label: "Tinkazo" };
const calma = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.resetModules();
  h.sinGrabar = false;
  h.quien = undefined;
  h.sesion = PROPIA;
  h.remember.mockReset();
  h.verSinSello.mockReset();
  h.reintentar.mockReset();
  h.historia = [];
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.conLlave.mockReset();
  h.confirmar.mockReset();
  h.confirmar.mockResolvedValue(true);
  h.porLaLlave = true;
  h.proveedor.mockReset();
  h.pedirGrande.mockReset();
  h.fallos = [];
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

describe("Seguir sin sello con la sesión propia", () => {
  it.each([
    ["con su llave", true, 4],
    ["sin su llave en este aparato, con la tecla diciendo otra cosa", false, null],
  ])("%s: sigue sin sello y no promete seguir intentando, porque sin la persona no hay con qué firmar", async (_que, conLlave, quedan) => {
    if (conLlave) await conLaLlaveEnElAparato();
    h.porLaLlave = false;
    const { f, hechas } = await preparar({ quedan });
    // Lo que muestra la lista cerrada, que las demás pruebas de este archivo no miran.
    for (const id of ["k-entries", "wait-id", "entities", "gamepick", "rules-text", "rules-pre-text"]) document.body.insertAdjacentHTML("beforeend", `<div id="${id}"></div>`);
    await f.freeze({ sinSello: true, saltarChequeo: true, sinLlave: true });
    expect((await import("../state")).app.frozen).toMatchObject({ sinSello: true });
    expect(hechas).toEqual([]);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.reintentar).not.toHaveBeenCalled();
    // Ninguna caja dice que el sello no entró a tiempo: no se mandó ninguno, y que va sin sello ya lo dice la pantalla.
    expect(h.verSinSello).not.toHaveBeenCalled();
  });

  it.each([
    ["sella con su llave: no se insiste con la otra cuenta, que mandaría un sello que no pidió", true, 0],
    ["sella con ella: se sigue intentando, como siempre", false, 1],
  ])("quien entró con la cuenta del proveedor y %s", async (_que, sellaConSuLlave, veces) => {
    h.sesion = { address: "GSESION", label: "Google" };
    h.porLaLlave = false;
    h.reintentar.mockImplementation(() => ({ fin: new Promise(() => undefined), cancelar: () => undefined, reintentarYa: () => undefined }));
    const { f } = await preparar({ quedan: 4 });
    for (const id of ["k-entries", "wait-id", "entities", "gamepick", "rules-text", "rules-pre-text"]) document.body.insertAdjacentHTML("beforeend", `<div id="${id}"></div>`);
    await f.freeze({ sinSello: true, saltarChequeo: true, sinLlave: true, sellaConSuLlave });
    expect((await import("../state")).app.frozen).toMatchObject({ sinSello: true });
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.reintentar).toHaveBeenCalledTimes(veces);
    expect(h.verSinSello).toHaveBeenCalledTimes(veces);
  });
});

describe("con la cuenta de los dólares de visita (#725)", () => {
  it("la tecla dice que retoma y ningún toque sella, ni con la llave ni con esa cuenta. Al volver, sella como siempre", async () => {
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
    await conLaLlaveEnElAparato();
    const { f } = await preparar({ quedan: 4 });
    const { retomarLaQuePagaCon } = await import("./cuenta-que-paga");
    let visita = true;
    retomarLaQuePagaCon({ hay: () => false, retomar: async () => null, deVisita: () => visita });
    h.sesion = { address: "GSESION", label: "Google" };
    f.refreshFreezeLabel();
    expect(tecla()).toContain("Retomando tu cuenta");
    await f.freeze();
    expect(document.getElementById("llave-espera")?.textContent).toContain("Estamos retomando tu cuenta.");
    expect(h.conLlave).not.toHaveBeenCalled();
    expect(h.sealOnChain).not.toHaveBeenCalled();
    visita = false;
    h.sesion = PROPIA;
    f.refreshFreezeLabel();
    // La llave que no toma el toque corta ahí: alcanza para saber que el toque ya sella.
    h.porLaLlave = false;
    await f.freeze();
    expect(h.conLlave).toHaveBeenCalledTimes(1);
  });
});

describe("con la cuenta de los dólares de visita y una lista que quedó en duda (#725)", () => {
  it("el toque no la sella ni la pregunta con esa cuenta: dice que ya vuelve la de siempre", async () => {
    vi.stubEnv("VITE_COMPRA_CON_DOLARES", "1");
    await conLaLlaveEnElAparato();
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", huella: bytesToHex(listHash(["Ana", "Beto"])), cantidad: 2, ganadores: 1, meta: "Una mochila", ronda: 7, nonce: "1", vence: 100, func: "AAAA", auth: "BBBB", desde: Date.now() }]));
    const { f } = await preparar({ quedan: 4 });
    (await import("./cuenta-que-paga")).retomarLaQuePagaCon({ hay: () => false, retomar: async () => null, deVisita: () => true });
    h.sesion = { address: "GSESION", label: "Google" };
    h.porLaLlave = false;
    await f.freeze().catch(() => undefined);
    expect(document.getElementById("llave-espera")?.textContent).toContain("Estamos retomando tu cuenta.");
    expect(h.conLlave).not.toHaveBeenCalled();
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });
});

describe("la pantalla completa con el ingreso propio", () => {
  it("si la llave no toma el toque, la sesión propia no pide la pantalla completa", async () => {
    await conLaLlaveEnElAparato();
    h.porLaLlave = false;
    const { f } = await preparar({ quedan: 4 });
    await f.freeze();
    expect(h.conLlave).toHaveBeenCalledTimes(1);
    expect(h.pedirGrande).not.toHaveBeenCalled();
    // El toque no queda mudo: la pantalla de fallo de la llave.
    expect(h.fallos).toEqual(["F3"]);
  });

  it("con Sellar de otra forma tampoco: lo que abre es su ventana, no la espera en grande", async () => {
    await conLaLlaveEnElAparato();
    h.porLaLlave = false;
    const { f, hechas } = await preparar({ quedan: 4 });
    await f.freeze({ sinLlave: true } as Parameters<typeof f.freeze>[0]);
    expect(hechas).toEqual(["otra forma"]);
    expect(h.proveedor).not.toHaveBeenCalled();
    expect(h.pedirGrande).not.toHaveBeenCalled();
  });

  it("con la cuenta del proveedor, el toque pide la pantalla completa como siempre", async () => {
    h.sesion = { address: "GSESION", label: "Google" };
    h.porLaLlave = false;
    const { f } = await preparar();
    await f.freeze().catch(() => undefined);
    expect(h.pedirGrande).toHaveBeenCalledTimes(1);
  });

  it("con una billetera de ventana, sellar la aparta en el toque. Seguir sin sello no abre nada, y no tapa con la pantalla completa el botón que hay que tocar", async () => {
    h.sesion = { address: "GSESION", label: "Albedo" };
    h.porLaLlave = false;
    const apartar = vi.fn(() => 1);
    for (const sinSello of [false, true]) {
      apartar.mockClear();
      h.pedirGrande.mockReset();
      vi.resetModules();
      armarPagina();
      (await import("../stellar/billeteras/en-el-toque")).ponerEnElToque({ apartar, apartada: () => true, soltar: () => undefined });
      const { f } = await preparar();
      await f.freeze({ sinSello, saltarChequeo: true } as Parameters<typeof f.freeze>[0]).catch(() => undefined);
      expect([apartar.mock.calls.length, h.pedirGrande.mock.calls.length], String(sinSello)).toEqual(sinSello ? [0, 0] : [1, 0]);
    }
  });

  it("con la pregunta del primer sello en Oficial por contestar, la ventana de la billetera no la tapa: la aparta el toque que contesta", async () => {
    h.sesion = { address: "GSESION", label: "Albedo" };
    h.porLaLlave = false;
    h.faltaConfirmar = true;
    try {
      const apartar = vi.fn(() => 1), soltar = vi.fn(), alPreguntar: number[] = [];
      h.confirmar.mockImplementation(async (enElToque) => {
        alPreguntar.push(apartar.mock.calls.length);
        enElToque?.();
        return false;
      });
      vi.resetModules();
      armarPagina();
      (await import("../stellar/billeteras/en-el-toque")).ponerEnElToque({ apartar, apartada: () => true, soltar });
      const { f } = await preparar();
      await f.freeze({ saltarChequeo: true } as Parameters<typeof f.freeze>[0]).catch(() => undefined);
      expect([alPreguntar, apartar.mock.calls.length, h.pedirGrande.mock.calls.length]).toEqual([[0], 1, 0]);
      expect(soltar).toHaveBeenCalledWith(1);
    } finally {
      h.faltaConfirmar = false;
    }
  });

  it("con la bandera apagada, como hoy: la pide", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    h.porLaLlave = false;
    const { f } = await preparar();
    await f.freeze().catch(() => undefined);
    expect(h.pedirGrande).toHaveBeenCalledTimes(1);
  });

  it("con la cuenta de quien ya salió en otra pestaña no se sella otra lista: se dice, y un toque que ya esperaba sigue", async () => {
    await conLaLlaveEnElAparato();
    const { f } = await preparar({ quedan: 4 });
    const tapada = await import("./cuenta-tapada");
    const { marcarToqueQueEspera } = await import("./toque-que-espera");
    const decir = vi.fn();
    tapada.mirarSiLaCuentaYaSalio(() => true);
    tapada.alTocarLaCuentaQueSalio(decir);
    await f.freeze();
    expect(decir).toHaveBeenCalledTimes(1);
    expect(h.conLlave).not.toHaveBeenCalled();
    h.porLaLlave = false;
    marcarToqueQueEspera(Date.now() + 30_000);
    await f.freeze();
    expect(decir).toHaveBeenCalledTimes(1);
    expect(h.conLlave).toHaveBeenCalledTimes(1);
  });

  it("esa cuenta se dice al armar la lista, no en el toque: la tecla deja de decir Sellar apenas se tapa, y vuelve si se destapa", async () => {
    await conLaLlaveEnElAparato();
    await preparar({ quedan: 4 });
    const { t } = await import("../i18n");
    const { textoDelIngreso } = await import("../ingreso/textos");
    const tapada = await import("./cuenta-tapada");
    const g = await import("./grabacion-en-curso");
    const deSellar = tecla();
    const linea = (): string | null => document.getElementById("cuenta-cerrada-linea")?.textContent ?? null;
    expect(linea()).toBeNull();
    tapada.taparLaCuenta(true);
    expect(tecla()).toBe(t("cuentaSinCerrar"));
    expect(linea()).toBe(textoDelIngreso("inCerradaEspera", "es"));
    g.esperaGuardarse(7n, PROPIA.address);
    expect(tecla()).toBe(textoDelIngreso("inTeclaGuardarAnterior", "es"));
    expect(linea()).toBe(textoDelIngreso("inCerradaGuardar", "es"));
    // La grabación terminó: la tecla deja de decir Guardando sin que nadie toque nada.
    let terminar: () => void = () => undefined;
    const grabando = g.unaGrabacionALaVez(7n, () => new Promise<void>((r) => (terminar = r)));
    expect(tecla()).toBe(textoDelIngreso("inTeclaGuardandoAnterior", "es"));
    terminar();
    await grabando;
    expect(tecla()).toBe(textoDelIngreso("inTeclaGuardarAnterior", "es"));
    g.yaNoEsperaGuardarse(7n);
    tapada.taparLaCuenta(false);
    expect(tecla()).toBe(deSellar);
    expect(linea()).toBeNull();
  });

  it("en el ensayo y el stand esa cuenta no frena nada: la tecla vuelve a la de siempre al empezar, y el toque sigue", async () => {
    await conLaLlaveEnElAparato();
    const { f } = await preparar({ quedan: 4 });
    const tapada = await import("./cuenta-tapada");
    const decir = vi.fn();
    tapada.mirarSiLaCuentaYaSalio(() => true);
    tapada.alTocarLaCuentaQueSalio(decir);
    tapada.taparLaCuenta(true);
    const linea = (): Element | null => document.getElementById("cuenta-cerrada-linea");
    expect(linea()).not.toBeNull();
    try {
      h.sinGrabar = true;
      document.dispatchEvent(new Event("tinkazo:practica"));
      expect(linea()).toBeNull();
      expect(document.getElementById("btn-freeze")?.dataset.momento).toBeUndefined();
      h.porLaLlave = false;
      // La página de mentira no tiene dónde mostrar la lista cerrada: alcanza con que el toque la haya cerrado.
      await f.freeze().catch(() => undefined);
      expect(decir).not.toHaveBeenCalled();
      expect((await import("../state")).app.frozen).not.toBeNull();
    } finally {
      h.sinGrabar = false;
    }
  });

  it("junto a la tecla no aparece ninguna forma de sellar sin la llave", async () => {
    await preparar({ tipo: "compu" });
    expect(tecla()).toBe("Preparar esta compu");
    const textos = [...document.querySelectorAll<HTMLElement>("button, a")].map((b) => b.textContent ?? "");
    expect(textos.filter((x) => /sin llave|otra forma|without a passkey|another way/iu.test(x))).toEqual([]);
  });
});
