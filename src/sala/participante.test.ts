import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAZO_DE_LA_SALA_MS } from "../con-espera";
import { anotarseEnSala, seguirVivo, SONDEO_PARTICIPANTE_MS } from "./participante";

/**
 * El sondeo de la sala desde el celular: mientras falta la ronda consulta cada 3 s, pero deja de
 * consultar cuando la ronda compartida ya llegó (el resultado de cada celular sale de la lista que
 * ya tiene) y se suelta mientras la pestaña está en segundo plano, para no gastar el cupo diario
 * del servicio con nadie mirando. Al volver la pestaña a la vista, el sondeo sigue solo. Y si lo que
 * falla es la red (cualquier cosa salvo un 404/410 de la sala), el sondeo no muere: reintenta con espera
 * creciente y avisa que reconecta, en vez de dejar al celular en «La sala se cerró».
 */

const respuesta = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
const SALA = "AbCd1234";
const SERVICIO = "http://sala.test";
const RONDA = { r: 5, randomness: "a".repeat(64), listHash: "b".repeat(64), k: 1 };

/** Un documento de mentira (en Node no hay): el mismo par visible/oculto que la pestaña de verdad. */
function documentoDeMentira() {
  const escucha = new EventTarget();
  const documento = {
    hidden: false,
    addEventListener: (t: string, f: EventListener) => void escucha.addEventListener(t, f),
    removeEventListener: (t: string, f: EventListener) => void escucha.removeEventListener(t, f),
    dispatchEvent: (e: Event) => escucha.dispatchEvent(e),
  };
  const cambiar = (oculta: boolean): void => {
    documento.hidden = oculta;
    documento.dispatchEvent(new Event("visibilitychange"));
  };
  return { documento, cambiar };
}

describe("el sondeo del participante", () => {
  let documento: ReturnType<typeof documentoDeMentira>;

  beforeEach(() => {
    vi.useFakeTimers();
    documento = documentoDeMentira();
    vi.stubGlobal("document", documento.documento);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("mientras no hay ronda el sondeo sigue cada 3 s", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] }));
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn() }, { fetch: f });
    await vi.advanceTimersByTimeAsync(10);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS);
    expect(f).toHaveBeenCalledTimes(3);
    s.parar();
  });

  it("la ronda compartida avisa una sola vez y después el celular deja de consultar", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ hay: 2, estado: "cerrada", ronda: RONDA, ns: [1, 2], nombres: [] }));
    const alRonda = vi.fn();
    const alVencida = vi.fn();
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn(), alRonda, alVencida }, { fetch: f });
    await vi.advanceTimersByTimeAsync(10);
    expect(alRonda).toHaveBeenCalledTimes(1);
    expect(alRonda).toHaveBeenCalledWith(RONDA, false);
    const hastaAca = f.mock.calls.length;
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS * 5);
    expect(f.mock.calls.length).toBe(hastaAca);
    expect(alVencida).not.toHaveBeenCalled();
    s.parar();
  });

  it("con la pestaña oculta no consulta, y al volver a la vista el sondeo sigue", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] }));
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn() }, { fetch: f });
    await vi.advanceTimersByTimeAsync(10);
    expect(f).toHaveBeenCalledTimes(1);

    documento.cambiar(true);
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS * 3);
    expect(f).toHaveBeenCalledTimes(1);

    // Un celular que consulta cuando ya se esconde no agenda de más: al leer la respuesta, no hay un segundo pedido.
    documento.cambiar(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS);
    expect(f.mock.calls.length).toBeGreaterThanOrEqual(3);
    s.parar();
  });

  it("al parar no queda la escucha de la pestaña pegada al documento", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] }));
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn() }, { fetch: f });
    await vi.advanceTimersByTimeAsync(10);
    s.parar();
    documento.cambiar(false);
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS * 3);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("una falla de red nunca da la sala por vencida: reintenta con espera creciente y avisa que reconecta", async () => {
    const f = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const alVencida = vi.fn();
    const alReconectando = vi.fn();
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn(), alVencida, alReconectando }, { fetch: f });
    await vi.advanceTimersByTimeAsync(10);
    expect(alReconectando).toHaveBeenLastCalledWith(1);
    // Las tres primeras a los 3 s, y después el doble en cada falla: 6, 12, 24, 48 y el tope de 60 s, pedido tras pedido.
    for (const [espera, pedidos] of [[3_000, 2], [3_000, 3], [3_000, 4], [6_000, 5], [12_000, 6], [24_000, 7], [48_000, 8], [60_000, 9], [60_000, 10]] as const) {
      await vi.advanceTimersByTimeAsync(espera);
      expect(f, `pedido ${pedidos} tras esperar ${espera}`).toHaveBeenCalledTimes(pedidos);
      expect(alVencida).not.toHaveBeenCalled();
    }
    expect(alReconectando).toHaveBeenLastCalledWith(10);
    s.parar();
  });

  it("una respuesta buena limpia el aviso de reconexión y el próximo sondeo vuelve a los 3 s", async () => {
    let pedido = 0;
    const f = vi.fn().mockImplementation(async () => {
      pedido++;
      if (pedido <= 2) throw new TypeError("Failed to fetch");
      return respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] });
    });
    const alReconectando = vi.fn();
    const alReconecto = vi.fn();
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn(), alReconectando, alReconecto }, { fetch: f });
    await vi.advanceTimersByTimeAsync(3_000 + 10);
    expect(f, "el primer reintento sale a los 3 s").toHaveBeenCalledTimes(2);
    expect(alReconectando.mock.calls.map((c) => c[0])).toEqual([1, 2]);
    // El segundo reintento sale también a los 3 s, y con él vuelve la señal: el aviso se limpia una sola vez, sin quedar de más.
    await vi.advanceTimersByTimeAsync(3_000);
    expect(f).toHaveBeenCalledTimes(3);
    expect(alReconecto).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(f).toHaveBeenCalledTimes(4);
    expect(alReconecto).toHaveBeenCalledTimes(1);
    s.parar();
  });

  it("si la pestaña se esconde y vuelve con un pedido en camino, queda una sola cadena de sondeo", async () => {
    let llamadas = 0;
    let contestarElPrimero: (r: Response) => void = () => {};
    const vacia = (): Response => respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] });
    const f = vi.fn().mockImplementation(() => {
      llamadas++;
      // El primer pedido queda colgado, como en una red lenta.
      if (llamadas === 1) return new Promise<Response>((res) => (contestarElPrimero = res));
      return Promise.resolve(vacia());
    });
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn() }, { fetch: f });
    await vi.advanceTimersByTimeAsync(10);
    expect(f).toHaveBeenCalledTimes(1);

    // Se esconde y vuelve a verse con ese pedido todavía en camino: sale uno nuevo.
    documento.cambiar(true);
    documento.cambiar(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(f).toHaveBeenCalledTimes(2);

    // El primero contesta tarde: su respuesta se descarta y no agenda nada.
    contestarElPrimero(vacia());
    await vi.advanceTimersByTimeAsync(10);
    const hastaAca = f.mock.calls.length;

    // Una sola cadena: un pedido cada 3 s. Con dos cadenas serían ocho.
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS * 4);
    expect(f.mock.calls.length - hastaAca).toBe(4);
    s.parar();
  });

  it("al volver la señal no espera lo que quede del reintento: pide enseguida, con un poco de azar", async () => {
    let sinSenal = true;
    const f = vi.fn().mockImplementation(async () => {
      if (sinSenal) throw new TypeError("Failed to fetch");
      return respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] });
    });
    const red = new EventTarget();
    const alReconecto = vi.fn();
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn(), alReconecto }, { fetch: f, red, azar: () => 0.5 });
    await vi.advanceTimersByTimeAsync(10);
    // Ocho fallas seguidas: el próximo reintento quedaría a un minuto.
    for (const espera of [3_000, 3_000, 3_000, 6_000, 12_000, 24_000, 48_000]) await vi.advanceTimersByTimeAsync(espera);
    expect(f).toHaveBeenCalledTimes(8);

    sinSenal = false;
    red.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(499);
    expect(f, "con el azar en 0,5 el pedido sale a los 500 ms, no antes").toHaveBeenCalledTimes(8);
    await vi.advanceTimersByTimeAsync(2);
    expect(f).toHaveBeenCalledTimes(9);
    expect(alReconecto).toHaveBeenCalledTimes(1);

    // Lo que había agendado para dentro de un minuto ya no está: el próximo pedido sale a los 3 s.
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS);
    expect(f).toHaveBeenCalledTimes(10);
    s.parar();
  });

  it("si la lista se cierra y se abre otra vez sin ninguna ronda, el celular se entera", async () => {
    let estado = "cerrada";
    const f = vi.fn(async () => respuesta({ hay: 1, estado, ronda: null, ns: [], nombres: [] }));
    const alCierre = vi.fn(), alReabre = vi.fn(), alOtra = vi.fn();
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn(), alCierre, alReabre, alOtra }, { fetch: f as never });
    await vi.advanceTimersByTimeAsync(10);
    expect([alCierre.mock.calls.length, alReabre.mock.calls.length]).toEqual([1, 0]);
    estado = "abierta";
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS * 2);
    expect([alReabre.mock.calls.length, alOtra.mock.calls.length]).toEqual([1, 0]);
    // Y si se cierra de nuevo, también.
    estado = "cerrada";
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS);
    expect(alCierre).toHaveBeenCalledTimes(2);
    s.parar();
  });

  it("con la pestaña oculta, volver la señal no pide nada", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] }));
    const red = new EventTarget();
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn() }, { fetch: f, red, azar: () => 0 });
    await vi.advanceTimersByTimeAsync(10);
    documento.cambiar(true);
    red.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS * 3);
    expect(f).toHaveBeenCalledTimes(1);
    s.parar();
  });

  it("al parar no queda la escucha de la señal pegada", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ hay: 0, estado: "abierta", ronda: null, ns: [], nombres: [] }));
    const red = new EventTarget();
    const s = seguirVivo(SALA, "c".repeat(22), SERVICIO, { alNombre: vi.fn() }, { fetch: f, red, azar: () => 0 });
    await vi.advanceTimersByTimeAsync(10);
    s.parar();
    red.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

/** El wifi de un salón lleno puede aceptar el pedido y no contestar nunca, o cortarse a la mitad de la respuesta. */
describe("con una red que acepta y no contesta", () => {
  const nunca = (): Promise<Response> => new Promise(() => undefined);
  const aMedias = async (status = 200): Promise<Response> => new Response(new ReadableStream({ start() {} }), { status });
  const CLAVE = "c".repeat(22);

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each([["no contesta", nunca], ["contesta a medias", () => aMedias(201)], ["dice que no, a medias", () => aMedias(409)]])("si %s, sumarse suelta a los 8 s y dice lo mismo que sin señal", async (_que, contesta) => {
    const f = vi.fn((..._a: unknown[]) => contesta()), dio = vi.fn();
    void anotarseEnSala(SALA, CLAVE, "Ana", SERVICIO, { fetch: f as never }).then(dio);
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_SALA_MS - 1_000);
    expect(dio).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(dio).toHaveBeenCalledWith({ ok: false, motivo: "red" });
    expect((f.mock.calls[0]?.[1] as RequestInit).signal?.aborted, "el pedido se corta: no queda abierto").toBe(true);
  });

  it("un alta que llegó y cuya respuesta se perdió se repite: es el mismo celular, y queda anotado una vez", async () => {
    // La sala reconoce al celular por su llave: 201 la primera vez, 200 las demás.
    const sala = new Map<string, number>();
    let sePierde = true;
    const f = vi.fn(async (_u: unknown, init?: RequestInit) => {
      const { llave } = JSON.parse(String(init?.body)) as { llave: string }, estaba = sala.has(llave);
      if (!estaba) sala.set(llave, sala.size + 1);
      return sePierde ? nunca() : respuesta({ n: sala.get(llave) }, estaba ? 200 : 201);
    });
    const primero = anotarseEnSala("Perdida1", CLAVE, "Ana", SERVICIO, { fetch: f as never });
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_SALA_MS);
    expect(await primero).toEqual({ ok: false, motivo: "red" });
    sePierde = false;
    expect(await anotarseEnSala("Perdida1", CLAVE, "Ana", SERVICIO, { fetch: f as never })).toEqual({ ok: true, n: 1 });
    expect(sala.size).toBe(1);
  });

  it.each([["no contesta", nunca], ["contesta a medias", () => aMedias()]])("si la sala %s, el sondeo lo dice a los 8 s, vuelve a preguntar solo, y al contestar sigue", async (_que, contesta) => {
    let cuelga = true;
    const f = vi.fn((..._a: unknown[]) => (cuelga ? contesta() : Promise.resolve(respuesta({ hay: 0, estado: "cerrada", ronda: null, ns: [], nombres: [] }))));
    const alReconectando = vi.fn(), alReconecto = vi.fn(), alCierre = vi.fn(), alVencida = vi.fn();
    const s = seguirVivo(SALA, CLAVE, SERVICIO, { alNombre: vi.fn(), alReconectando, alReconecto, alCierre, alVencida }, { fetch: f as never });
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_SALA_MS);
    expect(alReconectando).toHaveBeenCalledWith(1);
    expect(f).toHaveBeenCalledTimes(1);
    cuelga = false;
    await vi.advanceTimersByTimeAsync(SONDEO_PARTICIPANTE_MS);
    expect(f).toHaveBeenCalledTimes(2);
    expect(alReconecto).toHaveBeenCalledTimes(1);
    expect(alCierre).toHaveBeenCalledTimes(1);
    expect(alVencida, "una red colgada no dice que la sala se cerró").not.toHaveBeenCalled();
    s.parar();
  });

  it("con todo contestando a tiempo no queda ningún reloj de más", async () => {
    const f = vi.fn(async () => respuesta({ n: 3 }, 201));
    await anotarseEnSala(SALA, CLAVE, "Ana", SERVICIO, { fetch: f as never });
    expect(vi.getTimerCount()).toBe(0);
  });
});
