// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * Lo que se sella como premio con los campos de verdad (`premios.ts` sin reemplazar): con un solo premio, el texto de
 * siempre, y con un premio por lugar, todos los que se escribieron o ninguno. Con la red de mentira: nada sale de la prueba.
 */

const h = vi.hoisted(() => ({
  sealOnChain: vi.fn(),
  ensayo: false,
}));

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
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => undefined }));
vi.mock("../contar", () => ({ contar: () => undefined, origenActual: () => "", errorContable: (c: string) => c }));
vi.mock("../ensayo-modo", () => ({ conDemo: () => false, ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 15, enEnsayo: () => h.ensayo, enStand: () => false, sinGrabar: () => h.ensayo }));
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
  soltarElToque: () => undefined,
  verLaRedTrasFallar: async () => false,
  verSinSello: async () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./recomendar", () => ({
  juegoPorDefecto: () => "race",
  juegoSiguiente: () => "race",
  rangoParaLeer: () => [0, 0],
  rangoVisible: () => [0, 0],
  recomendar: () => "race",
}));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: async () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

function armarPagina(ganadores: number): void {
  const vacios = ["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-digest", "k-status", "frozen-ts", "wheel-cap"];
  document.body.innerHTML =
    `<textarea id="ta">Ana\nBeto\nCeci\nDani\nEli\nFede</textarea><button id="btn-freeze"></button>` +
    `<details id="mas-opciones"><summary>Premio</summary><div id="prize-chips"></div><input id="prize" maxlength="60">` +
    `<div id="prize-lugares" hidden></div></details>` +
    `<input id="nw" type="number" value="${ganadores}"><div id="seal-status"></div>` +
    `${vacios.map((id) => `<div id="${id}"></div>`).join("")}<button id="g-wheel"></button>`;
  // jsdom no trae scrollIntoView.
  Element.prototype.scrollIntoView = () => undefined;
}

/** Arma los campos de la cantidad pedida y escribe un premio en cada lugar, desde el 1.er. */
async function escribirPremios(premios: readonly string[]): Promise<void> {
  const { actualizarLugares } = await import("./premios");
  actualizarLugares();
  (document.getElementById("prize") as HTMLInputElement).value = premios[0] ?? "";
  premios.slice(1).forEach((premio, i) => {
    const input = document.querySelector<HTMLInputElement>(`#prize-lugares input[data-lugar="${i + 2}"]`);
    if (!input) throw new Error(`falta el campo del lugar ${i + 2}`);
    input.value = premio;
  });
}

/** Los nombres enteros de lo que se está sellando (`nombres-de-premios.ts`). */
const POR_SELLAR = "tinkazo.premios-por-sellar";

/** Lo que llegó a la red como premio, o null si no se selló. */
const metaSellado = (): string | null => {
  const llamada = h.sealOnChain.mock.calls[0] as [{ meta: string }] | undefined;
  return llamada ? llamada[0].meta : null;
};

sinIntervalosSueltos();

beforeEach(() => {
  vi.resetModules();
  h.sealOnChain.mockReset();
  h.sealOnChain.mockRejectedValue(new Error("fin de la prueba"));
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  localStorage.removeItem("tinkazo.history.mainnet");
  // Pasada la guarda de "recién se soltó el sorteo anterior".
  vi.spyOn(performance, "now").mockReturnValue(10_000);
});

describe("el premio que se sella", () => {
  it("los nombres enteros quedan anotados antes de mandar el sello: si la página se cierra ahí, al retomarlo están", async () => {
    armarPagina(4);
    const largos = ["A", "B", "C", "D"].map((x) => `Un fin de semana para dos personas en la ciudad ${x}`);
    await escribirPremios(largos);
    let alMandar: string | null = null;
    h.sealOnChain.mockImplementation(async () => {
      alMandar = sessionStorage.getItem(POR_SELLAR);
      throw new Error("fin de la prueba");
    });
    const { freeze } = await import("./freeze");
    await freeze();
    expect(JSON.parse(alMandar ?? "[]")).toEqual([metaSellado(), largos, expect.stringMatching(/^[0-9a-f]{64}$/)]);
    // El sello falló sin quedar nada mandado: sin un sorteo que borrar, tampoco quedan los nombres, ni en la página abierta. Y nunca salieron de esta pestaña.
    await vi.waitFor(() => expect(sessionStorage.getItem(POR_SELLAR)).toBeNull());
    expect(JSON.stringify({ ...localStorage })).not.toContain("en la ciudad");
    const { enteros } = await import("./lugares-de-meta"), { premioActual } = await import("./premios");
    expect(enteros.has(metaSellado() ?? "")).toBe(false);
    // Los campos los siguen teniendo: al volver a sellar sale el mismo texto, con sus nombres.
    expect(premioActual()).toBe(metaSellado());
    expect(enteros.get(metaSellado() ?? "")).toEqual(largos);
  });

  it("un sello que falló no acorta más al que sigue: el nombre corregido se sella con el mismo texto", async () => {
    armarPagina(4);
    const ciudad = (x: string): string[] => ["Un fin de semana", "Una cena para dos", "Un paseo en bici", "Una noche de hotel"].map((p) => `${p} en un lugar que todavía es sorpresa ${x}`);
    await escribirPremios(ciudad("rojo"));
    const { freeze } = await import("./freeze"), { premioActual } = await import("./premios");
    await freeze();
    const primero = metaSellado();
    await vi.waitFor(() => expect(sessionStorage.getItem(POR_SELLAR)).toBeNull());
    // El final corregido no entra en el sello: el texto es el mismo, y no hay otro sorteo con el que pueda confundirse.
    await escribirPremios(ciudad("azul"));
    expect(premioActual()).toBe(primero);
    expect((await import("./lugares-de-meta")).enteros.get(primero ?? "")).toEqual(ciudad("azul"));
  });

  it("si el sello falla pero otro sorteo de este navegador lleva esos premios, sus nombres se quedan", async () => {
    armarPagina(4);
    const largos = ["A", "B", "C", "D"].map((x) => `Un fin de semana para dos personas en la ciudad ${x}`);
    await escribirPremios(largos);
    const { freeze } = await import("./freeze"), { premioActual } = await import("./premios"), { soltarEnteros } = await import("./nombres-de-premios"), { enteros } = await import("./lugares-de-meta");
    const meta = premioActual();
    localStorage.setItem("tinkazo.history.mainnet", JSON.stringify([{ organizer: "GBBB", prize: meta, premios: largos }]));
    await freeze();
    soltarEnteros(meta);
    expect(enteros.get(meta)).toEqual(largos);
    localStorage.removeItem("tinkazo.history.mainnet");
    soltarEnteros(meta);
    expect(enteros.has(meta)).toBe(false);
  });

  it("si el sello sale, los nombres quedan con su sorteo", async () => {
    armarPagina(4);
    const largos = ["A", "B", "C", "D"].map((x) => `Un fin de semana para dos personas en la ciudad ${x}`);
    await escribirPremios(largos);
    h.sealOnChain.mockResolvedValue({});
    vi.doMock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
    const { freeze } = await import("./freeze"), { premioActual } = await import("./premios"), { app } = await import("../state");
    const meta = premioActual();
    // Con el sello adentro se pinta la lista cerrada, que esta página de prueba no trae entera: acá importa lo que quedó anotado.
    await freeze().catch(() => undefined);
    vi.doUnmock("./history");
    expect(app.frozen?.prize).toBe(meta);
    expect(JSON.parse(sessionStorage.getItem(POR_SELLAR) ?? "[]")).toEqual([meta, largos, app.frozen?.listHash]);
  });

  it("en un ensayo, cambiar de idioma después de sellar no corta los premios que se están mostrando", async () => {
    armarPagina(4);
    const largos = ["A", "B", "C", "D"].map((x) => `Un fin de semana para dos personas en la ciudad ${x}`);
    await escribirPremios(largos);
    h.ensayo = true;
    const { freeze } = await import("./freeze"), { premioActual, premiosDeLosCampos, sellarCon } = await import("./premios"), { app } = await import("../state"), { lugaresDeMeta } = await import("./lugares-de-meta");
    const meta = premioActual();
    await freeze().catch(() => undefined);
    h.ensayo = false;
    expect([app.frozen?.prize, sessionStorage.getItem(POR_SELLAR)]).toEqual([meta, null]);
    // Lo que hace la pantalla al cambiar de idioma: arma el texto otra vez, en inglés.
    expect(sellarCon(premiosDeLosCampos(), "en")).not.toBe(meta);
    expect(lugaresDeMeta(meta)?.map((l) => l.premio)).toEqual(largos);
  });

  it("con un solo premio es el cuadro como se escribió, sin cambiar sus signos", async () => {
    armarPagina(1);
    await escribirPremios(["  Entrada Nº 5 "]);
    const { freeze } = await import("./freeze");
    await freeze();
    expect(metaSellado()).toBe("Entrada Nº 5");
  });

  it("con un premio por lugar que entra, se sellan todos con su rótulo", async () => {
    armarPagina(3);
    await escribirPremios(["Bici", "Termo", "Libro"]);
    const { freeze } = await import("./freeze");
    await freeze();
    expect(metaSellado()).toBe("1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro");
  });

  it("con ocho premios del catálogo se sella, con todos adentro", async () => {
    armarPagina(8);
    await escribirPremios(["Polera", "Stickers", "Taza", "Termo", "Gorra", "Buzo", "Bolsa de tela", "Libreta"]);
    const { freeze } = await import("./freeze");
    await freeze();
    expect(metaSellado()).toBe("8 en orden: Polera, Stickers, Taza, Termo, Gorra, Buzo, Bolsa de tela, Libreta.");
  });

  it("con nombres largos y tildes se sella igual, dentro de los 160 bytes y sin que falte ninguno", async () => {
    armarPagina(3);
    const premio = "Auriculares inalámbricos con micrófono";
    await escribirPremios([`${premio} rojo`, `${premio} azul`, `${premio} verde`]);
    const { freeze } = await import("./freeze");
    await freeze();
    const sellado = metaSellado() ?? "";
    expect(sellado).toMatch(/^3 en orden: /);
    expect(new TextEncoder().encode(sellado).length).toBeLessThanOrEqual(160);
    expect(sellado.split(",")).toHaveLength(3);
  });
});
