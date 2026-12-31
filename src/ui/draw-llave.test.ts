// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El sorteo de una lista sellada con la llave de quien organiza (`draw.ts`, paquete F, vuelta 4 de la revisión). Quien organiza en
 * el contrato es la cuenta de su aparato y el sorteo no pide su firma: lo manda el servicio, con los topes de la persona dueña.
 * Así que la grabación no hace las preguntas de la cuenta del proveedor (que la memoria diga que le falta activarse, o el acceso por
 * uso), que le pedirían a quien nunca la activó algo que no hace falta. Lo sabe la lista sellada de la página, o lo que la llave
 * anotó en este navegador (un sorteo retomado). Sin la marca, o sin la bandera, las compuertas de siempre.
 */

const URL = "https://pm.ejemplo";
const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";

const h = vi.hoisted(() => ({
  /** El módulo de la llave no termina de bajar. */
  colgada: false,
  sortear: vi.fn(),
  servicio: vi.fn(),
  paso: vi.fn(),
  cuentaLista: vi.fn(),
  billetera: { submitsItself: true, address: "GAAA" } as unknown,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet", contractId: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" } };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => h.billetera }));
// La memoria dice que a la cuenta del proveedor le falta activarse: con las compuertas, el paso se abriría en pleno show (y acá no
// deja seguir).
vi.mock("./cuenta-lista-flujo", () => ({
  faltaEnLaMemoria: () => true,
  cuentaListaParaGrabar: async (...a: unknown[]) => (h.cuentaLista(...a), false),
  abrirParaElError: (...a: unknown[]) => h.paso(...a),
}));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => undefined,
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  existenciaDelSorteo: async () => "desconocida",
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: (...a: unknown[]) => h.sortear(...a),
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
// El módulo de la llave, que da los textos por la puerta (`cargarLlave`): acá, solo su catálogo.
vi.mock("../llave/carga", async (orig) => ({ ...(await orig<typeof import("../llave/carga")>()), cargarLlave: async () => (h.colgada ? new Promise(() => undefined) : await import("../llave/textos")) }));
// El servicio que graba el sorteo de una lista sellada con la llave (`llave-grabar.ts`): el camino de siempre no la graba.
vi.mock("./sorteo-del-servicio", () => ({ sortearPorElServicio: (...a: unknown[]) => h.servicio(...a), loTomaElServicio: () => false, reservaDelServicioViva: () => false, fuentesDeVerdad: () => ({}) }));
vi.mock("./red", () => ({ mostrarSinPatrocinio: async () => undefined }));
vi.mock("./modo-ui", () => ({ pasarAModo: () => false, puedeCambiarDeModo: () => true }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: async () => ({ signature: "01".repeat(48) }),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: () => undefined, pintarNotaDelJuego: () => undefined }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => false }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, rutaDe: () => "" }));

/** El portero dice que la cuenta del proveedor no tiene acceso al modo Oficial (la persona entró con la llave, no por ese camino). */
function porteroSinAcceso() {
  const f = vi.fn(
    async () =>
      new Response(JSON.stringify({ prendido: true, rige: "portero", red: "mainnet", sellos: { usados: 0, max: 100, quedan: 100 }, sorteos: { usados: 0, max: 100, quedan: 100 }, liberaEn: Date.UTC(2026, 11, 1), oficial: { acceso: false } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", f);
  return f;
}

async function sellada(o: { conLlave?: boolean } = {}): Promise<void> {
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = { names: ["Ana", "Beto"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 1, raffleId: 1n, ...(o.conLlave ? { selladaConLlave: true } : {}) } as never;
}

/** El show que no llega cuenta 3, 2, 1 antes de decir quién ganó (#955). Acá no se mira esa espera: se la da por hecha. */
document.addEventListener("tinkazo:contar", (e) => {
  e.preventDefault();
  (e as CustomEvent<() => void>).detail();
});

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_ALTA", "1");
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", URL);
  vi.stubEnv("VITE_LLAVE", "1");
  h.sortear.mockReset();
  h.sortear.mockResolvedValue({ ok: false, error: new Error("boom") });
  h.servicio.mockReset();
  h.servicio.mockResolvedValue({ estado: "error", error: new Error("boom") });
  h.paso.mockReset();
  h.paso.mockResolvedValue(false);
  h.cuentaLista.mockReset();
  h.colgada = false;
  h.billetera = { submitsItself: true, address: "GAAA" };
  localStorage.clear();
  document.body.innerHTML = `<button id="btn-draw"></button><div id="draw-status"></div><input id="nw" type="number" value="1">`;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  // Lo de la llave vuelve a bajar de verdad (lo cambia la prueba de la línea de cuando tarda).
  vi.doUnmock("./llave-grabar");
});

describe("el sorteo de una lista sellada con la llave", () => {
  it("se sortea sin pasar por las compuertas de la cuenta del proveedor: ni el paso de la cuenta ni el acceso por uso", async () => {
    const f = porteroSinAcceso();
    await sellada({ conLlave: true });
    const { draw } = await import("./draw");
    await draw();
    expect(h.cuentaLista).not.toHaveBeenCalled();
    expect(h.paso).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
    // Y se graba solo por el servicio, nunca por el camino de siempre (la cuenta del proveedor).
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.sortear).not.toHaveBeenCalled();
  });

  it("un sorteo retomado (después de recargar, o sellado en otra pestaña) que la llave anotó en este navegador, igual", async () => {
    const f = porteroSinAcceso();
    const { anotarSelladoConLlave } = await import("../llave/sin-resolver");
    anotarSelladoConLlave("mainnet", CONTRATO, "1", Date.now(), localStorage);
    await sellada();
    const { draw } = await import("./draw");
    await draw();
    expect(h.cuentaLista).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.sortear).not.toHaveBeenCalled();
  });

  it("retomado sin nada que lo diga en este navegador: se lo pregunta a la cadena antes de las compuertas de la cuenta del proveedor", async () => {
    const f = porteroSinAcceso();
    const leer = vi.fn(async () => ({ result: { id: 1n, organizer: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW" } }));
    vi.doMock("../stellar/contract", () => ({ getClient: async () => ({ get_raffle: leer }) }));
    try {
      await sellada();
      const { app } = await import("../state");
      if (app.frozen) app.frozen.retomada = true;
      const { draw } = await import("./draw");
      await draw();
      expect(leer).toHaveBeenCalledTimes(1);
      expect(h.cuentaLista).not.toHaveBeenCalled();
      expect(f).not.toHaveBeenCalled();
      expect(h.servicio).toHaveBeenCalledTimes(1);
      expect(h.sortear).not.toHaveBeenCalled();
    } finally {
      vi.doUnmock("../stellar/contract");
    }
  });

  it("retomado y con la cadena sin contestar (o sin encontrar el sorteo): el show sale, no se afirma nada ni se pide una firma, y se vuelve a probar solo", async () => {
    const f = porteroSinAcceso();
    const leer = vi.fn<() => Promise<unknown>>();
    vi.doMock("../stellar/contract", () => ({ getClient: async () => ({ get_raffle: leer, next_id: async () => ({ result: 2n }) }) }));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      for (const sinSaber of [async () => Promise.reject(new TypeError("Failed to fetch")), async () => ({ result: undefined })]) {
        vi.resetModules();
        leer.mockReset();
        leer.mockImplementation(sinSaber);
        h.servicio.mockClear();
        localStorage.clear();
        await sellada();
        const { app } = await import("../state");
        if (app.frozen) app.frozen.retomada = true;
        const { draw } = await import("./draw");
        const { t } = await import("../i18n");
        await draw();
        expect(app.drawn).not.toBeNull();
        expect(h.cuentaLista).not.toHaveBeenCalled();
        expect(f).not.toHaveBeenCalled();
        expect(h.sortear).not.toHaveBeenCalled();
        expect(h.servicio).not.toHaveBeenCalled();
        expect(document.getElementById("draw-status")?.textContent).toBe(t("grabPendiente"));
        // Al minuto la cadena ya contesta que es de la llave: la graba el servicio, sin que nadie toque nada.
        leer.mockImplementation(async () => ({ result: { id: 1n, organizer: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW" } }));
        await vi.advanceTimersByTimeAsync(60_000);
        await vi.waitFor(() => expect(h.servicio).toHaveBeenCalledTimes(1));
        expect(h.cuentaLista).not.toHaveBeenCalled();
        expect(h.sortear).not.toHaveBeenCalled();
      }
    } finally {
      vi.useRealTimers();
      vi.doUnmock("../stellar/contract");
    }
  });

  it("sin la marca, las preguntas de siempre antes de grabar: la cuenta sin activar no graba y lo dice", async () => {
    porteroSinAcceso();
    await sellada();
    const { draw } = await import("./draw");
    await draw();
    expect(h.sortear).not.toHaveBeenCalled();
    expect(h.servicio).not.toHaveBeenCalled();
    expect(document.getElementById("draw-status")?.textContent).toBe("account-not-ready");
    // El paso de la cuenta se abre recién cuando la persona toca Guardar el sorteo.
    expect(h.cuentaLista).not.toHaveBeenCalled();
    await draw();
    expect(h.cuentaLista).toHaveBeenCalledWith("sorteo", expect.anything());
    expect(h.sortear).not.toHaveBeenCalled();
  });

  it("sin la bandera, aunque la lista diga que se selló con la llave, las preguntas de siempre", async () => {
    vi.stubEnv("VITE_LLAVE", "");
    porteroSinAcceso();
    await sellada({ conLlave: true });
    const { draw } = await import("./draw");
    await draw();
    expect(document.getElementById("draw-status")?.textContent).toBe("account-not-ready");
    expect(h.servicio).not.toHaveBeenCalled();
    expect(h.sortear).not.toHaveBeenCalled();
  });

  it("lo anotado vale lo que dice sin-resolver.ts: dentro de su vida sí; vencido, de otro contrato o de otra red, no", async () => {
    const k = await import("../llave/sin-resolver");
    const casos: Array<[string, () => void, boolean]> = [
      ["justo adentro de su vida", () => k.anotarSelladoConLlave("mainnet", CONTRATO, "1", Date.now() - k.VIDA_DE_LOS_SELLADOS_MS + 60_000, localStorage), true],
      ["justo afuera de su vida", () => k.anotarSelladoConLlave("mainnet", CONTRATO, "1", Date.now() - k.VIDA_DE_LOS_SELLADOS_MS - 60_000, localStorage), false],
      ["de otro contrato", () => k.anotarSelladoConLlave("mainnet", "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", "1", Date.now(), localStorage), false],
      ["de la otra red", () => k.anotarSelladoConLlave("testnet", CONTRATO, "1", Date.now(), localStorage), false],
      ["otro sorteo", () => k.anotarSelladoConLlave("mainnet", CONTRATO, "2", Date.now(), localStorage), false],
    ];
    for (const [nombre, anotar, sinCompuertas] of casos) {
      vi.resetModules();
      localStorage.clear();
      h.cuentaLista.mockReset();
      h.sortear.mockReset();
      h.sortear.mockResolvedValue({ ok: false, error: new Error("boom") });
      h.servicio.mockReset();
      h.servicio.mockResolvedValue({ estado: "error", error: new Error("boom") });
      porteroSinAcceso();
      anotar();
      // La clave y la vida que lee draw.ts a mano son las de sin-resolver.ts: lo que el módulo da por anotado, el sorteo también.
      expect(k.selladoConLlave("mainnet", CONTRATO, "1", Date.now(), localStorage), nombre).toBe(sinCompuertas);
      await sellada();
      const { draw } = await import("./draw");
      await draw();
      expect(document.getElementById("draw-status")?.textContent !== "account-not-ready", nombre).toBe(sinCompuertas);
      expect(h.servicio.mock.calls.length === 1, nombre).toBe(sinCompuertas);
      expect(h.sortear, nombre).not.toHaveBeenCalled();
    }
  });

  it("si el servicio dice que algo de la red está archivado, la caja de la grabación lo dice con su texto y nunca va al camino de siempre", async () => {
    porteroSinAcceso();
    const { ErrorPortero } = await import("../stellar/patrocinador");
    h.servicio.mockResolvedValue({ estado: "error", error: new ErrorPortero("no-permitida", 503, { razon: "restaurar" }) });
    await sellada({ conLlave: true });
    const { draw } = await import("./draw");
    await draw();
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.sortear).not.toHaveBeenCalled();
    expect(document.getElementById("draw-status")?.textContent).toBe("El ganador ya salió y no cambia. Para guardar el sorteo falta un paso de nuestro lado. Escribinos a hola@tinkazo.app.");
  });

  it("si la grabación con la llave tarda, la caja suma una sola línea tranquila, sin contador, y se va cuando termina", async () => {
    porteroSinAcceso();
    // Lo de la llave, con la grabación en manos de la prueba: avisa que tarda y que terminó cuando la prueba quiere.
    const { textoDeLaLlave } = await import("../llave/textos");
    const g = { escucha: null as null | ((tarda: boolean) => void), terminar: null as null | ((fin: unknown) => void) };
    vi.doMock("./llave-grabar", () => ({
      grabarConLlave: () =>
        new Promise((resolver) => {
          g.terminar = resolver;
        }),
      escucharLaTardanza: (_id: bigint, fn: (tarda: boolean) => void) => {
        g.escucha = fn;
        return () => undefined;
      },
      textoDeLaTardanza: async (idioma: "es" | "en") => textoDeLaLlave("llGrabarTarda", idioma),
      textoAlNoGuardar: async () => null,
    }));
    await sellada({ conLlave: true });
    const { draw } = await import("./draw");
    const corriendo = draw();
    const caja = document.getElementById("draw-status") as HTMLElement;
    const linea = "Está tardando más de lo normal. Dejá esta pantalla abierta.";
    // Con la máquina ocupada, bajar los módulos del juego pasa del segundo que espera `waitFor` por su cuenta.
    await vi.waitFor(() => expect(g.escucha).not.toBeNull(), { timeout: 15_000 });
    await vi.waitFor(() => expect(caja.dataset.grabacion).toBe("guardando"), { timeout: 15_000 });
    // Mientras no tarda, la caja dice solo que guarda.
    expect(caja.textContent).not.toContain(linea);
    g.escucha?.(true);
    await vi.waitFor(() => expect(caja.textContent).toContain(linea));
    // Una sola línea aunque se avise otra vez, y como texto: la pantalla grande repite el texto de la caja.
    g.escucha?.(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(caja.textContent?.split(linea).length).toBe(2);
    expect([...caja.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim() === linea)).toBe(true);
    expect(caja.textContent).not.toMatch(/\d+ de \d+|intento/iu);
    // Termina: la línea se va.
    g.escucha?.(false);
    expect(caja.textContent).not.toContain(linea);
    // La grabación termina (acá sin grabar, el camino que esta prueba ya conoce) y la línea no vuelve.
    g.terminar?.({ estado: "fallo", error: new Error("otro no") });
    await corriendo;
    expect(caja.textContent).not.toContain(linea);
  }, 40_000);

  it("si el módulo de la llave no termina de bajar, el botón de volver a probar se enciende igual, con el texto de siempre", async () => {
    porteroSinAcceso();
    h.colgada = true;
    const { ErrorPortero } = await import("../stellar/patrocinador");
    const archivado = new ErrorPortero("no-permitida", 503, { razon: "restaurar" });
    h.servicio.mockResolvedValue({ estado: "error", error: archivado });
    await sellada({ conLlave: true });
    const { draw } = await import("./draw");
    void draw();
    const btn = document.getElementById("btn-draw") as HTMLButtonElement;
    await vi.waitFor(() => expect(btn.dataset.i).toBe("grabReintentar"), { timeout: 6_000 });
    expect(btn.disabled).toBe(false);
    expect(document.getElementById("draw-status")?.textContent).toBe(archivado.message);
  });

  it("un no de otro tipo con la llave sigue con el texto de siempre", async () => {
    porteroSinAcceso();
    h.servicio.mockResolvedValue({ estado: "error", error: new Error("otro no") });
    await sellada({ conLlave: true });
    const { draw } = await import("./draw");
    await draw();
    expect(document.getElementById("draw-status")?.textContent).toBe("otro no");
  });
});

describe("con el ingreso propio, la sesión propia, que no tiene billetera (#557)", () => {
  it("retomado sin nada que lo diga en este navegador: se lo pregunta a la cadena y lo graba el servicio, sin el camino de siempre", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    h.billetera = null;
    const f = porteroSinAcceso();
    const leer = vi.fn(async () => ({ result: { id: 1n, organizer: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW" } }));
    vi.doMock("../stellar/contract", () => ({ getClient: async () => ({ get_raffle: leer }) }));
    try {
      (await import("./sesion-sin-billetera")).mirarLaSesionCon(() => ({ label: "Tinkazo", address: `tk:${"a".repeat(64)}` }));
      await sellada();
      const { app } = await import("../state");
      if (app.frozen) app.frozen.retomada = true;
      const { draw } = await import("./draw");
      await draw();
      expect(leer).toHaveBeenCalled();
      expect(h.cuentaLista).not.toHaveBeenCalled();
      expect(f).not.toHaveBeenCalled();
      expect(h.servicio).toHaveBeenCalledTimes(1);
      expect(h.sortear).not.toHaveBeenCalled();
    } finally {
      vi.doUnmock("../stellar/contract");
    }
  });
});
