// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La grabación del sorteo de una lista sellada con la llave de quien organiza (`llave-grabar.ts`, paquete F, después de la vuelta 4). En la red
 * principal, con la cuenta del proveedor, la graba solo el servicio y nunca el camino de siempre (el portero le contestaría 403 y
 * la firma le costaría al proveedor). Si el servicio dice que ahora no, se le vuelve a pedir con una espera que crece y sin avisos,
 * hasta un tope. Lo archivado en la red tiene su texto. Sin la bandera, con una lista que no se selló con la llave, o con la
 * cuenta de la red de prueba (que firma y paga lo suyo), el camino de siempre, como hoy.
 */

const CONTRATO = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const GANADORES = [1, 0];
/** Quien organiza en el contrato: una cuenta de siempre, o la cuenta de sellar de un aparato. */
const DE_SIEMPRE = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const DE_SELLAR = "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW";

const h = vi.hoisted(() => ({
  servicio: vi.fn(),
  caminoDeHoy: vi.fn(),
  cargar: vi.fn(),
  leerSorteo: vi.fn(),
  conReintentos: false,
  /** Lo que dice el contador del contrato de un sorteo que no se encuentra. */
  existencia: "desconocida" as "desconocida" | "ausente",
  billetera: { submitsItself: true, address: "GAAA" } as unknown,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return { ...o, network: { ...o.network, name: "mainnet", contractId: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A" } };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => h.billetera }));
// La cadena dice quién selló el sorteo: una cuenta de siempre, salvo que la prueba diga otra cosa.
vi.mock("../stellar/contract", () => ({ getClient: async () => ({ get_raffle: (...a: unknown[]) => h.leerSorteo(...a) }) }));
// El camino de siempre: la cuenta del proveedor firma el sorteo.
vi.mock("./anchor", () => ({ drawOnChain: (...a: unknown[]) => h.caminoDeHoy(...a), readDraw: async () => null, existenciaDelSorteo: async () => h.existencia }));
// La regla de reintento es la de verdad (`sorteoReintentable`): lo archivado le parece pasajero, y solo la guarda de
// `llave-grabar.ts` lo dice enseguida. El camino de siempre va sin sus reintentos (lo que se mira es si se lo llama), salvo donde
// la prueba los pide (`conReintentos`): ahí son los de verdad.
vi.mock("./sorteo-seguro", async (orig) => {
  const deVerdad = await orig<typeof import("./sorteo-seguro")>();
  return {
    ...deVerdad,
    sortearConReintentos: async (o: Parameters<typeof deVerdad.sortearConReintentos>[0]) => {
      if (h.conReintentos) return deVerdad.sortearConReintentos(o);
      try {
        return { ok: true, valor: await o.intentar(), yaEstaba: false };
      } catch (error) {
        return { ok: false, error };
      }
    },
  };
});
vi.mock("../protocol/drand", () => ({ decompressG1: () => new Uint8Array(96) }));
vi.mock("./sorteo-del-servicio", () => ({ sortearPorElServicio: (...a: unknown[]) => h.servicio(...a), loTomaElServicio: () => false, reservaDelServicioViva: () => false, fuentesDeVerdad: () => ({}) }));
// El módulo de la llave, que da los textos por la puerta (`cargarLlave`): acá, solo su catálogo.
vi.mock("../llave/carga", async (orig) => ({ ...(await orig<typeof import("../llave/carga")>()), cargarLlave: () => h.cargar() }));

const listo = { estado: "listo", valor: { winners: GANADORES, randomness: "ab", txHash: "cd".repeat(32) }, yaEstaba: false };

/** La llave anotó en este navegador que el sorteo 7 se selló con ella (como lo hace al quedar sellada). */
async function selladoConLaLlave(red: "mainnet" | "testnet" = "mainnet"): Promise<void> {
  const { anotarSelladoConLlave } = await import("../llave/sin-resolver");
  anotarSelladoConLlave(red, CONTRATO, "7", Date.now(), localStorage);
}

async function grabar(o: { ahora?: () => number; dormir?: (ms: number) => Promise<void> } = {}) {
  const { grabarElSorteo } = await import("./grabar-sorteo");
  return grabarElSorteo({ raffleId: 7n, round: 1, signature: "00".repeat(48), esperados: GANADORES, dormir: o.dormir ?? (async () => undefined), ...(o.ahora ? { ahora: o.ahora } : {}) });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_LLAVE", "1");
  h.servicio.mockReset();
  h.servicio.mockResolvedValue(listo);
  h.caminoDeHoy.mockReset();
  h.caminoDeHoy.mockResolvedValue({ winners: GANADORES, randomness: "ab", txHash: "ef".repeat(32) });
  h.leerSorteo.mockReset();
  h.leerSorteo.mockResolvedValue({ result: { id: 7n, organizer: DE_SIEMPRE } });
  h.conReintentos = false;
  h.existencia = "desconocida";
  h.cargar.mockReset();
  h.cargar.mockImplementation(() => import("../llave/textos"));
  h.billetera = { submitsItself: true, address: "GAAA" };
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  // Lo de la llave vuelve a bajar de verdad (lo saca la prueba en que no baja).
  vi.doUnmock("./llave-grabar");
});

describe("la grabación de una lista sellada con la llave", () => {
  it("la graba solo el servicio: si dice que ahora no, se le vuelve a pedir con una espera que crece, nunca por el camino de siempre", async () => {
    await selladoConLaLlave();
    h.servicio
      .mockResolvedValueOnce({ estado: "camino-de-hoy" })
      .mockResolvedValueOnce({ estado: "camino-de-hoy" })
      .mockResolvedValueOnce({ estado: "error", error: new Error("sin-confirmar") })
      .mockResolvedValueOnce(listo);
    const esperas: number[] = [];
    const fin = await grabar({ dormir: async (ms) => void esperas.push(ms) });
    expect(fin).toEqual({ estado: "guardado", txHash: "cd".repeat(32), yaEstaba: false });
    expect(h.servicio).toHaveBeenCalledTimes(4);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    expect(esperas).toEqual([3_000, 6_000, 12_000]);
  });

  it("con la lista sellada en la página (aunque no haya quedado anotada), igual", async () => {
    const { app } = await import("../state");
    app.frozen = { names: ["Ana", "Beto"], listHash: "00".repeat(32), ts: 1, at: "", prize: "", round: 1, raffleId: 7n, selladaConLlave: true };
    try {
      expect(await grabar()).toMatchObject({ estado: "guardado" });
      expect(h.servicio).toHaveBeenCalledTimes(1);
      expect(h.caminoDeHoy).not.toHaveBeenCalled();
    } finally {
      app.frozen = null;
    }
  });

  it("un no que no cambia con otro pedido (el tope de sorteos de la persona) se dice, sin volver a pedir ni caer al camino de siempre", async () => {
    await selladoConLaLlave();
    const { ErrorPortero } = await import("../stellar/patrocinador");
    const tope = new ErrorPortero("cupo-cuenta", 429, { que: "sorteos" });
    h.servicio.mockResolvedValue({ estado: "error", error: tope });
    // Con el reloj inyectado: si se volviera a pedir, la prueba termina en el tope y no cuelga.
    const reloj = { t: 1_800_000_000_000 };
    expect(await grabar({ ahora: () => reloj.t, dormir: async (ms) => void (reloj.t += ms) })).toEqual({ estado: "fallo", error: tope });
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
  });

  it("lo archivado en la red se dice con su texto, corto y sin palabras técnicas, en los dos idiomas", async () => {
    await selladoConLaLlave();
    const { ErrorPortero } = await import("../stellar/patrocinador");
    const archivado = new ErrorPortero("no-permitida", 503, { razon: "restaurar" });
    h.servicio.mockResolvedValue({ estado: "error", error: archivado });
    const reloj = { t: 1_800_000_000_000 };
    const fin = await grabar({ ahora: () => reloj.t, dormir: async (ms) => void (reloj.t += ms) });
    expect(fin).toEqual({ estado: "fallo", error: archivado });
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    // La regla de siempre lo da por pasajero: sin la guarda de lo archivado, se volvería a pedir en silencio hasta el tope.
    const { sorteoReintentable } = await import("./sorteo-seguro");
    expect(sorteoReintentable(archivado)).toBe(true);
    const { textoAlNoGuardar } = await import("./llave-grabar");
    const es = (await textoAlNoGuardar(archivado, "es")) ?? "";
    const en = (await textoAlNoGuardar(archivado, "en")) ?? "";
    expect(es).toBe("El ganador ya salió y no cambia. Para guardar el sorteo falta un paso de nuestro lado. Escribinos a hola@tinkazo.app.");
    expect(en).toBe("The winner is out and won't change. Saving the draw needs one more step on our side. Write to us at hola@tinkazo.app.");
    expect(en).toMatch(/^[\x20-\x7e]+$/u);
    const tecnicas = /\b(passkeys?|firmas?|firmar|red|redes|archiv\w*|restaur\w*|hash|blockchain|tokens?|nonce|stellar|soroban|contratos?|contracts?|network|ledger|signatures?)\b/iu;
    for (const t of [es, en]) {
      expect(t).not.toMatch(tecnicas);
      expect(t).not.toMatch(/[;«»"“”—–·]/u);
      expect(t.length).toBeLessThan(120);
    }
    // Otro error no tiene texto propio: el de siempre.
    expect(await textoAlNoGuardar(new ErrorPortero("cupo-cuenta", 429, { que: "sorteos" }), "es")).toBeNull();
  });

  it("el texto de lo archivado llega por la puerta del módulo de la llave: si el módulo no baja, queda el de siempre", async () => {
    const { ErrorPortero } = await import("../stellar/patrocinador");
    const archivado = new ErrorPortero("no-permitida", 503, { razon: "restaurar" });
    const { textoAlNoGuardar, textoDeLaTardanza } = await import("./llave-grabar");
    expect(await textoAlNoGuardar(archivado, "es")).not.toBeNull();
    expect(h.cargar).toHaveBeenCalledTimes(1);
    // La línea de cuando tarda llega por el mismo lado, en los dos idiomas.
    expect(await textoDeLaTardanza("es")).toBe("Está tardando más de lo normal. Dejá esta pantalla abierta.");
    expect(await textoDeLaTardanza("en")).toBe("This is taking longer than usual. Keep this screen open.");
    h.cargar.mockRejectedValue(new Error("no bajó"));
    expect(await textoAlNoGuardar(archivado, "es")).toBeNull();
    expect(await textoDeLaTardanza("es")).toBeNull();
  });

  it("si el módulo de la llave no termina de bajar, el texto propio tiene tope: a los 2 segundos queda el de siempre", async () => {
    const { ErrorPortero } = await import("../stellar/patrocinador");
    const { textoAlNoGuardar } = await import("./llave-grabar");
    h.cargar.mockImplementation(() => new Promise(() => undefined));
    vi.useFakeTimers();
    try {
      let texto: string | null | undefined;
      void textoAlNoGuardar(new ErrorPortero("no-permitida", 503, { razon: "restaurar" }), "es").then((t) => void (texto = t));
      await vi.advanceTimersByTimeAsync(1_900);
      expect(texto).toBeUndefined();
      await vi.advanceTimersByTimeAsync(200);
      expect(texto).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("pasado el primer minuto de pedirle al servicio avisa una vez que tarda (antes no), y cuando graba avisa que terminó", async () => {
    await selladoConLaLlave();
    const T0 = 1_800_000_000_000;
    const reloj = { t: T0 };
    const { escucharLaTardanza, TARDA_DESDE_MS } = await import("./llave-grabar");
    const avisos: Array<{ en: number; tarda: boolean }> = [];
    escucharLaTardanza(7n, (tarda) => avisos.push({ en: reloj.t - T0, tarda }));
    // Cinco veces que ahora no (esperas de 3, 6, 12, 24 y 30 s) y después lo graba. Cada pedido anota cuánto pasó y qué se avisó.
    const respuestas: unknown[] = [{ estado: "camino-de-hoy" }, { estado: "camino-de-hoy" }, { estado: "camino-de-hoy" }, { estado: "camino-de-hoy" }, { estado: "camino-de-hoy" }, listo];
    const vistos: Array<{ en: number; avisos: number }> = [];
    h.servicio.mockImplementation(async () => {
      vistos.push({ en: reloj.t - T0, avisos: avisos.length });
      return respuestas.shift();
    });
    const fin = await grabar({ ahora: () => reloj.t, dormir: async (ms) => void (reloj.t += ms) });
    expect(fin).toMatchObject({ estado: "guardado" });
    expect(vistos.map((v) => v.en)).toEqual([0, 3_000, 9_000, 21_000, 45_000, 75_000]);
    // Antes del minuto, nada.
    for (const v of vistos.filter((x) => x.en < TARDA_DESDE_MS)) expect(v.avisos).toBe(0);
    // Pasado el minuto, que tarda, una sola vez (sin contador); y al grabar, que terminó.
    expect(avisos).toEqual([
      { en: 75_000, tarda: true },
      { en: 75_000, tarda: false },
    ]);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
  });

  it("si lo grabó antes del minuto, no avisa nada", async () => {
    await selladoConLaLlave();
    const reloj = { t: 1_800_000_000_000 };
    const avisos: boolean[] = [];
    (await import("./llave-grabar")).escucharLaTardanza(7n, (tarda) => avisos.push(tarda));
    h.servicio.mockResolvedValueOnce({ estado: "camino-de-hoy" }).mockResolvedValueOnce(listo);
    expect(await grabar({ ahora: () => reloj.t, dormir: async (ms) => void (reloj.t += ms) })).toMatchObject({ estado: "guardado" });
    expect(avisos).toEqual([]);
  });

  it("si el servicio no la toma en todo el tope, queda para más tarde, sin decir que fue por el costo y sin haber caído al camino de siempre", async () => {
    await selladoConLaLlave();
    h.servicio.mockResolvedValue({ estado: "camino-de-hoy" });
    const reloj = { t: 1_800_000_000_000 };
    const avisos: boolean[] = [];
    (await import("./llave-grabar")).escucharLaTardanza(7n, (tarda) => avisos.push(tarda));
    const fin = await grabar({ ahora: () => reloj.t, dormir: async (ms) => void (reloj.t += ms) });
    const { SIN_TOMAR } = await import("./llave-grabar");
    expect(fin).toMatchObject({ estado: "fallo", error: { message: SIN_TOMAR } });
    // Tardó: se avisó una vez, y al terminar sin grabar también se avisa que terminó (la línea se va y queda lo que se dice).
    expect(avisos).toEqual([true, false]);
    expect(h.servicio.mock.calls.length).toBeGreaterThan(5);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    const { TOPE_DE_LA_LLAVE_MS } = await import("./llave-grabar");
    expect(reloj.t - 1_800_000_000_000).toBeGreaterThanOrEqual(TOPE_DE_LA_LLAVE_MS);
  });

  it("si lo de la llave no baja, no graba a ciegas por el camino de siempre: lo dice como cualquier falla", async () => {
    await selladoConLaLlave();
    vi.doMock("./llave-grabar", () => {
      throw new Error("no bajó");
    });
    expect(await grabar()).toMatchObject({ estado: "fallo" });
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    expect(h.servicio).not.toHaveBeenCalled();
  });
});

describe("lo que sigue por el camino de siempre, como hoy", () => {
  it("sin la bandera, aunque la llave lo haya anotado", async () => {
    vi.stubEnv("VITE_LLAVE", "");
    await selladoConLaLlave();
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
    expect(h.servicio).not.toHaveBeenCalled();
  });

  it("una lista que no se selló con la llave", async () => {
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
    expect(h.servicio).not.toHaveBeenCalled();
  });

  it("una lista que no se selló con la llave no baja lo de la llave ni depende de que baje", async () => {
    let bajadas = 0;
    vi.doMock("./llave-grabar", () => {
      bajadas += 1;
      throw new Error("no bajó");
    });
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(bajadas).toBe(0);
    expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
  });

  it("con una cuenta que firma y paga lo suyo (la de la red de prueba, o una billetera propia): el camino de siempre anda", async () => {
    h.billetera = { kind: "guest", address: "GAAA" };
    await selladoConLaLlave();
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
    expect(h.servicio).not.toHaveBeenCalled();
  });
});

describe("una lista sellada con la llave que este navegador no recuerda", () => {
  const CONTRATO_HOY = CONTRATO;

  it("la reconoce por su fila de Mis sorteos, sin preguntarle a nadie", async () => {
    localStorage.setItem("tinkazo.history.mainnet", JSON.stringify([{ id: "7", contract: CONTRATO_HOY, organizer: DE_SIEMPRE, llave: DE_SELLAR }]));
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.leerSorteo).not.toHaveBeenCalled();
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
  });

  it("sin nada en el navegador, se lo dice la cadena antes de pedir la firma: lo graba el servicio y queda anotado", async () => {
    h.leerSorteo.mockResolvedValue({ result: { id: 7n, organizer: DE_SELLAR } });
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.leerSorteo).toHaveBeenCalledWith({ raffle_id: 7n });
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    expect(h.servicio).toHaveBeenCalledTimes(1);
    const { selladoConLlave } = await import("../llave/sin-resolver");
    expect(selladoConLlave("mainnet", CONTRATO_HOY, "7", Date.now(), localStorage)).toBe(true);
  });

  it("si la red no contesta quién la selló, no se pide ninguna firma: es una falla de la red, que se vuelve a probar", async () => {
    h.leerSorteo.mockRejectedValue(new TypeError("Failed to fetch"));
    const fin = await grabar();
    expect(fin.estado).toBe("fallo");
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    const { sorteoReintentable } = await import("./sorteo-seguro");
    expect(sorteoReintentable((fin as { error: unknown }).error)).toBe(true);
  });

  it("si la red todavía no encuentra el sorteo, tampoco se sabe: no se toma por uno de siempre ni se pide ninguna firma", async () => {
    h.leerSorteo.mockResolvedValue({ result: undefined });
    const fin = await grabar();
    expect(fin.estado).toBe("fallo");
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
    expect(h.servicio).not.toHaveBeenCalled();
    const { sorteoReintentable } = await import("./sorteo-seguro");
    expect(sorteoReintentable((fin as { error: unknown }).error)).toBe(true);
    // Si el contador del contrato dice que ese número nunca se asignó, es que no está: se dice eso, con su salida de siempre.
    h.existencia = "ausente";
    const { errorKey } = await import("../stellar/errores");
    const ausente = await grabar();
    expect(errorKey((ausente as { error: unknown }).error)).toBe("notFound");
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
  });

  it("si la pregunta a la cadena no vuelve, tiene tope: no deja la grabación colgada, y otro intento pregunta de nuevo", async () => {
    const { esDeLaLlaveSegunLaRed, TOPE_DE_LO_QUE_YA_QUEDO_MS } = await import("./grabar-sorteo");
    h.leerSorteo.mockImplementationOnce(() => new Promise(() => undefined)).mockResolvedValue({ result: { id: 7n, organizer: DE_SELLAR } });
    vi.useFakeTimers();
    try {
      const primera = esDeLaLlaveSegunLaRed(7n).catch((e: unknown) => (e as Error).message);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LO_QUE_YA_QUEDO_MS + 10);
      expect(await primera).toBe("rpc-sin-respuesta");
      expect(await esDeLaLlaveSegunLaRed(7n)).toBe(true);
      expect(h.leerSorteo).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si igual le llega al portero y dice solo-por-servicio, sigue por el servicio en ese mismo pedido", async () => {
    const { errorDeRespuesta } = await import("../stellar/patrocinador");
    const no = errorDeRespuesta(403, { motivo: "solo-por-servicio" });
    expect(no).toMatchObject({ name: "ErrorPortero", motivo: "solo-por-servicio", estado: 403 });
    h.caminoDeHoy.mockRejectedValue(no);
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
    expect(h.servicio).toHaveBeenCalledTimes(1);
    // Y si el servicio tampoco pudiera, ese no tiene su texto y su salida.
    const { textoAlNoGuardar } = await import("./llave-grabar");
    expect(await textoAlNoGuardar(no, "es")).toBe("El ganador ya salió y no cambia. Este sorteo lo guarda Tinkazo, sin pedirte nada. Probá de nuevo en un momento.");
  });

  describe("con los reintentos de verdad del camino de siempre", () => {
    beforeEach(() => {
      h.conReintentos = true;
    });

    it("cuando la cadena dice que es de la llave, va al servicio enseguida: ni una firma ni una espera", async () => {
      h.leerSorteo.mockResolvedValue({ result: { id: 7n, organizer: DE_SELLAR } });
      const esperas: number[] = [];
      expect(await grabar({ dormir: async (ms) => void esperas.push(ms) })).toEqual({ estado: "guardado", txHash: "cd".repeat(32), yaEstaba: false });
      expect(h.caminoDeHoy).not.toHaveBeenCalled();
      expect(h.leerSorteo).toHaveBeenCalledTimes(1);
      expect(h.servicio).toHaveBeenCalledTimes(1);
      expect(esperas).toEqual([]);
    });

    it("cuando el portero dice solo-por-servicio, no se pide una segunda firma", async () => {
      const { errorDeRespuesta } = await import("../stellar/patrocinador");
      h.caminoDeHoy.mockRejectedValue(errorDeRespuesta(403, { motivo: "solo-por-servicio" }));
      const esperas: number[] = [];
      expect(await grabar({ dormir: async (ms) => void esperas.push(ms) })).toMatchObject({ estado: "guardado", txHash: "cd".repeat(32) });
      expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
      expect(h.servicio).toHaveBeenCalledTimes(1);
      expect(esperas).toEqual([]);
    });

    it("si la red no contesta quién la selló se vuelve a preguntar, y recién con la respuesta se sigue por donde corresponde", async () => {
      const esperas: number[] = [];
      const dormir = async (ms: number): Promise<void> => void esperas.push(ms);
      h.leerSorteo.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ result: { id: 7n, organizer: DE_SELLAR } });
      expect(await grabar({ dormir })).toMatchObject({ estado: "guardado", txHash: "cd".repeat(32) });
      expect(h.caminoDeHoy).not.toHaveBeenCalled();
      expect(esperas).toEqual([2_000]);
      // Y una de siempre, con la red de vuelta, la graba la cuenta de siempre.
      localStorage.clear();
      h.servicio.mockClear();
      h.leerSorteo.mockReset();
      h.leerSorteo.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ result: { id: 7n, organizer: DE_SIEMPRE } });
      expect(await grabar({ dormir })).toMatchObject({ estado: "guardado", txHash: "ef".repeat(32) });
      expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
      expect(h.servicio).not.toHaveBeenCalled();
    });
  });

  it("sin la bandera, ese no es el de siempre y la cadena no se pregunta", async () => {
    vi.stubEnv("VITE_LLAVE", "");
    const { errorDeRespuesta } = await import("../stellar/patrocinador");
    expect(errorDeRespuesta(403, { motivo: "solo-por-servicio" })).toMatchObject({ motivo: "desconocido" });
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.leerSorteo).not.toHaveBeenCalled();
    expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
  });

  it("recién sellada en esta página por el camino de siempre, no hace falta preguntar", async () => {
    const { app } = await import("../state");
    app.frozen = { names: ["Ana", "Beto"], listHash: "00".repeat(32), ts: 1, at: "", prize: "", round: 1, raffleId: 7n };
    try {
      expect(await grabar()).toMatchObject({ estado: "guardado" });
      expect(h.leerSorteo).not.toHaveBeenCalled();
      expect(h.caminoDeHoy).toHaveBeenCalledTimes(1);
    } finally {
      app.frozen = null;
    }
  });
});

describe("con el ingreso propio, la sesión propia, que no tiene billetera (#557)", () => {
  beforeEach(async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    h.billetera = null;
    (await import("./sesion-sin-billetera")).mirarLaSesionCon(() => ({ label: "Tinkazo", address: `tk:${"a".repeat(64)}` }));
  });

  it("una lista sellada con la llave la graba solo el servicio, nunca el camino de siempre", async () => {
    await selladoConLaLlave();
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
  });

  it("un sorteo retomado sin nada en el navegador se lo pregunta a la cadena y, si es de la llave, lo graba el servicio", async () => {
    h.leerSorteo.mockResolvedValue({ result: { id: 7n, organizer: DE_SELLAR } });
    expect(await grabar()).toMatchObject({ estado: "guardado" });
    expect(h.leerSorteo).toHaveBeenCalled();
    expect(h.servicio).toHaveBeenCalledTimes(1);
    expect(h.caminoDeHoy).not.toHaveBeenCalled();
  });

  it("sin la bandera, como hoy: sin billetera, no lo toma el servicio", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    await selladoConLaLlave();
    await grabar();
    expect(h.servicio).not.toHaveBeenCalled();
  });
});
