import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { escucharSala, OPEN_TIMEOUT_MS, REINTENTO_MS, type Sala, SONDEO_DE_OTRA_PANTALLA_MS, SONDEO_MS } from "./cliente";

/**
 * Cuando otra compu toma la campaña con la misma cuenta, la sala deja de aceptar el token de esta pantalla: cierra el socket
 * con 4001 (o con 4401 si el token no valía al presentarse) o contesta 403 al sondeo. Quien escucha lo sabe por una respuesta
 * concreta y no deja de escuchar por una caída cualquiera. Sin respuesta nunca es una toma.
 */

const sala: Sala = { id: "AbCd1234", token: "t".repeat(22), clave: "c".repeat(22), vence: 0, servicio: "http://sala.test" };
const respuesta = (cuerpo: unknown, status = 200): Response => new Response(JSON.stringify(cuerpo), { status });

class SocketFalso {
  static ultimo: SocketFalso | null = null;
  static creados = 0;
  oyentes: Record<string, ((e: unknown) => void)[]> = {};
  constructor(public url: string) {
    SocketFalso.ultimo = this;
    SocketFalso.creados++;
  }
  addEventListener(t: string, f: (e: unknown) => void): void {
    (this.oyentes[t] ??= []).push(f);
  }
  send(): void {}
  /** Como el navegador: cerrar un socket a medio abrir avisa después, con un error y un cierre 1006. */
  close(): void {
    void Promise.resolve().then(() => {
      this.emitir("error");
      this.emitir("close", { code: 1006 });
    });
  }
  emitir(t: string, e: unknown = {}): void {
    for (const f of this.oyentes[t] ?? []) f(e);
  }
}
const socket = (u: string): WebSocket => new SocketFalso(u) as unknown as WebSocket;

beforeEach(() => {
  vi.useFakeTimers();
  SocketFalso.ultimo = null;
  SocketFalso.creados = 0;
});
afterEach(() => vi.useRealTimers());

/** Los momentos de una cadena de sondeo: el primero en `desde` y los demás cada `SONDEO_MS`, antes de `hasta`. */
const cadena = (desde: number, hasta: number): number[] => Array.from({ length: Math.ceil((hasta - desde) / SONDEO_MS) }, (_, i) => desde + i * SONDEO_MS);

/** Un `fetch` que contesta cuando la prueba quiere: cada pedido queda en vuelo hasta que se lo resuelve por su número. */
function fetchEnVuelo(): { fetch: typeof fetch; contestar: (i: number, r: Response) => Promise<void>; pedidos: () => number } {
  const vuelan: ((r: Response) => void)[] = [];
  return {
    fetch: (() => new Promise<Response>((resolve) => vuelan.push(resolve))) as unknown as typeof fetch,
    contestar: async (i, r) => {
      (vuelan[i] as (r: Response) => void)(r);
      await vi.advanceTimersByTimeAsync(0);
    },
    pedidos: () => vuelan.length,
  };
}

describe("el plazo para quedar en vivo", () => {
  it("si el socket no abre, sondea y reintenta una sola vez aunque el socket viejo avise tarde", async () => {
    const alEstado = vi.fn();
    const fetch = vi.fn(async () => respuesta([]));
    const escucha = escucharSala(sala, { alNombre: vi.fn(), alEstado }, { fetch, socket });
    const first = SocketFalso.ultimo as SocketFalso;
    const close = vi.spyOn(first, "close");
    const send = vi.spyOn(first, "send");
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS - 1);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(close).toHaveBeenCalledOnce();
    expect(alEstado).toHaveBeenLastCalledWith("sondeo");
    expect(fetch).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1_000);
    first.emitir("open");
    first.emitir("message", { data: '{"t":"listo"}' });
    first.emitir("close", { code: 4000 });
    expect(send).not.toHaveBeenCalled();
    expect(alEstado).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(REINTENTO_MS - 1_000);
    expect(SocketFalso.creados).toBe(2);
    const second = SocketFalso.ultimo as SocketFalso;
    second.emitir("open");
    second.emitir("message", { data: '{"t":"listo"}' });
    await vi.advanceTimersByTimeAsync(3 * OPEN_TIMEOUT_MS);
    expect(alEstado).toHaveBeenLastCalledWith("en-vivo");
    expect(SocketFalso.creados).toBe(2);
    escucha.parar();
  });

  it("si el socket abre y la sala nunca contesta, también sondea y reintenta", async () => {
    const alEstado = vi.fn();
    const fetch = vi.fn(async () => respuesta([]));
    const escucha = escucharSala(sala, { alNombre: vi.fn(), alEstado }, { fetch, socket });
    const mudo = SocketFalso.ultimo as SocketFalso;
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS - 1);
    mudo.emitir("open");
    // El plazo vuelve a empezar al abrir: una red lenta que recién abrió no se descarta.
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS - 1);
    expect(alEstado).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(alEstado.mock.calls).toEqual([["sondeo"]]);
    expect(fetch).toHaveBeenCalledTimes(2);
    mudo.emitir("message", { data: '{"t":"listo"}' });
    expect(alEstado).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(REINTENTO_MS);
    expect(SocketFalso.creados).toBe(2);
    escucha.parar();
  });

  it("con la sala contestando a tiempo, el plazo no corta la conexión", async () => {
    const alEstado = vi.fn();
    const escucha = escucharSala(sala, { alNombre: vi.fn(), alEstado }, { fetch: async () => respuesta([]), socket });
    const sano = SocketFalso.ultimo as SocketFalso;
    sano.emitir("open");
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS - 1);
    sano.emitir("message", { data: '{"t":"listo"}' });
    await vi.advanceTimersByTimeAsync(10 * OPEN_TIMEOUT_MS);
    expect(alEstado.mock.calls).toEqual([["en-vivo"]]);
    expect(SocketFalso.creados).toBe(1);
    escucha.parar();
  });

  it("mientras el sondeo trae los nombres, los reintentos no cambian lo que dice la pantalla", async () => {
    const alEstado = vi.fn();
    const escucha = escucharSala(sala, { alNombre: vi.fn(), alEstado }, { fetch: async () => respuesta([]), socket });
    await vi.advanceTimersByTimeAsync(5 * (OPEN_TIMEOUT_MS + REINTENTO_MS));
    expect(SocketFalso.creados).toBeGreaterThan(3);
    expect(alEstado.mock.calls).toEqual([["sondeo"]]);
    escucha.parar();
  });

  it("con la red muy lenta, un sondeo que termina después del segundo plazo entrega sus nombres y no deja otra cadena de consultas", async () => {
    vi.setSystemTime(0);
    const segundoPlazo = OPEN_TIMEOUT_MS + REINTENTO_MS + OPEN_TIMEOUT_MS;
    const primera = cadena(OPEN_TIMEOUT_MS, segundoPlazo);
    const lenta = primera.at(-1) as number;
    const fin = segundoPlazo + 2 * SONDEO_MS + 1_000;
    const calls: number[] = [];
    const alNombre = vi.fn();
    const fetch = async (): Promise<Response> => {
      calls.push(Date.now());
      if (Date.now() === lenta) {
        await new Promise((resolve) => setTimeout(resolve, segundoPlazo - lenta + 1_000));
        return respuesta([{ n: 1, d: "Ana" }]);
      }
      return respuesta([]);
    };
    const escucha = escucharSala(sala, { alNombre }, { fetch, socket });
    await vi.advanceTimersByTimeAsync(fin);
    escucha.parar();
    expect.soft(calls).toEqual([0, ...primera, ...cadena(segundoPlazo, fin)]);
    expect.soft(alNombre.mock.calls).toEqual([[1, "Ana"]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("parar con un sondeo en vuelo descarta su respuesta y no vuelve a programarlo", async () => {
    const alNombre = vi.fn();
    const red = fetchEnVuelo();
    const escucha = escucharSala(sala, { alNombre }, { fetch: red.fetch, socket });
    await red.contestar(0, respuesta([]));
    (SocketFalso.ultimo as SocketFalso).emitir("close", { code: 1006 });
    expect(red.pedidos()).toBe(2);
    escucha.parar();
    await red.contestar(1, respuesta([{ n: 1, d: "tarde" }]));
    expect(alNombre).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("parar antes de abrir cancela todos los temporizadores", () => {
    const escucha = escucharSala(sala, { alNombre: vi.fn() }, { fetch: async () => respuesta([]), socket });
    escucha.parar();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si la pantalla deja de escuchar al quedar en vivo, no recibe nada más", async () => {
    const alCierreLista = vi.fn();
    const alRonda = vi.fn();
    const fetch = vi.fn(async () => respuesta([]));
    const escucha = escucharSala(sala, { alNombre: vi.fn(), alCierreLista, alRonda, alEstado: (x) => x === "en-vivo" && escucha.parar() }, { fetch, socket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("message", { data: '{"t":"listo","estado":"cerrada"}' });
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS);
    expect(alCierreLista).not.toHaveBeenCalled();
    expect(alRonda).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("una consulta en vuelo cuando cambia la conexión", () => {
  const quedarEnVivo = (): void => {
    (SocketFalso.ultimo as SocketFalso).emitir("open");
    (SocketFalso.ultimo as SocketFalso).emitir("message", { data: '{"t":"listo"}' });
  };

  it("lo que se pidió antes de quedar en vivo no vuelve a poner a quien ya salió de la lista", async () => {
    const alNombre = vi.fn();
    const red = fetchEnVuelo();
    const escucha = escucharSala(sala, { alNombre, alQuitado: vi.fn() }, { fetch: red.fetch, socket });
    quedarEnVivo();
    (SocketFalso.ultimo as SocketFalso).emitir("message", { data: '{"t":"quitado","n":1}' });
    await red.contestar(0, respuesta([{ n: 1, d: "vieja" }]));
    expect(alNombre).not.toHaveBeenCalled();
    await red.contestar(1, respuesta([{ n: 2, d: "Ana" }]));
    expect(alNombre.mock.calls).toEqual([[2, "Ana"]]);
    escucha.parar();
  });

  it.each([
    ["un 404", () => new Response(null, { status: 404 })],
    ["un 403 de token", () => respuesta({ error: "token" }, 403)],
  ])("%s de antes de quedar en vivo no cierra la sala ni la da por tomada", async (_, vieja) => {
    const alCerrada = vi.fn();
    const alTomada = vi.fn();
    const red = fetchEnVuelo();
    const escucha = escucharSala(sala, { alNombre: vi.fn(), alCerrada, alTomada }, { fetch: red.fetch, socket });
    quedarEnVivo();
    await red.contestar(0, vieja());
    expect(alCerrada).not.toHaveBeenCalled();
    expect(alTomada).not.toHaveBeenCalled();
    // La que sale al quedar en vivo sí cuenta: la sala que de verdad ya no está se sabe enseguida.
    await red.contestar(1, vieja());
    expect(alCerrada.mock.calls.length + alTomada.mock.calls.length).toBe(1);
    escucha.parar();
  });

  it("con el relevo de otra pantalla (4000) queda una sola cadena de consultas", async () => {
    const alNombre = vi.fn();
    const red = fetchEnVuelo();
    const escucha = escucharSala(sala, { alNombre }, { fetch: red.fetch, socket });
    (SocketFalso.ultimo as SocketFalso).emitir("open");
    (SocketFalso.ultimo as SocketFalso).emitir("close", { code: 4000 });
    expect(red.pedidos()).toBe(2);
    await red.contestar(0, respuesta([{ n: 1, d: "Ana" }]));
    await red.contestar(1, respuesta([{ n: 1, d: "Ana" }]));
    expect(alNombre.mock.calls).toEqual([[1, "Ana"]]);
    await vi.advanceTimersByTimeAsync(SONDEO_DE_OTRA_PANTALLA_MS);
    expect(red.pedidos()).toBe(3);
    escucha.parar();
  });

  it("con el relevo (4000) en medio de un reintento, la cadena anterior no sigue por su lado", async () => {
    const fetch = vi.fn(async () => respuesta([]));
    const escucha = escucharSala(sala, { alNombre: vi.fn() }, { fetch, socket });
    (SocketFalso.ultimo as SocketFalso).emitir("close", { code: 1006 });
    await vi.advanceTimersByTimeAsync(REINTENTO_MS);
    expect(SocketFalso.creados).toBe(2);
    (SocketFalso.ultimo as SocketFalso).emitir("open");
    (SocketFalso.ultimo as SocketFalso).emitir("close", { code: 4000 });
    const antes = fetch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3 * SONDEO_DE_OTRA_PANTALLA_MS);
    expect(fetch.mock.calls.length - antes).toBe(3);
    escucha.parar();
  });

  it("la que pidió la pantalla se repite y recién ahí termina, con la lista al día", async () => {
    const alNombre = vi.fn();
    const red = fetchEnVuelo();
    const escucha = escucharSala(sala, { alNombre }, { fetch: red.fetch, socket });
    const termino = vi.fn();
    void escucha.consultar().then(termino);
    expect(red.pedidos()).toBe(2);
    quedarEnVivo();
    await red.contestar(1, respuesta([{ n: 1, d: "vieja" }]));
    expect(alNombre).not.toHaveBeenCalled();
    expect(termino).not.toHaveBeenCalled();
    // Van la que sale al quedar en vivo y la repetida.
    expect(red.pedidos()).toBe(4);
    await red.contestar(3, respuesta([{ n: 1, d: "Ana" }]));
    expect(alNombre.mock.calls).toEqual([[1, "Ana"]]);
    expect(termino).toHaveBeenCalledOnce();
    escucha.parar();
  });

  it("la que pidió la pantalla no se repite si ya dejó de escuchar", async () => {
    const red = fetchEnVuelo();
    const escucha = escucharSala(sala, { alNombre: vi.fn() }, { fetch: red.fetch, socket });
    const termino = vi.fn();
    void escucha.consultar().then(termino);
    escucha.parar();
    await red.contestar(1, respuesta([]));
    expect(termino).toHaveBeenCalledOnce();
    expect(red.pedidos()).toBe(2);
  });
});

describe("el socket cerrado por la sala", () => {
  it.each([4001, 4401])("con el cierre %i avisa que la tomaron y no vuelve a intentar", async (codigo) => {
    const alTomada = vi.fn();
    escucharSala(sala, { alNombre: vi.fn(), alTomada }, { fetch: vi.fn().mockResolvedValue(respuesta([])), socket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("close", { code: codigo });
    expect(alTomada).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(SocketFalso.creados).toBe(1);
  });

  it("el cierre 4000 (otra pantalla de la misma sala) sigue en sondeo y no es una toma", async () => {
    const alTomada = vi.fn();
    const alEstado = vi.fn();
    escucharSala(sala, { alNombre: vi.fn(), alTomada, alEstado }, { fetch: vi.fn().mockResolvedValue(respuesta([])), socket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("close", { code: 4000 });
    await vi.advanceTimersByTimeAsync(10);
    expect(alTomada).not.toHaveBeenCalled();
    expect(alEstado).toHaveBeenLastCalledWith("sondeo");
  });

  it("una caída común (1006) sigue como siempre: sondeo y reintento", async () => {
    const alTomada = vi.fn();
    escucharSala(sala, { alNombre: vi.fn(), alTomada }, { fetch: vi.fn().mockResolvedValue(respuesta([])), socket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("close", { code: 1006 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(alTomada).not.toHaveBeenCalled();
    expect(SocketFalso.creados).toBeGreaterThan(1);
  });

  it("sin quien escuche la toma, el cierre 4401 sigue siendo una caída como antes", async () => {
    escucharSala(sala, { alNombre: vi.fn() }, { fetch: vi.fn().mockResolvedValue(respuesta([])), socket });
    const s = SocketFalso.ultimo as SocketFalso;
    s.emitir("open");
    s.emitir("close", { code: 4401 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(SocketFalso.creados).toBeGreaterThan(1);
  });
});

describe("el sondeo que la sala contesta con 403", () => {
  it("un 403 con el motivo token en los nombres avisa que la tomaron", async () => {
    const alTomada = vi.fn();
    const f = vi.fn().mockResolvedValue(respuesta({ error: "token" }, 403));
    escucharSala(sala, { alNombre: vi.fn(), alTomada }, { fetch: f, socket });
    await vi.advanceTimersByTimeAsync(10);
    expect(alTomada).toHaveBeenCalledTimes(1);
  });

  it("un 403 con el motivo token en los equipos avisa que la tomaron", async () => {
    const alTomada = vi.fn();
    const f = vi.fn(async (url: string) => (url.includes("/equipos") ? respuesta({ error: "token" }, 403) : respuesta([])));
    escucharSala(sala, { alNombre: vi.fn(), alEquipo: vi.fn(), alTomada }, { fetch: f as unknown as typeof fetch, socket });
    await vi.advanceTimersByTimeAsync(10);
    expect(alTomada).toHaveBeenCalledTimes(1);
  });

  it("otro 403 (de origen) o un 500 no son una toma", async () => {
    const alTomada = vi.fn();
    const f = vi.fn().mockResolvedValueOnce(respuesta({ error: "origen" }, 403)).mockResolvedValue(respuesta({}, 500));
    escucharSala(sala, { alNombre: vi.fn(), alTomada }, { fetch: f, socket });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(alTomada).not.toHaveBeenCalled();
  });

  it("un 403 sin cuerpo de la sala (una página del borde o un proxy) no es una toma", async () => {
    const alTomada = vi.fn();
    const html = new Response("<html><body>Acceso denegado</body></html>", { status: 403, headers: { "Content-Type": "text/html" } });
    const f = vi
      .fn()
      .mockResolvedValueOnce(html)
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValue(respuesta({}, 500));
    escucharSala(sala, { alNombre: vi.fn(), alEquipo: vi.fn(), alTomada }, { fetch: f, socket });
    // Con el socket caído la pantalla sondea cada pocos segundos: pasa por la página del borde, por el 403 vacío y por el 500.
    (SocketFalso.ultimo as SocketFalso).emitir("close", { code: 1006 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(f.mock.calls.length).toBeGreaterThan(2);
    expect(alTomada).not.toHaveBeenCalled();
  });

  it("sin respuesta (sin red) tampoco es una toma", async () => {
    const alTomada = vi.fn();
    const f = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    escucharSala(sala, { alNombre: vi.fn(), alTomada }, { fetch: f, socket });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(alTomada).not.toHaveBeenCalled();
  });

  it("sin quien escuche la toma, un 403 se calla como antes", async () => {
    const f = vi.fn().mockResolvedValue(respuesta({ error: "token" }, 403));
    escucharSala(sala, { alNombre: vi.fn() }, { fetch: f, socket });
    await vi.advanceTimersByTimeAsync(10);
    expect(f).toHaveBeenCalled();
  });
});
