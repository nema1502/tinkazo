// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { todoQuieto } from "../prueba-todo-quieto";

/**
 * Lo que hace `freeze.ts` cuando la lista quedó sellada con la llave de quien organiza (`alQuedarSellada`, detrás de
 * VITE_LLAVE): lo mismo que el final del sello de hoy. El sorteo se anota a nombre de la sesión (así el aviso de lo
 * pendiente, Guardarlo ahora y el archivo lo tratan como a los demás, y Ya no uso este aparato no lo esconde), la traba de la
 * cantidad de ganadoras de una campaña se suelta, y la demo y el ensayo no se anotan.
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
    /** Lo que baja como lo de la llave del botón. Lo cambia cada prueba con `bajaAsi`. */
    queBaja: (): unknown => h.moduloDeLaLlave(),
    /** La llave del botón: el toque sella enseguida, con la cuenta de este aparato (una C) como organizadora en el contrato. */
    moduloDeLaLlave: () => ({
      caminoDelBoton: (): boolean => h.tomaElBoton,
      pintarElBoton: () => undefined,
      avisarQuePideLaHuella: () => undefined,
      esperarElToque: (seguir: () => void) => h.esperar(seguir),
      seguirElMismoToque: () => undefined,
      sellarConLlave: (_o: unknown, p: { alQuedarSellada: (d: Record<string, unknown>) => void }) => {
        conLlave(p);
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
  billeteraEnOtraRed: () => false,
  frenarPorOtraRed: async () => false,
  cerrarSesion: () => undefined,
  openPicker: () => undefined,
}));
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: async () => true, marcarSellandoAhora: () => undefined }));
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
// La llave del botón: el toque sella enseguida. Lo que tiene que bajar tarde o nunca lo cambia cada prueba con `bajaAsi` (el
// resultado de esta fábrica queda guardado aunque se reinicien los módulos).
vi.mock("./llave-sello", () => h.queBaja() as Record<string, unknown>);

/**
 * Cómo baja lo de la llave del botón desde acá. Se registra otra vez para que lo ya bajado no quede guardado, y siempre la misma fábrica, que
 * lee `queBaja` recién cuando la llaman: si algo de la prueba anterior todavía estaba bajando, dos registros pueden quedar puestos al revés, y
 * con una fábrica distinta en cada uno ganaba la de la prueba anterior (fallaba una de cada quince corridas con la máquina cargada).
 */
function bajaAsi(fabrica: () => unknown): void {
  h.queBaja = fabrica;
  vi.doMock("./llave-sello", () => h.queBaja() as Record<string, unknown>);
}

function armarPagina(): void {
  document.body.innerHTML = `<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><input id="prize" value="Una mochila"><input id="nw" type="number" value="1"><div id="seal-status"></div>${["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left"].map((id) => `<div id="${id}"></div>`).join("")}<button id="btn-draw"></button><button id="g-wheel"></button>`;
  Element.prototype.scrollIntoView = () => undefined;
}

/** Sella con la llave: la primera pintada del botón baja lo de la llave, y el toque sigue por ella. */
async function sellarConLaLlave(): Promise<void> {
  const f = await import("./freeze");
  f.refreshFreezeLabel();
  await new Promise((r) => setTimeout(r, 0));
  await f.freeze().catch(() => undefined);
  await new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
  vi.resetModules();
  h.sinGrabar = false;
  h.quien = undefined;
  h.sesion = { address: "GSESION", label: "Google" };
  h.remember.mockReset();
  h.historia = [];
  h.recordarPremio.mockReset();
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  h.conLlave.mockReset();
  h.esperar.mockReset();
  h.cajaPrevia = false;
  h.cajaDelToque = false;
  h.tomaElBoton = false;
  h.limpiarRed.mockReset();
  localStorage.clear();
  armarPagina();
  vi.stubEnv("VITE_LLAVE", "1");
});

afterEach(async () => {
  // Lo que quedó bajando termina con esta página, y no con la de la prueba siguiente.
  await todoQuieto();
  vi.unstubAllEnvs();
});

describe("la lista sellada con la llave", () => {
  it("se anota en Mis sorteos a nombre de la sesión, como todo sello, con su número y su contrato", async () => {
    await sellarConLaLlave();
    expect(h.remember).toHaveBeenCalledTimes(1);
    expect(h.remember.mock.calls[0]?.[0]).toMatchObject({ organizer: "GSESION", id: "42", contract: "CREAL", listHash: "07".repeat(32), round: 123, names: ["Ana", "Beto"], vistos: 0, llave: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW" });
    expect(h.recordarPremio).toHaveBeenCalledWith("Una mochila");
    // Lo que baja por primera vez se espera acá, con el tiempo de la prueba: el gancho del final tiene menos.
    await todoQuieto();
  });

  it("la fila guarda de qué evento con nombre era al sellar, y sin evento no dice nada (#854)", async () => {
    const { app } = await import("../state"), enUno = (): void => void (app.frozen && (app.frozen.evento = "e1"));
    document.addEventListener("tinkazo:sellado", enUno);
    await sellarConLaLlave();
    document.removeEventListener("tinkazo:sellado", enUno);
    expect(h.remember.mock.calls[0]?.[0]).toMatchObject({ evento: "e1" });
    await sellarConLaLlave();
    expect(h.remember.mock.calls.at(-1)?.[0]).not.toHaveProperty("evento");
  });

  it("si mientras se mandaba entró otra persona, queda a nombre de quien lo pidió", async () => {
    h.quien = "GOTRA";
    await sellarConLaLlave();
    expect(h.remember.mock.calls[0]?.[0]).toMatchObject({ organizer: "GOTRA", id: "42" });
  });

  it("suelta la traba de la cantidad de ganadoras de una campaña, como el final del sello de hoy", async () => {
    const g = await import("./ganadores");
    g.fijarPorCampana(true);
    expect(g.fijoPorCampana()).toBe(true);
    await sellarConLaLlave();
    const despues = await import("./ganadores");
    expect(despues.fijoPorCampana()).toBe(false);
  });

  it("la demo y el ensayo no cuentan ni se anotan", async () => {
    h.sinGrabar = true;
    await sellarConLaLlave();
    expect(h.remember).not.toHaveBeenCalled();
    expect(h.recordarPremio).not.toHaveBeenCalled();
  });
});

describe("la caja de la red con el camino de la llave", () => {
  /** Baja lo de la llave con la primera pintada y vuelve a pintar el botón, ya con su camino. */
  async function pintarConSuCamino(): Promise<void> {
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    await new Promise((r) => setTimeout(r, 0));
    h.limpiarRed.mockReset();
    f.refreshFreezeLabel();
  }

  it("la que puso sola la revisión previa se va: habla de la comisión de hoy, y el botón es de la llave", async () => {
    h.tomaElBoton = true;
    h.cajaPrevia = true;
    await pintarConSuCamino();
    expect(h.limpiarRed).toHaveBeenCalledTimes(1);
  });

  it("la de un sello que no entró se queda: la persona está leyendo por qué", async () => {
    h.tomaElBoton = true;
    h.cajaDelToque = true;
    await pintarConSuCamino();
    expect(h.limpiarRed).not.toHaveBeenCalled();
  });

  it("sin el camino de la llave, ninguna se toca", async () => {
    h.cajaPrevia = true;
    await pintarConSuCamino();
    expect(h.limpiarRed).not.toHaveBeenCalled();
  });
});

describe("sin lo de la llave del botón, con algo de la llave sin resolver para esta lista", () => {
  async function guardarPendiente(): Promise<void> {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    const huella = bytesToHex(listHash(["Ana", "Beto"]));
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", huella, cantidad: 2, ganadores: 1, meta: "Una mochila", ronda: 7, nonce: "1", vence: 100, func: "AAAA", auth: "BBBB", desde: Date.now() }]));
  }

  it("ningún camino la sella, ni el de hoy ni Sellar de otra forma: el botón dice Comprobando y baja lo de la llave", async () => {
    await guardarPendiente();
    const { freeze } = await import("./freeze");
    // Lo de la llave del botón todavía no bajó (ninguna pintada antes del toque).
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.conLlave).not.toHaveBeenCalled();
    expect(h.remember).not.toHaveBeenCalled();
    expect(document.getElementById("seal-status")?.textContent).toBe("Comprobando si la lista ya se selló");
  });

  it("Sellar de otra forma tampoco", async () => {
    await guardarPendiente();
    const { freeze } = await import("./freeze");
    await freeze({ sinLlave: true } as never).catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.conLlave).not.toHaveBeenCalled();
  });

  it("una marca de firmando de esta misma pestaña (de antes de recargar) no frena", async () => {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    const huella = bytesToHex(listHash(["Ana", "Beto"]));
    sessionStorage.setItem("tinkazo.llave.pestana", "pestana-de-aca");
    localStorage.setItem("tinkazo.llave.testnet.firmando", JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", huella, desde: Date.now(), pestana: "pestana-de-aca" }]));
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    // Sin lo de la llave cargado y sin nada sin resolver, sigue por el camino de hoy.
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    sessionStorage.removeItem("tinkazo.llave.pestana");
  });
});

describe("vuelta 4: el botón antes de que baje lo de la llave, y la marca del sello", () => {
  /** Un sello de la llave guardado para esta lista, con la forma entera que lee el módulo. */
  async function huellaDeLaLista(): Promise<string> {
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    return bytesToHex(listHash(["Ana", "Beto"]));
  }
  const C_DE_PRUEBA = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
  const filaDelSello = (huella: string, desde: number): Record<string, unknown> => ({ cuenta: C_DE_PRUEBA, huella, cantidad: 2, ganadores: 1, meta: "Una mochila", ronda: 7, nonce: "1", vence: 100, func: "AAAA", auth: "BBBB", desde });
  const estado = (): string => document.getElementById("seal-status")?.textContent ?? "";
  const boton = (): string => document.getElementById("btn-freeze")?.textContent ?? "";
  /** La línea pegada al botón de un toque que espera. */
  const linea = (): string => document.getElementById("llave-espera")?.textContent ?? "";

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
    // Lo de la llave del botón vuelve a bajar enseguida (esto también saca la que quedó colgada).
    bajaAsi(() => h.moduloDeLaLlave());
    vi.unstubAllGlobals();
  });

  it("con una cuenta de sellar de la llave en este aparato, un toque apurado no sella con la cuenta del proveedor: espera, y el siguiente sigue con la llave", async () => {
    const { claveDe } = await import("../llave/estado");
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C_DE_PRUEBA, dueno: marcaPara("GSESION") }]));
    const { freeze } = await import("./freeze");
    // Lo de la llave del botón todavía no bajó (ninguna pintada antes del toque).
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(h.conLlave).not.toHaveBeenCalled();
    expect(boton()).toBe("Revisando…");
    // El toque no queda mudo: la línea dice qué está pasando.
    expect(linea()).toBe("Un momento. Enseguida confirmás que sos vos.");
    // Bajó: el botón vuelve, la llave se queda con ese toque para seguirlo, y uno nuevo sigue con la llave.
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect(boton()).not.toBe("Revisando…");
    expect(h.esperar).toHaveBeenCalledTimes(1);
    await freeze().catch(() => undefined);
    expect(h.conLlave).toHaveBeenCalledTimes(1);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("mientras el toque espera lo de la llave, la página sabe que sigue en curso, y si no llega lo suelta", async () => {
    vi.useFakeTimers();
    bajaAsi(() => new Promise(() => undefined));
    const { claveDe } = await import("../llave/estado");
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C_DE_PRUEBA, dueno: marcaPara("GSESION") }]));
    const { freeze } = await import("./freeze");
    const { hayToqueQueEspera } = await import("./toque-que-espera");
    const { seTocoSellar } = await import("./logo-a-tiempo");
    expect(hayToqueQueEspera()).toBe(false);
    await freeze().catch(() => undefined);
    // `freeze` ya volvió, pero la tecla sigue en Revisando: el toque no terminó.
    expect(seTocoSellar()).toBe(false);
    expect(boton()).toBe("Revisando…");
    expect(hayToqueQueEspera()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_010);
    expect(boton()).not.toBe("Revisando…");
    expect(hayToqueQueEspera()).toBe(false);
    // Lo que baja por primera vez se espera acá, con el tiempo de la prueba: el gancho del final tiene menos.
    await todoQuieto();
  });

  it("un toque que esperaba y al seguir no llega a sellar (falta responder una pregunta de la lista) ya no queda en curso", async () => {
    vi.doMock("./pregunta-comas", () => ({ faltaResponderLasComas: () => true }));
    try {
      const { freeze } = await import("./freeze");
      const { hayToqueQueEspera, marcarToqueQueEspera } = await import("./toque-que-espera");
      const { seTocoSellar } = await import("./logo-a-tiempo");
      marcarToqueQueEspera(Date.now() + 30_000);
      await freeze();
      expect(seTocoSellar()).toBe(false);
      expect(h.sealOnChain).not.toHaveBeenCalled();
      expect(hayToqueQueEspera()).toBe(false);
    } finally {
      vi.doUnmock("./pregunta-comas");
    }
  });

  it("si lo de la llave del botón no baja a tiempo, el toque siguiente sigue por el camino de hoy (nada quedaba sin resolver)", async () => {
    vi.useFakeTimers();
    // La conexión se colgó: lo de la llave del botón no baja nunca.
    bajaAsi(() => new Promise(() => undefined));
    const { claveDe } = await import("../llave/estado");
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C_DE_PRUEBA, dueno: marcaPara("GSESION") }]));
    const { freeze } = await import("./freeze");
    void freeze().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(boton()).toBe("Revisando…");
    expect(h.sealOnChain).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_010);
    expect(boton()).not.toBe("Revisando…");
    // Se pasa a la forma de siempre, y lo dice.
    expect(linea()).toBe("No pudimos preparar tu desbloqueo. Tocá Sellar y sellás como siempre.");
    vi.useRealTimers();
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("con la cuenta de sellar de otra persona en este aparato, sella como siempre: ni espera ni usa esa cuenta", async () => {
    const { claveDe } = await import("../llave/estado");
    const { marcaPara } = await import("../llave/dueno");
    for (const dueno of [marcaPara("GOTRAPERSONA"), undefined]) {
      localStorage.setItem(claveDe("testnet", "cuentas"), JSON.stringify([{ cuenta: C_DE_PRUEBA, dueno }]));
      h.sealOnChain.mockClear();
      vi.resetModules();
      armarPagina();
      const { freeze } = await import("./freeze");
      await freeze().catch(() => undefined);
      expect(h.sealOnChain, String(dueno)).toHaveBeenCalledTimes(1);
      expect(h.conLlave).not.toHaveBeenCalled();
    }
  });

  /**
   * Lo que baja con la primera pintada del botón (`llave-temprana.ts`) llega: se esperan esos mismos módulos (con la máquina cargada,
   * su primera bajada tarda más que unas vueltas del reloj), y unas vueltas más para que `freeze.ts` los tome y mire el aparato.
   */
  const vueltas = async (): Promise<void> => {
    await import("./llave-temprana");
    // Y Mis sorteos, que ese módulo baja para saber si la persona ya selló con la cuenta del proveedor.
    await import("./history");
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  };

  /**
   * El sello con la cuenta del proveedor sale y no termina: lo sigue el mismo toque desde un reloj, sin nadie que espere su promesa,
   * y lo que haría al terminar (pintar la lista sellada) necesita la página entera, que esta prueba no arma.
   */
  const selloQueNoTermina = (): void => void h.sealOnChain.mockReturnValue(new Promise(() => undefined));

  /** Donde la llave se ofrece: el armado local de la llave, en localhost y en la red de prueba. */
  const dondeSeOfrece = (sirve = true): void => {
    vi.stubEnv("VITE_LLAVE", "prueba");
    vi.stubEnv("VITE_LLAVE_RP_ID", "");
    // El aparato: si tiene un desbloqueo que sirve para la llave.
    vi.stubGlobal("PublicKeyCredential", { isUserVerifyingPlatformAuthenticatorAvailable: async () => sirve });
  };

  it("con Google y sin cuenta de sellar en este aparato, un toque mientras lo de la llave del botón baja lo espera y sigue con él", async () => {
    dondeSeOfrece();
    let llegar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (llegar = r));
    // Lo de la llave del botón, que acá solo cuenta el toque (lo que decide su camino lo prueban sus propias pruebas).
    bajaAsi(async () => {
      await llega;
      return { ...h.moduloDeLaLlave(), sellarConLlave: () => (h.conLlave(), Promise.resolve()) };
    });
    const f = await import("./freeze");
    // La primera pintada del botón empieza a bajarlo, y la persona toca antes de que llegue.
    f.refreshFreezeLabel();
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(boton()).toBe("Revisando…");
    // Todavía no se sabe si se le ofrece preparar el aparato: la línea no lo promete.
    expect(linea()).toBe("Revisando tu cuenta. Un momento…");
    // Llegó: el mismo toque sigue por lo de la llave, que decide su camino.
    llegar();
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
    expect(h.conLlave).toHaveBeenCalledTimes(1);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(boton()).not.toBe("Revisando…");
  });

  it("si lo de la llave del botón no llega a tiempo, el mismo toque sella como siempre, sin error y sin pedir otro toque", async () => {
    dondeSeOfrece();
    selloQueNoTermina();
    vi.useFakeTimers();
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    void f.freeze().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(boton()).toBe("Revisando…");
    expect(h.sealOnChain).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_010);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(boton()).not.toBe("Revisando…");
    expect(linea()).toBe("");
  });

  it("si mientras esperaba la persona hizo otra cosa, no sella sola: pide otro toque, sin error, y ese sella como siempre", async () => {
    dondeSeOfrece();
    vi.useFakeTimers();
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    void f.freeze().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(boton()).toBe("Revisando…");
    // Cambió el premio mientras tanto.
    document.getElementById("prize")?.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(10_010);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(boton()).not.toBe("Revisando…");
    expect(linea()).toBe("Ya está. Tocá Sellar otra vez.");
    vi.useRealTimers();
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
  });

  it("si lo de la llave del botón llega pero la persona hizo otra cosa mientras esperaba, el toque no sigue solo por ningún lado", async () => {
    dondeSeOfrece();
    let llegar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (llegar = r));
    bajaAsi(async () => {
      await llega;
      return { ...h.moduloDeLaLlave(), sellarConLlave: () => (h.conLlave(), null) };
    });
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    await f.freeze().catch(() => undefined);
    expect(boton()).toBe("Revisando…");
    // Editó la lista mientras tanto.
    document.body.insertAdjacentHTML("beforeend", `<textarea id="lista-de-prueba"></textarea>`);
    document.getElementById("lista-de-prueba")?.dispatchEvent(new Event("input", { bubbles: true }));
    llegar();
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
    // Ni la llave ni el sello con la cuenta del proveedor (que es lo que habría hecho con su camino): un sello no se deshace.
    expect(h.conLlave).not.toHaveBeenCalled();
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(linea()).toBe("Ya está. Tocá Sellar otra vez.");
    expect(boton()).not.toBe("Revisando…");
  });

  it("un Tab, o tocar el mismo botón apagado mientras espera, no cuenta como hacer otra cosa: el toque sigue solo", async () => {
    dondeSeOfrece();
    selloQueNoTermina();
    vi.useFakeTimers();
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    void f.freeze().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    document.dispatchEvent(new Event("pointerdown"));
    document.getElementById("btn-freeze")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(10_010);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("con un aparato que ya se sabe que no sirve para la llave, el toque sella enseguida aunque lo de la llave del botón esté bajando", async () => {
    dondeSeOfrece(false);
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    // La primera pintada del botón baja lo que se mira antes del módulo, y eso mira el aparato, que contesta enseguida.
    f.refreshFreezeLabel();
    await vueltas();
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("con Ahora no elegido en este aparato, el toque sella enseguida aunque lo de la llave del botón esté bajando", async () => {
    dondeSeOfrece();
    const { claveDeAhoraNo } = await import("../llave/sin-resolver");
    const { marcaPara } = await import("../llave/dueno");
    localStorage.setItem(claveDeAhoraNo("testnet"), JSON.stringify([{ dueno: marcaPara("GSESION"), desde: Date.now() - 1000 }]));
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    await vueltas();
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("quien ya selló con la cuenta del proveedor (lo dice Mis sorteos) sella enseguida aunque lo de la llave del botón esté bajando", async () => {
    dondeSeOfrece();
    h.historia = [{ organizer: "GSESION", id: "7", contract: "CREAL", names: ["Ana", "Beto"] }];
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    await vueltas();
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("un sorteo sellado con la llave en Mis sorteos no cuenta como sellado con la cuenta del proveedor: el toque espera", async () => {
    dondeSeOfrece();
    h.historia = [{ organizer: "GSESION", id: "7", contract: "CREAL", llave: C_DE_PRUEBA, names: ["Ana", "Beto"] }];
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    await vueltas();
    // El toque queda esperando: con el reloj de verdad se cansaba a los diez segundos y sellaba en medio de otra prueba.
    vi.useFakeTimers();
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(boton()).toBe("Revisando…");
  });

  it("si la primera bajada de lo de la llave del botón falló, el toque de quien entró con Google la vuelve a pedir y sigue con ella", async () => {
    dondeSeOfrece();
    let veces = 0;
    bajaAsi(async () => {
      veces += 1;
      if (veces === 1) throw new Error("sin conexión");
      return { ...h.moduloDeLaLlave(), sellarConLlave: () => (h.conLlave(), Promise.resolve()) };
    });
    const f = await import("./freeze");
    // La primera pintada la pide, y esa bajada falla.
    f.refreshFreezeLabel();
    await vueltas();
    expect(veces).toBe(1);
    // El toque, unos segundos después (sin esperar los 30 s hasta el reintento de las pintadas).
    await f.freeze().catch(() => undefined);
    await vueltas();
    expect(veces).toBe(2);
    expect(h.conLlave).toHaveBeenCalledTimes(1);
    expect(h.sealOnChain).not.toHaveBeenCalled();
  });

  it("donde la llave no se ofrece, el toque sella como siempre aunque lo de la llave del botón esté bajando", async () => {
    // La llave de la red principal fuera de su anfitrión.
    bajaAsi(() => new Promise(() => undefined));
    const f = await import("./freeze");
    f.refreshFreezeLabel();
    await vueltas();
    await f.freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(linea()).toBe("");
  });

  it("con algo sin resolver, si lo de la llave del botón llega después del tope, la línea de que todavía no se sabe se va", async () => {
    vi.useFakeTimers();
    let llegar: () => void = () => undefined;
    const llega = new Promise<void>((r) => (llegar = r));
    bajaAsi(async () => {
      await llega;
      return h.moduloDeLaLlave();
    });
    const huella = await huellaDeLaLista();
    localStorage.setItem("tinkazo.llave.testnet.pendiente", JSON.stringify([filaDelSello(huella, Date.now())]));
    const { freeze } = await import("./freeze");
    void freeze().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(estado()).toBe("Comprobando si la lista ya se selló");
    await vi.advanceTimersByTimeAsync(10_010);
    expect(estado()).toBe("Todavía no sabemos si se selló. Probá de nuevo en un momento.");
    llegar();
    for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0);
    expect(estado()).toBe("");
  });

  it("la lista sellada con la llave queda marcada así: su sorteo no pasa por las compuertas de la cuenta del proveedor", async () => {
    await sellarConLaLlave();
    const { app } = await import("../state");
    expect(app.frozen?.selladaConLlave).toBe(true);
    expect(app.frozen?.raffleId).toBe(42n);
  });
});

describe("vuelta 4: la guarda de freeze.ts lee lo mismo que el módulo (las claves y las vidas de sin-resolver.ts)", () => {
  const C_DE_PRUEBA = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";
  const AHORA = 1_800_000_000_000;

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  /** Cada caso arma el almacén con las constantes del módulo; la guarda de freeze.ts tiene que decir lo mismo que `hayAlgoSinResolver`. */
  const casos: Array<[string, (k: typeof import("../llave/sin-resolver"), huella: string) => void]> = [
    ["el sello guardado, justo adentro de su vida", (k, huella) => localStorage.setItem(k.claveDelPendiente("testnet"), JSON.stringify([fila(huella, AHORA - k.VIDA_DEL_PENDIENTE_MS + 1)]))],
    ["el sello guardado, justo afuera de su vida", (k, huella) => localStorage.setItem(k.claveDelPendiente("testnet"), JSON.stringify([fila(huella, AHORA - k.VIDA_DEL_PENDIENTE_MS)]))],
    ["la marca de otra pestaña, justo adentro de su vida", (k, huella) => localStorage.setItem(k.claveDeLaMarca("testnet"), JSON.stringify([{ cuenta: C_DE_PRUEBA, huella, desde: AHORA - k.VIDA_DE_LA_MARCA_MS + 1, pestana: "otra-pestana-1" }]))],
    ["la marca de otra pestaña, justo afuera de su vida", (k, huella) => localStorage.setItem(k.claveDeLaMarca("testnet"), JSON.stringify([{ cuenta: C_DE_PRUEBA, huella, desde: AHORA - k.VIDA_DE_LA_MARCA_MS, pestana: "otra-pestana-1" }]))],
    [
      "la marca de esta misma pestaña",
      (k, huella) => {
        sessionStorage.setItem(k.CLAVE_DE_LA_PESTANA, "esta-pestana-1");
        localStorage.setItem(k.claveDeLaMarca("testnet"), JSON.stringify([{ cuenta: C_DE_PRUEBA, huella, desde: AHORA, pestana: "esta-pestana-1" }]));
      },
    ],
    ["un sello guardado que el módulo no toma (le falta la firma)", (k, huella) => localStorage.setItem(k.claveDelPendiente("testnet"), JSON.stringify([{ ...fila(huella, AHORA), auth: undefined }]))],
    ["una marca que el módulo no toma (la cuenta no es una cuenta)", (k, huella) => localStorage.setItem(k.claveDeLaMarca("testnet"), JSON.stringify([{ cuenta: "C", huella, desde: AHORA, pestana: "otra-pestana-1" }]))],
    ["un sello guardado de otra lista", (k) => localStorage.setItem(k.claveDelPendiente("testnet"), JSON.stringify([fila("cd".repeat(32), AHORA)]))],
    ["un sello guardado de la otra red", (k, huella) => localStorage.setItem(k.claveDelPendiente("mainnet"), JSON.stringify([fila(huella, AHORA)]))],
  ];
  function fila(huella: string, desde: number): Record<string, unknown> {
    return { cuenta: C_DE_PRUEBA, huella, cantidad: 2, ganadores: 1, meta: "Una mochila", ronda: 7, nonce: "1", vence: 100, func: "AAAA", auth: "BBBB", desde };
  }

  it.each(casos)("%s", async (_nombre, armar) => {
    vi.useFakeTimers({ now: AHORA, toFake: ["Date"] });
    const k = await import("../llave/sin-resolver");
    const { listHash } = await import("../protocol/canonical");
    const { bytesToHex } = await import("../protocol/quicknet");
    const huella = bytesToHex(listHash(["Ana", "Beto"]));
    armar(k, huella);
    const esperado = k.hayAlgoSinResolver("testnet", huella, Date.now(), localStorage, k.pestanaGuardada(sessionStorage));
    const { freeze } = await import("./freeze");
    // Lo de la llave del botón no bajó: decide la guarda de freeze.ts.
    await freeze().catch(() => undefined);
    const espero = h.sealOnChain.mock.calls.length === 0;
    expect(espero).toBe(esperado);
    expect(document.getElementById("seal-status")?.textContent === "Comprobando si la lista ya se selló").toBe(esperado);
  });
});

describe("lo de la llave del botón se baja solo para quien puede sellar con ella", () => {
  afterEach(() => {
    bajaAsi(() => h.moduloDeLaLlave());
  });

  /** Pinta el botón y dice si se bajó lo de la llave. */
  async function seBaja(): Promise<boolean> {
    vi.resetModules();
    let bajadas = 0;
    bajaAsi(() => {
      bajadas += 1;
      return h.moduloDeLaLlave();
    });
    const { refreshFreezeLabel } = await import("./freeze");
    refreshFreezeLabel();
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    return bajadas > 0;
  }

  it("con Google sí; sin sesión, con otra cuenta o en la demo, no", async () => {
    expect(await seBaja()).toBe(true);
    for (const label of ["Email", "Varial", "Freighter", "Prueba"]) {
      h.sesion = { address: "GSESION", label };
      expect(await seBaja(), label).toBe(false);
    }
    h.sesion = null;
    expect(await seBaja(), "sin sesión").toBe(false);
    h.sesion = { address: "GSESION", label: "Google" };
    h.sinGrabar = true;
    expect(await seBaja(), "la demo").toBe(false);
  });

  it("con otra cuenta y una cuenta de sellar guardada en el aparato, el toque sella por el camino de hoy sin esperar a la llave", async () => {
    const { claveDeLasCuentas } = await import("../llave/sin-resolver");
    localStorage.setItem(claveDeLasCuentas("testnet"), JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW" }]));
    h.sesion = { address: "GSESION", label: "Varial" };
    const { freeze } = await import("./freeze");
    await freeze().catch(() => undefined);
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    expect(h.conLlave).not.toHaveBeenCalled();
  });
});

// Va al final: reemplaza dos módulos para lo que queda del archivo.
describe("los nombres enteros de los premios, con la llave", () => {
  it("se anotan antes de sellar, y se sacan solo si la lista se reabre: ahí no quedó nada mandado", async () => {
    const guardar = vi.fn(), soltar = vi.fn(), META = "4 en orden: Vale de…, Taza, Termo, Gorra.";
    vi.doMock("./premios", () => ({ premioActual: () => META, guardarEnteros: guardar, ponerPremio: () => undefined, recordarPremio: () => undefined }));
    vi.doMock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined, historyOf: () => [] }));
    vi.doMock("./nombres-de-premios", () => ({ soltarEnteros: soltar }));
    type Pagina = { premio(): string; cerrarLista(cerrada: boolean): void };
    let pagina: Pagina | null = null;
    h.conLlave.mockImplementation((p: Pagina) => void (pagina = p));
    await sellarConLaLlave();
    const p = pagina as Pagina | null;
    expect(p?.premio()).toBe(META);
    expect(guardar).toHaveBeenCalledWith(META, expect.stringMatching(/^[0-9a-f]{64}$/));
    p?.cerrarLista(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(soltar).not.toHaveBeenCalled();
    p?.cerrarLista(false);
    await vi.waitFor(() => expect(soltar).toHaveBeenCalledWith(META));
    // Reabrir y volver a sellar en el mismo toque: los nombres recién anotados se quedan.
    soltar.mockClear();
    p?.cerrarLista(false);
    p?.premio();
    p?.cerrarLista(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(soltar).not.toHaveBeenCalled();
  });
});
