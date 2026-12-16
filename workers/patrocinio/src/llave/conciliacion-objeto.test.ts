/**
 * El conciliador de fondo en el objeto entero, sin Cloudflare: el módulo `cloudflare:workers` se reemplaza por una clase vacía,
 * el SQLite es el de prueba, el reloj es el de la prueba y el `fetch` es uno de mentira que hace del proveedor de cuentas y del
 * RPC. Con la llave prendida, un regalo que sale sin poder leer la ficha pide la alarma, y la alarma lo concilia. Con la llave
 * apagada, nada de esto: ni ficha, ni alarma, ni cuenta.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AHORA_DE_PRUEBA } from "../armar-pago";
import { Portero } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import { PASO_CONCILIADOR_MS, REINTENTO_CONCILIADOR_MAX_MS, REINTENTO_CONCILIADOR_MS } from "./conciliacion";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

// El desplegador de la red principal está escrito en el código y su maestra no está acá: para ver la llave prendida, la
// prueba le pone uno con su semilla.
const fila = vi.hoisted(() => ({ desplegadorPrincipal: null as string | null }));
vi.mock("./redes", async (importOriginal) => {
  const o = await importOriginal<typeof import("./redes")>();
  return { ...o, desplegadorDe: (red: "testnet" | "mainnet", v?: string | null) => (red === "mainnet" && fila.desplegadorPrincipal !== null ? fila.desplegadorPrincipal : o.desplegadorDe(red, v)) };
});

const { Patrocinio } = await import("../index");

const T0 = AHORA_DE_PRUEBA * 1000;
const tokenDe = (usuario: string) => `tok_${usuario}_${"x".repeat(24)}`;

// ---------- el mundo de mentira ----------

/** Las personas que conoce el proveedor de cuentas: su id y su billetera (va en la sesión, así su cuenta no se pide a `users`). */
const personas = new Map<string, string>();
/** Cada pedido al proveedor de cuentas, por ruta. */
const pedidosPollar: string[] = [];
const proveedor: { fichasCaidas: boolean; fichasEsperan: Promise<void> | null } = { fichasCaidas: false, fichasEsperan: null };

async function fetchDeMentira(url: string | URL, init?: RequestInit): Promise<Response> {
  const u = new URL(String(url));
  const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
  if (u.hostname === "server.api.pollar.xyz") {
    pedidosPollar.push(u.pathname);
    if (u.pathname === "/v3/tokens/verify") {
      const token = String((JSON.parse(String(init?.body)) as { token: string }).token);
      const usuario = [...personas.keys()].find((p) => tokenDe(p) === token);
      if (!usuario) return json({ code: "SDK_AUTH_INVALID_TOKEN", success: false }, 401);
      const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
      const content = { userId: usuario, applicationId: "app_x", expiresAt, network: "mainnet", wallet: { publicKey: personas.get(usuario) }, authProvider: "google" };
      return json({ code: "SERVER_TOKEN_VERIFIED", success: true, content });
    }
    if (u.pathname === "/v3/users") {
      if (proveedor.fichasEsperan) await proveedor.fichasEsperan;
      if (proveedor.fichasCaidas) return json({ code: "DOWN", success: false }, 503);
      const q = u.searchParams.get("q") ?? "";
      const cuenta = personas.get(q);
      const items = cuenta ? [{ id: q, email: `${q}@correo.test`, wallets: [{ network: "STELLAR", public_key: cuenta }] }] : [];
      return json({ code: "SERVER_SDK_USERS_LIST", success: true, content: { items } });
    }
    if (u.pathname === "/v3/billing/credits") return json({ code: "SERVER_BILLING_CREDITS", success: true, content: { available: 100_000, movements: [] } });
    return json({ code: "SERVER_TREASURY_SPONSORSHIP", success: true, content: { sponsor_trustlines: false } });
  }
  const pedido = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
  const respuestas: Record<string, unknown> = { getLedgerEntries: { entries: null } };
  return json({ jsonrpc: "2.0", id: 1, result: respuestas[pedido.method ?? ""] ?? { status: "NOT_FOUND" } });
}

const SORTEADORA = Keypair.random();
/** El desplegador de la red principal y su maestra. */
const DESPLEGADOR = Keypair.random();
/** El portero de la red principal con las altas y todo lo que pide la llave. */
const BASE = {
  RED: "mainnet",
  ALTAS: "1",
  POLLAR_APP_ID: "app_x",
  POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000",
  CUENTA_PATROCINADORA: Keypair.random().publicKey(),
  CLAVE_PATROCINADOR: Keypair.random().secret(),
  CUENTA_COBROS: Keypair.random().publicKey(),
  ADMIN_TOKEN: "o".repeat(40),
  CUPON_SECRETO: "u".repeat(32),
};
const LLAVE = {
  LLAVE: "1",
  LLAVE_MAINNET: "1",
  GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  LLAVE_RP_ID: "tinkazo.app",
  LLAVE_ORIGENES: "https://tinkazo.app",
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "k".repeat(32),
  CLAVE_DESPLEGADOR: DESPLEGADOR.secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
};

function montar(env: Record<string, unknown>) {
  const sql = sqlDePrueba();
  let alarma: number | null = null;
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => alarma,
      setAlarm: async (ms: number) => {
        alarma = ms;
      },
    },
  };
  const e: Record<string, unknown> = { ...env };
  const objeto = new Patrocinio(ctx as never, e as never);
  e.PATROCINIO = { idFromName: (nombre: string) => nombre, get: () => objeto };
  const persona = (usuario: string) => {
    personas.set(usuario, Keypair.random().publicKey());
    return tokenDe(usuario);
  };
  const gratis = (token: string) => objeto.alta("gratis", { token, ip: "190.129.10.20", cuerpo: {} });
  /** La alarma como la corre Cloudflare: la que está puesta se consume y corre. */
  const disparar = async () => {
    alarma = null;
    await objeto.alarm();
  };
  const pendientes = () => Number(sql.exec("SELECT valor FROM conciliacion WHERE clave = 'pendientes'").toArray()[0]?.valor ?? 0);
  const unicos = () => sql.exec("SELECT camino, quien, ref FROM regalos_unicos ORDER BY quien").toArray();
  return { sql, objeto, gratis, persona, disparar, pendientes, unicos, alarma: () => alarma };
}

/** Deja correr lo que el objeto lanzó sin esperar (la alarma que se pide al quedar un regalo pendiente). */
const vaciar = () => new Promise<void>((listo) => setTimeout(listo, 0));
const fichasPedidas = () => pedidosPollar.filter((p) => p === "/v3/users").length;

beforeEach(() => {
  vi.stubGlobal("fetch", fetchDeMentira);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
  personas.clear();
  pedidosPollar.length = 0;
  proveedor.fichasCaidas = false;
  proveedor.fichasEsperan = null;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  fila.desplegadorPrincipal = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("el conciliador en el objeto", () => {
  it("con la llave prendida: un regalo sin ficha sale pendiente, pide la alarma, y la alarma lo concilia de a uno", async () => {
    fila.desplegadorPrincipal = DESPLEGADOR.publicKey();
    const m = montar({ ...BASE, ...LLAVE });
    const ana = m.persona("usr_ana");
    const beto = m.persona("usr_beto");
    proveedor.fichasCaidas = true;
    expect((await m.gratis(ana)).cuerpo).toMatchObject({ regalo: "dado" });
    // Durante la pausa, el de beto sale sin pedir la ficha.
    expect((await m.gratis(beto)).cuerpo).toMatchObject({ regalo: "dado" });
    await vaciar();
    expect(fichasPedidas()).toBe(1);
    expect(m.pendientes()).toBe(2);
    expect(m.alarma()).toBe(T0 + PASO_CONCILIADOR_MS);
    // La alarma, en la pausa: no pide y vuelve cuando el turno tenga lugar.
    proveedor.fichasCaidas = false;
    vi.setSystemTime(new Date(T0 + PASO_CONCILIADOR_MS));
    await m.disparar();
    expect(fichasPedidas()).toBe(1);
    expect(m.alarma()).toBe(T0 + 30_000);
    // Pasada la pausa, uno por vuelta.
    vi.setSystemTime(new Date(T0 + 30_000));
    await m.disparar();
    expect(m.pendientes()).toBe(1);
    expect(m.alarma()).toBe(T0 + 30_000 + PASO_CONCILIADOR_MS);
    vi.setSystemTime(new Date(T0 + 30_000 + PASO_CONCILIADOR_MS));
    await m.disparar();
    expect(m.pendientes()).toBe(0);
    expect(m.unicos()).toEqual([
      { camino: "proveedor", quien: "usr_ana", ref: "gratis:usr_ana" },
      { camino: "proveedor", quien: "usr_beto", ref: "gratis:usr_beto" },
    ]);
    // Sin pendientes, la alarma no vuelve por esto.
    expect(m.alarma()).toBeNull();
  });

  it("la alarma pide la vuelta de los sellos y los pagos antes de esperar la ficha del conciliador", async () => {
    fila.desplegadorPrincipal = DESPLEGADOR.publicKey();
    const m = montar({ ...BASE, ...LLAVE });
    proveedor.fichasCaidas = true;
    await m.gratis(m.persona("usr_ana"));
    proveedor.fichasCaidas = false;
    await vaciar();
    vi.setSystemTime(new Date(T0 + 30_000));
    // Algo quedó en el aire: los sellos piden volver. Y la ficha del conciliador queda colgada.
    vi.spyOn(Portero.prototype, "reconciliar").mockResolvedValue(true);
    let soltar: () => void = () => {};
    proveedor.fichasEsperan = new Promise<void>((ok) => {
      soltar = ok;
    });
    const vuelta = m.disparar();
    for (let i = 0; i < 200 && m.alarma() === null; i++) await new Promise((ok) => setTimeout(ok, 1));
    // Con la ficha todavía en vuelo, la alarma de lo que quedó en el aire ya está pedida (a los 20 segundos de siempre).
    expect(fichasPedidas()).toBe(2);
    expect(m.alarma()).toBe(T0 + 30_000 + 20_000);
    soltar();
    await vuelta;
    expect(m.pendientes()).toBe(0);
    expect(m.alarma()).toBe(T0 + 30_000 + 20_000);
  });

  it("un objeto que arranca con pendientes (de la llave apagada) pide la alarma y los concilia", async () => {
    const apagada = montar(BASE);
    await apagada.gratis(apagada.persona("usr_ana"));
    fila.desplegadorPrincipal = DESPLEGADOR.publicKey();
    // El mismo SQLite, ahora con la llave prendida: al arrancar, la cuenta lo encuentra y pide la alarma.
    let alarma: number | null = null;
    const ctx = {
      storage: {
        sql: { exec: (consulta: string, ...enlaces: unknown[]) => apagada.sql.exec(consulta, ...enlaces) },
        transactionSync: <T>(fn: () => T): T => apagada.sql.transaccion(fn),
        getAlarm: async () => alarma,
        setAlarm: async (ms: number) => {
          alarma = ms;
        },
      },
    };
    const prendida = new Patrocinio(ctx as never, { ...BASE, ...LLAVE } as never);
    await prendida.administrar("estado");
    expect(alarma).toBe(T0 + PASO_CONCILIADOR_MS);
    vi.setSystemTime(new Date(T0 + PASO_CONCILIADOR_MS));
    alarma = null;
    await prendida.alarm();
    expect(apagada.unicos()).toEqual([{ camino: "proveedor", quien: "usr_ana", ref: "gratis:usr_ana" }]);
    expect(alarma).toBeNull();
  });

  it("un objeto que arranca sin poder leer la cuenta supone que hay pendientes: vuelve a mirar cada vez más espaciado, con tope", async () => {
    const apagada = montar(BASE);
    await apagada.gratis(apagada.persona("usr_ana"));
    fila.desplegadorPrincipal = DESPLEGADOR.publicKey();
    // El mismo SQLite con la llave prendida, pero la cuenta de los pendientes no se puede leer.
    let cuentaCaida = true;
    let alarma: number | null = null;
    const ctx = {
      storage: {
        sql: {
          exec: (consulta: string, ...enlaces: unknown[]) => {
            if (cuentaCaida && /FROM conciliacion/.test(consulta)) throw new Error("SQLITE_BUSY: database is locked");
            return apagada.sql.exec(consulta, ...enlaces);
          },
        },
        transactionSync: <T>(fn: () => T): T => apagada.sql.transaccion(fn),
        getAlarm: async () => alarma,
        setAlarm: async (ms: number) => {
          alarma = ms;
        },
      },
    };
    const prendida = new Patrocinio(ctx as never, { ...BASE, ...LLAVE } as never);
    await prendida.administrar("estado");
    expect(alarma).toBe(T0 + REINTENTO_CONCILIADOR_MS);
    // Cada alarma con la cuenta todavía caída vuelve a mirar el doble de lejos, hasta el tope.
    let ahora = T0 + REINTENTO_CONCILIADOR_MS;
    const esperas: number[] = [];
    for (let i = 0; i < 7; i++) {
      vi.setSystemTime(new Date(ahora));
      alarma = null;
      await prendida.alarm();
      expect(alarma, `vuelta ${i}`).not.toBeNull();
      esperas.push(Number(alarma) - ahora);
      ahora = Number(alarma);
    }
    const r = REINTENTO_CONCILIADOR_MS;
    expect(esperas).toEqual([2 * r, 4 * r, 8 * r, 16 * r, REINTENTO_CONCILIADOR_MAX_MS, REINTENTO_CONCILIADOR_MAX_MS, REINTENTO_CONCILIADOR_MAX_MS]);
    // La base vuelve: la alarma lo concilia y ya no vuelve por esto.
    cuentaCaida = false;
    vi.setSystemTime(new Date(ahora));
    alarma = null;
    await prendida.alarm();
    expect(apagada.unicos()).toEqual([{ camino: "proveedor", quien: "usr_ana", ref: "gratis:usr_ana" }]);
    expect(alarma).toBeNull();
  });

  it("con la cuenta cayéndose y alarmas ajenas cada 20 segundos, las fallas suben solo cuando llega la hora del conciliador", async () => {
    const apagada = montar(BASE);
    await apagada.gratis(apagada.persona("usr_ana"));
    fila.desplegadorPrincipal = DESPLEGADOR.publicKey();
    let cuentaCaida = true;
    let alarma: number | null = null;
    const ctx = {
      storage: {
        sql: {
          exec: (consulta: string, ...enlaces: unknown[]) => {
            if (cuentaCaida && /FROM conciliacion/.test(consulta)) throw new Error("SQLITE_BUSY: database is locked");
            return apagada.sql.exec(consulta, ...enlaces);
          },
        },
        transactionSync: <T>(fn: () => T): T => apagada.sql.transaccion(fn),
        getAlarm: async () => alarma,
        setAlarm: async (ms: number) => {
          alarma = ms;
        },
      },
    };
    const prendida = new Patrocinio(ctx as never, { ...BASE, ...LLAVE } as never);
    await prendida.administrar("estado");
    const r = REINTENTO_CONCILIADOR_MS;
    expect(alarma).toBe(T0 + r);
    // Algo de los sellos sigue en el aire: la alarma despierta cada 20 segundos por eso.
    vi.spyOn(Portero.prototype, "reconciliar").mockResolvedValue(true);
    const fallasEnLaAlarma = () => vi.mocked(console.error).mock.calls.filter(([l]) => String(l).includes('"donde":"alarma-conciliar"')).length;
    // Las horas propias del conciliador: al minuto, 2 minutos después y 4 minutos después de esa (las fallas 2, 3 y 4).
    const propias = [T0 + r, T0 + 3 * r, T0 + 7 * r];
    for (let ahora = T0 + 20_000; ahora < T0 + 15 * r; ahora += 20_000) {
      vi.setSystemTime(new Date(ahora));
      alarma = null;
      await prendida.alarm();
      // La de los sellos, a los 20 segundos, manda: el conciliador nunca la atrasa.
      expect(alarma, `a los ${(ahora - T0) / 1000} s`).toBe(ahora + 20_000);
      expect(fallasEnLaAlarma(), `a los ${(ahora - T0) / 1000} s`).toBe(propias.filter((t) => t <= ahora).length);
    }
    // Sin nada en el aire, la próxima es la del conciliador, a los 15 minutos (la falla 5: 16 minutos después, no el tope).
    vi.mocked(Portero.prototype.reconciliar).mockResolvedValue(false);
    vi.setSystemTime(new Date(T0 + 15 * r));
    alarma = null;
    await prendida.alarm();
    expect(fallasEnLaAlarma()).toBe(4);
    expect(alarma).toBe(T0 + 15 * r + 16 * r);
  });

  it("si pedir la alarma del conciliador falla, el próximo pedido que pasa por el objeto la vuelve a pedir", async () => {
    const apagada = montar(BASE);
    await apagada.gratis(apagada.persona("usr_ana"));
    fila.desplegadorPrincipal = DESPLEGADOR.publicKey();
    let alarmaCaida = true;
    let alarma: number | null = null;
    const ctx = {
      storage: {
        sql: { exec: (consulta: string, ...enlaces: unknown[]) => apagada.sql.exec(consulta, ...enlaces) },
        transactionSync: <T>(fn: () => T): T => apagada.sql.transaccion(fn),
        getAlarm: async () => alarma,
        setAlarm: async (ms: number) => {
          if (alarmaCaida) throw new Error("alarma-caida");
          alarma = ms;
        },
      },
    };
    const prendida = new Patrocinio(ctx as never, { ...BASE, ...LLAVE } as never);
    // Al arrancar encuentra el pendiente, pero la alarma no se puede pedir: el objeto sigue y lo anota.
    expect((await prendida.administrar("estado")).estado).toBe(200);
    expect(alarma).toBeNull();
    // Mientras siga fallando, cada pedido lo vuelve a intentar.
    vi.setSystemTime(new Date(T0 + 1_000));
    expect((await prendida.administrar("estado")).estado).toBe(200);
    expect(alarma).toBeNull();
    alarmaCaida = false;
    vi.setSystemTime(new Date(T0 + 2_000));
    await prendida.administrar("estado");
    expect(alarma).toBe(T0 + 2_000 + PASO_CONCILIADOR_MS);
    // Ya pedida, el pedido siguiente no la mueve.
    vi.setSystemTime(new Date(T0 + 3_000));
    await prendida.administrar("estado");
    expect(alarma).toBe(T0 + 2_000 + PASO_CONCILIADOR_MS);
    vi.setSystemTime(new Date(T0 + 2_000 + PASO_CONCILIADOR_MS));
    alarma = null;
    await prendida.alarm();
    expect(apagada.unicos()).toEqual([{ camino: "proveedor", quien: "usr_ana", ref: "gratis:usr_ana" }]);
  });

  it("con la llave apagada, el regalo es el de siempre: sin ficha, sin alarma y sin cuenta de pendientes", async () => {
    const m = montar(BASE);
    expect((await m.gratis(m.persona("usr_ana"))).cuerpo).toMatchObject({ regalo: "dado" });
    await vaciar();
    expect(fichasPedidas()).toBe(0);
    expect(m.alarma()).toBeNull();
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM conciliacion").toArray()).toEqual([{ n: 0 }]);
    await m.disparar();
    expect(fichasPedidas()).toBe(0);
    expect(m.unicos()).toEqual([]);
    expect(m.alarma()).toBeNull();
  });
});
