// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Qué hace la grabación de una lista sellada con la llave (`llave-grabar.ts`) con cada respuesta del servicio de comisiones, con la
 * etapa del servicio de verdad (`sorteo-del-servicio.ts` y `sorteo-servidor-api.ts`) y solo el pedido de mentira: un no que no
 * cambia con otro pedido se dice enseguida y con su causa, y solo lo pasajero se vuelve a pedir.
 */

const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const GANADORES = [1, 0];
const T0 = 1_800_000_000_000;

const h = vi.hoisted(() => ({ caminoDeHoy: vi.fn(), leer: vi.fn(), url: "https://pm.example.org" as string | null }));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet", contractId: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" } };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => ({ submitsItself: true, address: "GAAA" }) }));
vi.mock("../stellar/patrocinio-config", async (orig) => ({ ...(await orig<typeof import("../stellar/patrocinio-config")>()), configDelPortero: () => ({ url: h.url, porDefecto: false }) }));
vi.mock("./anchor", () => ({ SIN_GRABAR: "sin-grabar", drawOnChain: (...a: unknown[]) => h.caminoDeHoy(...a), readDraw: (...a: unknown[]) => h.leer(...a) }));
vi.mock("../protocol/drand", () => ({ decompressG1: () => new Uint8Array(96) }));
vi.mock("../llave/carga", async (orig) => ({ ...(await orig<typeof import("../llave/carga")>()), cargarLlave: () => import("../llave/textos") }));

/** Las respuestas del servicio, en orden. La última se repite. `"corte"`: el pedido se cortó en el camino. */
type Respuesta = [number, Record<string, unknown> | null] | "corte";
function servicioQueContesta(...respuestas: Respuesta[]) {
  const f = vi.fn(async (_url: string) => {
    const r = (respuestas.length > 1 ? respuestas.shift() : respuestas[0]) as Respuesta;
    if (r === "corte") throw new TypeError("Failed to fetch");
    return new Response(r[1] === null ? "no encontrado" : JSON.stringify(r[1]), { status: r[0] });
  });
  vi.stubGlobal("fetch", f);
  return f;
}

/** Graba el sorteo 7, sellado con la llave en este navegador, con un reloj que solo avanza al dormir. */
async function grabar() {
  const { anotarSelladoConLlave } = await import("../llave/sin-resolver");
  anotarSelladoConLlave("mainnet", CONTRATO, "7", Date.now(), localStorage);
  const { grabarElSorteo } = await import("./grabar-sorteo");
  const reloj = { t: T0 };
  const fin = await grabarElSorteo({ raffleId: 7n, round: 1, signature: "00".repeat(48), esperados: GANADORES, ahora: () => reloj.t, dormir: async (ms) => void (reloj.t += ms) });
  return { fin, tardo: reloj.t - T0 };
}

const grabado = { winners: GANADORES, randomness: "ab" };

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  h.caminoDeHoy.mockReset();
  h.leer.mockReset();
  h.leer.mockResolvedValue(null);
  h.url = "https://pm.example.org";
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const DE_NUESTRO_LADO = "El ganador ya salió y no cambia. Para guardar el sorteo falta un paso de nuestro lado. Escribinos a hola@tinkazo.app.";
const MAS_TARDE = "El ganador ya salió y no cambia. Todavía no pudimos guardar el sorteo. Queda en Mis sorteos para guardarlo más tarde.";

describe("un no que no cambia con otro pedido", () => {
  const casos: Array<[string, Respuesta, string, string | null]> = [
    ["el servicio no reconoce el sello", [403, { motivo: "no-es-nuestro" }], "desconocido", DE_NUESTRO_LADO],
    ["la red no aceptaría el sorteo", [400, { motivo: "fallaria", detalle: "HostError: Error(Contract, #8)" }], "fallaria", DE_NUESTRO_LADO],
    ["la red pide restaurar algo archivado", [400, { motivo: "fallaria", detalle: "restaurar" }], "no-permitida", DE_NUESTRO_LADO],
    ["el servicio no entiende el pedido", [400, { motivo: "cuerpo" }], "desconocido", DE_NUESTRO_LADO],
    ["el servicio no acepta esta página", [403, { motivo: "origen" }], "origen", DE_NUESTRO_LADO],
    ["la ruta no está", [404, null], "desconocido", DE_NUESTRO_LADO],
    ["la ruta no acepta el pedido", [405, { motivo: "metodo" }], "desconocido", DE_NUESTRO_LADO],
    ["el servicio está apagado", [503, { motivo: "apagado" }], "apagado", MAS_TARDE],
    ["demasiados pedidos desde esta conexión", [429, { motivo: "cupo-ip" }], "cupo-ip", MAS_TARDE],
    ["la comisión quedó por encima del tope", [400, { motivo: "fee-alta", detalle: "simulacion" }], "fee-alta", MAS_TARDE],
    ["la red rechazó el sorteo por algo que otro envío repetiría", [400, { motivo: "rechazada", codigo: "txFeeBumpInnerFailed/txBadAuth" }], "rechazada", MAS_TARDE],
    // Este sí es por el costo: el texto de siempre dice la verdad.
    ["el servicio se quedó sin fondos", [503, { motivo: "fondo" }], "fondo", null],
  ];
  it.each(casos)("%s: se dice enseguida, con un solo pedido y su causa", async (_nombre, respuesta, motivo, texto) => {
    const servicio = servicioQueContesta(respuesta);
    const { fin, tardo } = await grabar();
    expect(fin).toMatchObject({ estado: "fallo", error: { name: "ErrorPortero", motivo } });
    expect(servicio).toHaveBeenCalledTimes(1);
    expect(tardo).toBe(0);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    const { textoAlNoGuardar } = await import("./llave-grabar");
    expect(await textoAlNoGuardar((fin as { error: unknown }).error, "es")).toBe(texto);
    // Solo el que es por el costo se lee como que no se pudo cubrir.
    const { errorKey } = await import("../stellar/errores");
    if (texto === null) expect(errorKey((fin as { error: unknown }).error)).toBe("porteroFondo");
  });

  it("sin la dirección del servicio no hay a quién pedirle: se dice, sin esperar nada", async () => {
    h.url = null;
    const servicio = servicioQueContesta([200, { ya: true }]);
    const { fin, tardo } = await grabar();
    expect(fin).toMatchObject({ estado: "fallo", error: { motivo: "desconocido", detalle: "sin-servicio" } });
    expect(servicio).not.toHaveBeenCalled();
    expect(tardo).toBe(0);
  });

  it("los errores del contrato con salida propia (no lo encuentra, ya se sorteó) siguen con su texto", async () => {
    const { ErrorPortero } = await import("../stellar/patrocinador");
    const { textoAlNoGuardar } = await import("./llave-grabar");
    for (const n of [1, 2]) expect(await textoAlNoGuardar(new ErrorPortero("fallaria", 400, { detalle: `HostError: Error(Contract, #${n})` }), "es"), String(n)).toBeNull();
  });
});

describe("lo pasajero se vuelve a pedir", () => {
  const casos: Array<[string, Respuesta]> = [
    ["ocupado con otro sorteo", [503, { motivo: "ocupado" }]],
    ["tarde", [503, { motivo: "tarde" }]],
    ["un error interno que no mandó nada", [500, { motivo: "interno", detalle: "sin-mandar" }]],
    ["un tope de tiempo de la red de por medio", [408, null]],
    ["un tope de pedidos que no es del servicio", [429, null]],
    ["el envío llegó a la red fuera de su hora", [400, { motivo: "rechazada", codigo: "txTooLate" }]],
    ["lo mismo, con el rechazo en el envío de adentro", [400, { motivo: "rechazada", codigo: "txFeeBumpInnerFailed/txTooLate" }]],
    ["la red falló por dentro", [400, { motivo: "rechazada", codigo: "txInternalError" }]],
  ];
  it.each(casos)("%s: otro pedido a los 3 segundos, y se guarda", async (_nombre, respuesta) => {
    const servicio = servicioQueContesta(respuesta, [200, { ya: true }]);
    h.leer.mockResolvedValue(grabado);
    const { fin, tardo } = await grabar();
    expect(fin).toEqual({ estado: "guardado", yaEstaba: true });
    expect(servicio).toHaveBeenCalledTimes(2);
    expect(tardo).toBe(3_000);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
  });

  it("si pasa todo el tope sin que lo tome, no dice una causa que nadie midió: queda para más tarde", async () => {
    servicioQueContesta([503, { motivo: "ocupado" }]);
    const { fin, tardo } = await grabar();
    const { TOPE_DE_LA_LLAVE_MS, textoAlNoGuardar } = await import("./llave-grabar");
    expect(fin.estado).toBe("fallo");
    expect(tardo).toBeGreaterThanOrEqual(TOPE_DE_LA_LLAVE_MS);
    const { errorKey } = await import("../stellar/errores");
    expect(errorKey((fin as { error: unknown }).error)).toBe("unknown");
    expect(await textoAlNoGuardar((fin as { error: unknown }).error, "es")).toBe(MAS_TARDE);
    expect(await textoAlNoGuardar((fin as { error: unknown }).error, "en")).toBe("The winner is out and won't change. We couldn't save the draw yet. It stays in My draws so you can save it later.");
  });
});

describe("un no después de un pedido que quizás salió", () => {
  const TOPE: Respuesta = [429, { motivo: "cupo-cuenta", que: "sorteos", max: 5 }];

  it("se mira la red antes de decirlo: si el sorteo ya está, quedó guardado", async () => {
    const servicio = servicioQueContesta("corte", TOPE);
    // El primer pedido sí había llegado, y la red lo muestra recién después del segundo.
    h.leer.mockImplementation(async () => (servicio.mock.calls.length >= 2 ? grabado : null));
    const { fin } = await grabar();
    expect(fin).toEqual({ estado: "guardado", yaEstaba: true });
    expect(servicio).toHaveBeenCalledTimes(2);
  });

  it("si la red no lo tiene, el tope de sorteos se dice y no se pide más", async () => {
    const servicio = servicioQueContesta("corte", TOPE);
    const { fin } = await grabar();
    expect(fin).toMatchObject({ estado: "fallo", error: { motivo: "cupo-cuenta", que: "sorteos" } });
    expect(servicio).toHaveBeenCalledTimes(2);
  });
});
