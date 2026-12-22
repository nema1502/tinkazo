import { webcrypto } from "node:crypto";
import { xdr } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime } from "../protocol/quicknet-hora";
import { CABECERA_CASO, crearPorteroFalso } from "../../scripts/lib/portero-falso.mjs";
import { RPC_DE_MENTIRA, autenticadorDePrograma, cuentaNacida, redDeMentira, type Autenticador } from "./ayuda-de-pruebas";
import { MARGEN_DEL_TOPE_DEL_DESBLOQUEO_MS, type Credenciales } from "./ceremonia";
import { aBase64url, type RutaLlave } from "./contrato-portero";
import { MAX_ENVIOS_DE_LA_MISMA, alTocarSellar, mandarSello, type DependenciasDelToque, type ListaParaSellar } from "./desbloqueo";
import { claveDe, type AlmacenLocal, type LlaveDelAparato } from "./estado";
import { leerFirma } from "./firma";
import { crearClientePortero } from "./portero-llave";
import { REDES_DE_LLAVE } from "./redes";
import { prepararSello, type SelloPreparado } from "./revision";
import type { RpDeLaLlave } from "./rp";
import { crearLlamadorRpc } from "./rpc-llave";

/**
 * El toque de Sellar con la llave. Lo primero: entre el clic y `navigator.credentials.get` no sale ningún pedido de red, y
 * `get` se llama adentro del mismo clic. Después, cada desenlace: lo único que se repite solo es la MISMA entrada firmada.
 */

const fila = REDES_DE_LLAVE.testnet;
const RP: RpDeLaLlave = { rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" };
const LISTA: ListaParaSellar = { huella: new Uint8Array(32).fill(7), cantidad: 40, ganadores: 2, meta: "Premio" };
const BASE = "http://127.0.0.1:8793";

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

/** Un `fetch` hacia el portero de mentira con un caso por pedido de cada ruta, y que anota todo. */
function porteroConGuion(guion: Partial<Record<RutaLlave, string[]>> = {}) {
  const falso = crearPorteroFalso();
  const pedidos: Array<{ ruta: string; caso: string; cuerpo: string | null }> = [];
  const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.slice("/v1/llave/".length) as RutaLlave;
    const caso = guion[ruta]?.shift() ?? "ok";
    pedidos.push({ ruta, caso, cuerpo: typeof init?.body === "string" ? init.body : null });
    if (caso === "corte") throw new TypeError("fetch failed");
    const cabeceras = new Headers(init?.headers);
    cabeceras.set("Origin", "http://localhost:4173");
    if (caso !== "ok") cabeceras.set(CABECERA_CASO, caso);
    return falso.atender(new Request(url, { method: init?.method ?? "GET", headers: cabeceras, ...(init?.body ? { body: init.body as string } : {}) }));
  }) as typeof fetch;
  return { f, pedidos };
}

interface Escenario {
  autenticador: Autenticador;
  preparado: SelloPreparado;
  red: ReturnType<typeof redDeMentira>;
}

/** Un aparato con su cuenta sembrada y la revisión previa hecha, con el reloj en `t`. */
async function escenario(t: number, opciones: { firmaMala?: boolean; falla?: { get?: string } } = {}): Promise<Escenario> {
  const autenticador = autenticadorDePrograma({ semilla: "toque", rpId: RP.rpId, origen: RP.origenes[0] as string, ...opciones });
  const nacida = cuentaNacida(fila, autenticador.llave, autenticador.credencial);
  // Un ledger por debajo del vencimiento que dice el portero de mentira (1.000.000): la firma sigue viva para él.
  const red = redDeMentira([nacida], { ultimoLedger: 900_000 });
  const cuenta: LlaveDelAparato = {
    credentialId: aBase64url(autenticador.credencial),
    publicKey: aBase64url(autenticador.llave),
    cuenta: nacida.cuenta,
    rpId: RP.rpId,
    etiqueta: "celular",
    nacimiento: { hash: nacida.hash, ledger: nacida.ledger, confianza: "plena" },
    sembrada: 1,
  };
  const r = await prepararSello({ fila, rp: RP, cuenta, rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch }), ahora: () => t });
  if (!("listo" in r)) throw new Error(`la revisión no quedó lista: ${JSON.stringify(r)}`);
  return { autenticador, preparado: r.listo, red };
}

const T0 = 1_800_000_000_000;

describe("entre el clic y el pedido del desbloqueo no sale nada", () => {
  /** Todo lo que puede salir a la red desde una página, y lo que había antes. */
  const NOMBRES = ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "navigator"] as const;
  const originales = new Map<string, PropertyDescriptor | undefined>();
  const pedidosDeRed: string[] = [];
  const global = globalThis as Record<string, unknown>;

  beforeEach(() => {
    pedidosDeRed.length = 0;
    for (const n of NOMBRES) originales.set(n, Object.getOwnPropertyDescriptor(globalThis, n));
    const poner = (nombre: string, valor: unknown) => Object.defineProperty(globalThis, nombre, { value: valor, configurable: true, writable: true });
    // El espía: fetch, XMLHttpRequest, WebSocket, EventSource y sendBeacon anotan cada pedido.
    poner("fetch", (entrada: RequestInfo | URL) => {
      pedidosDeRed.push(`fetch ${String(entrada)}`);
      return Promise.reject(new TypeError("sin red en la prueba"));
    });
    poner(
      "XMLHttpRequest",
      class {
        open(_m: string, url: string) {
          pedidosDeRed.push(`xhr ${url}`);
        }
      },
    );
    poner("WebSocket", function (url: string) {
      pedidosDeRed.push(`ws ${url}`);
    });
    poner("EventSource", function (url: string) {
      pedidosDeRed.push(`es ${url}`);
    });
    poner("navigator", {
      ...(typeof navigator === "object" ? navigator : {}),
      sendBeacon: (url: string) => {
        pedidosDeRed.push(`beacon ${url}`);
        return true;
      },
    });
  });

  afterEach(() => {
    for (const n of NOMBRES) {
      const d = originales.get(n);
      if (d) Object.defineProperty(globalThis, n, d);
      else delete global[n];
    }
  });

  it("con un clic: get se llama dentro del mismo clic y con cero pedidos de red desde el clic", async () => {
    const e = await escenario(T0);
    // Todo lo que se manda pasa por el fetch espiado: el portero y el RPC.
    const portero = porteroConGuion();
    const espiado = (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => (global.fetch as typeof fetch)(entrada, init);
    global.fetch = (entrada: RequestInfo | URL, init?: RequestInit) => {
      pedidosDeRed.push(`fetch ${String(entrada)}`);
      return String(entrada).startsWith(BASE) ? portero.f(entrada, init) : e.red.fetch(entrada, init);
    };
    const deps: DependenciasDelToque = {
      cliente: crearClientePortero({ base: BASE, fetch: espiado }),
      rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: espiado }),
      almacen: almacen(),
      ahora: () => T0 + 1000,
      subtle: webcrypto.subtle as SubtleCrypto,
      azar: webcrypto as unknown as Crypto,
    };

    let pedidosAlPedirElDesbloqueo = -1;
    let dentroDelClic = false;
    let pedidoDentroDelClic = false;
    const credenciales = {
      create: () => Promise.reject(new Error("no")),
      get: (o: CredentialRequestOptions) => {
        pedidosAlPedirElDesbloqueo = pedidosDeRed.length;
        pedidoDentroDelClic = dentroDelClic;
        return e.autenticador.get(o);
      },
    };
    // Un botón: el despacho del evento es síncrono, como el de un clic de verdad.
    const boton = new EventTarget();
    let resultado: ReturnType<typeof alTocarSellar> | null = null;
    boton.addEventListener("click", () => {
      dentroDelClic = true;
      resultado = alTocarSellar(e.preparado, LISTA, { ...deps, credenciales });
      dentroDelClic = false;
    });
    pedidosDeRed.length = 0;
    boton.dispatchEvent(new Event("click"));
    expect(pedidoDentroDelClic).toBe(true);
    expect(pedidosAlPedirElDesbloqueo).toBe(0);
    expect(pedidosDeRed).toEqual([]);
    const r = await (resultado as unknown as ReturnType<typeof alTocarSellar>);
    expect(r.tipo).toBe("enviado");
    // Después del desbloqueo sí sale el sello, al portero.
    expect(pedidosDeRed.some((p) => p.startsWith(`fetch ${BASE}/v1/llave/sellar`))).toBe(true);
    expect(e.autenticador.pedidos.map((p) => p.que)).toEqual(["get"]);
  });

  it("el espía ve cada forma de salir a la red: si el toque pidiera algo antes, se notaría", () => {
    void (global.fetch as typeof fetch)("https://x.invalid/a").catch(() => undefined);
    new (global.XMLHttpRequest as new () => { open(m: string, u: string): void })().open("GET", "https://x.invalid/b");
    (global.navigator as { sendBeacon(u: string): boolean }).sendBeacon("https://x.invalid/c");
    new (global.WebSocket as new (u: string) => unknown)("wss://x.invalid/d");
    new (global.EventSource as new (u: string) => unknown)("https://x.invalid/e");
    expect(pedidosDeRed).toEqual(["fetch https://x.invalid/a", "xhr https://x.invalid/b", "beacon https://x.invalid/c", "ws wss://x.invalid/d", "es https://x.invalid/e"]);
  });
});

describe("cada desenlace del toque", () => {
  const depsCon = (e: Escenario, guion: Partial<Record<RutaLlave, string[]>> = {}, reloj = { t: T0 + 1000 }) => {
    const portero = porteroConGuion(guion);
    const a = almacen();
    const deps: DependenciasDelToque = {
      cliente: crearClientePortero({ base: BASE, fetch: portero.f }),
      rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: e.red.fetch }),
      credenciales: e.autenticador,
      subtle: webcrypto.subtle as SubtleCrypto,
      azar: webcrypto as unknown as Crypto,
      almacen: a,
      ahora: () => reloj.t,
      dormir: async (ms) => void (reloj.t += ms),
    };
    return { deps, portero, almacen: a, reloj };
  };
  const sellares = (p: ReturnType<typeof porteroConGuion>) => p.pedidos.filter((x) => x.ruta === "sellar");

  it("bien: el portero lo manda, con la entrada firmada por este aparato", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e);
    const r = await alTocarSellar(e.preparado, LISTA, deps);
    expect(r.tipo).toBe("enviado");
    if (r.tipo !== "enviado") return;
    const cuerpo = JSON.parse(sellares(portero)[0]?.cuerpo ?? "{}") as { cuenta: string; func: string; auth: string };
    expect(cuerpo.cuenta).toBe(e.preparado.cuenta.cuenta);
    const leida = leerFirma(xdr.SorobanAuthorizationEntry.fromXdr(cuerpo.auth, "base64"));
    expect(leida.llave).toEqual(e.autenticador.llave);
    expect(leida.credencial).toEqual(e.autenticador.credencial);
    // La ronda nace al menos 90 s después del toque, y el vencimiento es el ledger leído más 60.
    expect(roundTime(r.sello.ronda)).toBeGreaterThanOrEqual((T0 + 1000) / 1000 + 90);
    expect(r.sello.vence).toBe(e.red.ultimoLedger + 60);
  });

  it("con la hora del aparato corrida, la ronda y lo que queda para mandar se cuentan con la hora de la red", async () => {
    // El aparato atrasa diez minutos: con su hora, la ronda ya habría pasado para la red.
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e);
    const r = await alTocarSellar(e.preparado, LISTA, { ...deps, correccionMs: () => 600_000 });
    expect(r.tipo).toBe("enviado");
    if (r.tipo !== "enviado") return;
    expect(roundTime(r.sello.ronda)).toBeGreaterThanOrEqual((T0 + 1000 + 600_000) / 1000 + 90);
    expect(roundTime(r.sello.ronda)).toBeLessThan((T0 + 1000 + 600_000) / 1000 + 100);
    expect(sellares(portero)).toHaveLength(1);
    // Una entrada ya firmada con la hora del aparato no se manda si para la red no queda tiempo.
    const otra = depsCon(e);
    expect((await mandarSello({ ...r.sello, ronda: r.sello.ronda - 200 }, { ...otra.deps, correccionMs: () => 600_000 })).tipo).toBe("tiempo");
    expect(sellares(otra.portero)).toHaveLength(0);
  });

  it("con la lectura del ledger vencida no pide nada: el botón vuelve a Revisando", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, {}, { t: T0 + 60_001 });
    expect(await alTocarSellar(e.preparado, LISTA, deps)).toEqual({ tipo: "revisando" });
    expect(e.autenticador.pedidos).toEqual([]);
    expect(portero.pedidos).toEqual([]);
  });

  it("no se desbloqueó (F1): nada sale de la página", async () => {
    const e = await escenario(T0, { falla: { get: "NotAllowedError" } });
    const { deps, portero } = depsCon(e);
    expect(await alTocarSellar(e.preparado, LISTA, deps)).toEqual({ tipo: "no-se-desbloqueo", codigo: "cancelada" });
    expect(portero.pedidos).toEqual([]);
  });

  it("una firma que no cierra (F5): la firma no sale de la página", async () => {
    const e = await escenario(T0, { firmaMala: true });
    const { deps, portero } = depsCon(e);
    expect(await alTocarSellar(e.preparado, LISTA, deps)).toEqual({ tipo: "no-se-comprobo", motivo: "firma-no-verifica" });
    expect(portero.pedidos).toEqual([]);
  });

  it("un desbloqueo lento que deja menos de 55 s a la ronda (F6): no se manda nada, y la próxima suma margen", async () => {
    const e = await escenario(T0);
    const reloj = { t: T0 + 1000 };
    const { deps, portero, almacen: a } = depsCon(e, {}, reloj);
    const lento = { ...e.autenticador, get: (o: CredentialRequestOptions) => ((reloj.t += 40_000), e.autenticador.get(o)) };
    expect((await alTocarSellar(e.preparado, LISTA, { ...deps, credenciales: lento })).tipo).toBe("tiempo");
    expect(portero.pedidos).toEqual([]);
    expect(a.datos.get(claveDe("testnet", "desbloqueo"))).toBe("40000");
    // La próxima ronda nace con 45 s más de margen.
    const e2 = await escenario(reloj.t);
    const r = await alTocarSellar(e2.preparado, LISTA, { ...deps, credenciales: e2.autenticador });
    expect(r.tipo).toBe("enviado");
    if (r.tipo === "enviado") expect(roundTime(r.sello.ronda)).toBeGreaterThanOrEqual(reloj.t / 1000 + 135);
  });

  it("un desbloqueo que falla o se corta después de 20 s también deja su tiempo: el próximo usa el margen lento", async () => {
    const e = await escenario(T0);
    const reloj = { t: T0 + 1000 };
    const { deps, portero, almacen: a } = depsCon(e, {}, reloj);
    const cancelaA = (ms: number): Credenciales => ({ create: () => Promise.reject(new Error("no")), get: () => ((reloj.t += ms), Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" }))) });
    // Tarda 35 s y el navegador hace cumplir su tiempo de 30 s: termina como cancelado, y su tiempo queda anotado.
    expect(await alTocarSellar(e.preparado, LISTA, { ...deps, credenciales: cancelaA(35_000) })).toEqual({ tipo: "no-se-desbloqueo", codigo: "cancelada" });
    expect(portero.pedidos).toEqual([]);
    expect(a.datos.get(claveDe("testnet", "desbloqueo"))).toBe("35000");
    // Un fallo rápido no borra lo lento.
    const e2 = await escenario(reloj.t);
    expect(await alTocarSellar(e2.preparado, LISTA, { ...deps, credenciales: cancelaA(2_000) })).toEqual({ tipo: "no-se-desbloqueo", codigo: "cancelada" });
    expect(a.datos.get(claveDe("testnet", "desbloqueo"))).toBe("35000");
    // El próximo toque usa el margen lento: la ronda a 135 s y 75 s para desbloquear.
    const e3 = await escenario(reloj.t);
    const r = await alTocarSellar(e3.preparado, LISTA, { ...deps, credenciales: e3.autenticador });
    expect(r.tipo).toBe("enviado");
    if (r.tipo === "enviado") expect(roundTime(r.sello.ronda)).toBeGreaterThanOrEqual(reloj.t / 1000 + 135);
    expect((e3.autenticador.pedidos[0]?.opciones as CredentialRequestOptions).publicKey?.timeout).toBe(75_000);
  });

  it("un desbloqueo colgado termina en el tope duro, sin pedir otra firma, y deja su tiempo", async () => {
    const e = await escenario(T0);
    vi.useFakeTimers();
    vi.setSystemTime(T0 + 1000);
    try {
      const { deps, portero, almacen: a } = depsCon(e);
      let llamadas = 0;
      const colgado: Credenciales = {
        create: () => Promise.reject(new Error("no")),
        get: () => {
          llamadas += 1;
          return new Promise<Credential | null>(() => undefined);
        },
      };
      let fin: unknown = "pendiente";
      void alTocarSellar(e.preparado, LISTA, { ...deps, ahora: () => Date.now(), credenciales: colgado }).then((r) => (fin = r));
      // Margen normal: 30 s para desbloquear, y 10 s más de tope duro.
      await vi.advanceTimersByTimeAsync(30_000 + MARGEN_DEL_TOPE_DEL_DESBLOQUEO_MS - 1);
      expect(fin).toBe("pendiente");
      await vi.advanceTimersByTimeAsync(1);
      expect(fin).toEqual({ tipo: "no-se-desbloqueo", codigo: "cancelada" });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(llamadas).toBe(1);
      expect(portero.pedidos).toEqual([]);
      expect(a.datos.get(claveDe("testnet", "desbloqueo"))).toBe("40000");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ocupado: se manda la MISMA entrada otra vez", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["ocupado", "ok"] });
    expect((await alTocarSellar(e.preparado, LISTA, deps)).tipo).toBe("enviado");
    const s = sellares(portero);
    expect(s).toHaveLength(2);
    expect(s[1]?.cuerpo).toBe(s[0]?.cuerpo);
  });

  it("después del último envío no se espera nada: el rechazo por ocupado, o el incierto, salen enseguida", async () => {
    expect(MAX_ENVIOS_DE_LA_MISMA).toBe(3);
    for (const [nombre, guion, tipo] of [
      ["ocupado en los tres", { sellar: ["ocupado", "ocupado", "ocupado"] }, "rechazado"],
      ["sin recibir en los tres", { sellar: ["interno", "interno", "interno"], sello: ["no-recibido", "no-recibido", "no-recibido"] }, "incierto"],
    ] as const) {
      const e = await escenario(T0);
      const esperas: number[] = [];
      const { deps, portero } = depsCon(e, { sellar: [...guion.sellar], ...("sello" in guion ? { sello: [...guion.sello] } : {}) });
      const r = await alTocarSellar(e.preparado, LISTA, { ...deps, dormir: async (ms) => void esperas.push(ms) });
      expect(r.tipo, nombre).toBe(tipo);
      if (tipo === "rechazado") expect(r, nombre).toMatchObject({ motivo: "ocupado" });
      expect(sellares(portero), nombre).toHaveLength(MAX_ENVIOS_DE_LA_MISMA);
      // Se espera entre un envío y el siguiente, nunca después del último.
      expect(esperas, nombre).toHaveLength(MAX_ENVIOS_DE_LA_MISMA - 1);
    }
  });

  it("un 500 en sellar: primero se pregunta por la ruta 9, y recién con no recibido se manda la MISMA entrada", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["interno", "ok"], sello: ["no-recibido"] });
    expect((await alTocarSellar(e.preparado, LISTA, deps)).tipo).toBe("enviado");
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["sellar", "sello", "sellar"]);
    const s = sellares(portero);
    expect(s[1]?.cuerpo).toBe(s[0]?.cuerpo);
  });

  it("para decir que no entró cuenta el menor de los nodos leídos: un nodo adelantado no tira una firma viva", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["interno", "ok"], sello: ["no-recibido"] });
    // Un nodo adelantado (de otra red, o equivocado) pasa el vencimiento de 1.000.000; el de la red dice 900.000.
    const ADELANTADO = "https://adelantado.example";
    const nodos = (async (url: RequestInfo | URL, init?: RequestInit) =>
      String(url) === ADELANTADO ? new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { sequence: 1_000_100 } }), { status: 200 }) : e.red.fetch(url, init)) as typeof fetch;
    const r = await alTocarSellar(e.preparado, LISTA, { ...deps, rpc: crearLlamadorRpc([ADELANTADO, RPC_DE_MENTIRA], { fetch: nodos }) });
    // La firma sigue viva para la red: se manda la MISMA entrada otra vez.
    expect(r.tipo).toBe("enviado");
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["sellar", "sello", "sellar"]);
    const s = sellares(portero);
    expect(s[1]?.cuerpo).toBe(s[0]?.cuerpo);
  });

  it("un corte al mandar y la ruta 9 dice que ya se mandó: no se manda otro", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["corte"], sello: ["enviado"] });
    expect((await alTocarSellar(e.preparado, LISTA, deps)).tipo).toBe("enviado");
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["sellar", "sello"]);
  });

  it("un corte y la ruta 9 dice sellado, ajeno o fallo: se dice eso, sin mandar otro", async () => {
    for (const [caso, tipo] of [
      ["ok", "sellado"],
      ["ajeno", "ajeno"],
      ["fallo", "rechazado"],
    ] as const) {
      const e = await escenario(T0);
      const { deps, portero } = depsCon(e, { sellar: ["red:sin-saber"], sello: [caso] });
      expect((await alTocarSellar(e.preparado, LISTA, deps)).tipo, caso).toBe(tipo);
      expect(portero.pedidos.map((p) => p.ruta), caso).toEqual(["sellar", "sello"]);
    }
  });

  it("si nada contesta, queda incierto: nunca se firma otra cosa ni se manda a ciegas", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["corte"], sello: ["corte"] });
    expect((await alTocarSellar(e.preparado, LISTA, deps)).tipo).toBe("incierto");
    expect(sellares(portero)).toHaveLength(1);
    expect(e.autenticador.pedidos).toHaveLength(1);
  });

  it("la misma lista ya se está sellando con otra firma: se sigue por esa", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["en-curso:enviado"] });
    expect(await alTocarSellar(e.preparado, LISTA, deps)).toMatchObject({ tipo: "en-curso", nonce: "77" });
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["sellar"]);
  });

  it("la entrada firmada se le da a la pantalla antes del primer envío, y si no se puede guardar no sale", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e);
    const orden: string[] = [];
    let guardada: { nonce: string; auth: string } | null = null;
    const r = await alTocarSellar(e.preparado, LISTA, {
      ...deps,
      alDesbloquear: () => orden.push("desbloqueo"),
      antesDeMandar: (s) => {
        orden.push(`guardar:${sellares(portero).length}`);
        guardada = { nonce: s.nonce, auth: s.auth };
      },
    });
    expect(orden).toEqual(["desbloqueo", "guardar:0"]);
    if (r.tipo !== "enviado") throw new Error(r.tipo);
    expect(guardada).toEqual({ nonce: r.sello.nonce, auth: r.sello.auth });
    // Con el almacén que no guarda, el toque termina sin mandar nada: el siguiente no sabría preguntar por este.
    const e2 = await escenario(T0);
    const otro = depsCon(e2);
    const sinGuardar = await alTocarSellar(e2.preparado, LISTA, {
      ...otro.deps,
      antesDeMandar: () => {
        throw new Error("lleno");
      },
    });
    expect(sinGuardar).toEqual({ tipo: "no-se-comprobo", motivo: "sin-almacen" });
    expect(sellares(otro.portero)).toHaveLength(0);
  });

  it("la intención viva de otra firma que quedó ajena no se sigue por su hash: es un sello ajeno", async () => {
    // El hash de un ajeno no es de ninguna transacción (contrato de rutas, 9-dic, paquete D): seguirlo en el RPC no
    // encontraría nada. El número del sorteo lo busca el sitio por la cuenta, la lista y la ronda.
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["en-curso:ajeno"] });
    const r = await alTocarSellar(e.preparado, LISTA, deps);
    expect(r.tipo).toBe("ajeno");
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["sellar"]);
  });

  it("lo que el portero rechaza no se repite: la salida la decide la tabla", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["ronda-cerca"] });
    expect(await alTocarSellar(e.preparado, LISTA, deps)).toMatchObject({ tipo: "rechazado", motivo: "ronda-cerca", salida: "reintentar" });
    expect(sellares(portero)).toHaveLength(1);
  });

  it("un freno de intentos seguidos al sellar trae hasta cuándo, para que la pantalla diga cuánto esperar", async () => {
    const e = await escenario(T0);
    const { deps, portero } = depsCon(e, { sellar: ["ip"] });
    const r = await alTocarSellar(e.preparado, LISTA, deps);
    expect(r).toMatchObject({ tipo: "rechazado", motivo: "ip", reintentarEn: expect.any(Number) });
    expect(sellares(portero)).toHaveLength(1);
  });

  it("un envío que pudo salir y después se pasa el tiempo de la ronda: incierto, nunca tiempo (F6)", async () => {
    // La respuesta se corta, la ruta 9 dice no recibido con la firma viva, y antes del reenvío el reloj cruza los 55 s.
    const e = await escenario(T0);
    const reloj = { t: T0 + 1000 };
    const { deps, portero } = depsCon(e, { sellar: ["corte"], sello: ["no-recibido"] }, reloj);
    const r = await alTocarSellar(e.preparado, LISTA, { ...deps, dormir: async () => void (reloj.t += 40_000) });
    expect(r.tipo).toBe("incierto");
    expect(sellares(portero)).toHaveLength(1);
    expect(e.autenticador.pedidos).toHaveLength(1);
  });

  it("la misma firma de un sello guardado, sin tiempo para la ronda: incierto; una entrada que nunca salió: tiempo", async () => {
    const e = await escenario(T0);
    const reloj = { t: T0 + 1000 };
    const { deps, portero } = depsCon(e, { sellar: ["corte"], sello: ["corte"] }, reloj);
    const r = await alTocarSellar(e.preparado, LISTA, deps);
    if (r.tipo !== "incierto") throw new Error(r.tipo);
    reloj.t = roundTime(r.sello.ronda) * 1000 - 54_000;
    expect((await mandarSello(r.sello, deps, { yaPudoSalir: true })).tipo).toBe("incierto");
    expect((await mandarSello(r.sello, deps)).tipo).toBe("tiempo");
    expect(sellares(portero)).toHaveLength(1);
  });

  it("Probar de nuevo reenvía la misma firma mientras queden 55 s, y después no", async () => {
    const e = await escenario(T0);
    const reloj = { t: T0 + 1000 };
    const { deps, portero } = depsCon(e, { sellar: ["corte"], sello: ["corte"] }, reloj);
    const r = await alTocarSellar(e.preparado, LISTA, deps);
    expect(r.tipo).toBe("incierto");
    if (r.tipo !== "incierto") return;
    expect((await mandarSello(r.sello, deps)).tipo).toBe("enviado");
    expect(sellares(portero)[1]?.cuerpo).toBe(sellares(portero)[0]?.cuerpo);
    reloj.t = roundTime(r.sello.ronda) * 1000 - 54_000;
    expect((await mandarSello(r.sello, deps)).tipo).toBe("tiempo");
    expect(sellares(portero)).toHaveLength(2);
  });
});
