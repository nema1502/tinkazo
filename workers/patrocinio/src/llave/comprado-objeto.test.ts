/**
 * Lo que se atiende con la llave (`GET /v1/llave/comprado`) en el objeto entero, como en la red principal: el aviso de la bolsa
 * (#570) sale cuando unir puede salir de verdad, y eso lo arma el objeto (`Patrocinio.llave`), no la prueba. Sin Cloudflare: el
 * módulo `cloudflare:workers` se reemplaza por una clase vacía, el SQLite es el de prueba y el `fetch` es uno de mentira que anota
 * cada pedido al proveedor de cuentas, para ver que preguntar lo que se atiende no le pide nada.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AHORA_DE_PRUEBA } from "../armar-pago";
import { sqlDePrueba } from "../sqlite-prueba";
import { AJUSTES_LLAVE } from "./topes-llave";
import type { PedidoLlave } from "./index-llave";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

// El desplegador de la red principal está escrito en el código y su maestra no está acá: para ver la llave prendida, la
// prueba le pone uno.
const fila = vi.hoisted(() => ({ desplegadorPrincipal: null as string | null }));
vi.mock("./redes", async (importOriginal) => {
  const o = await importOriginal<typeof import("./redes")>();
  return { ...o, desplegadorDe: (red: "testnet" | "mainnet", v?: string | null) => (red === "mainnet" && fila.desplegadorPrincipal !== null ? fila.desplegadorPrincipal : o.desplegadorDe(red, v)) };
});

const { Patrocinio } = await import("../index");

const T0 = AHORA_DE_PRUEBA * 1000;

/** Cada pedido que sale del objeto: al proveedor de cuentas o a la red. */
const pedidosAfuera: string[] = [];

async function fetchDeMentira(url: string | URL, init?: RequestInit): Promise<Response> {
  const u = new URL(String(url));
  pedidosAfuera.push(`${u.hostname}${u.pathname}`);
  const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
  if (u.hostname === "server.api.pollar.xyz") return json({ code: "DOWN", success: false }, 503);
  const pedido = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
  const respuestas: Record<string, unknown> = { getLedgerEntries: { entries: null } };
  return json({ jsonrpc: "2.0", id: 1, result: respuestas[pedido.method ?? ""] ?? { status: "NOT_FOUND" } });
}

const SORTEADORA = Keypair.random();
const DESPLEGADOR = Keypair.random();
/** El portero de la red principal con las altas, los cupones, los cobros y el proveedor de cuentas. */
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
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => null,
      setAlarm: async () => {},
    },
  };
  const e: Record<string, unknown> = { ...env };
  const objeto = new Patrocinio(ctx as never, e as never);
  e.PATROCINIO = { idFromName: (nombre: string) => nombre, get: () => objeto };
  const pedido: PedidoLlave<"comprado"> = { ruta: "comprado", pedido: {} as never, sesion: null, anfitrion: "tinkazo.app", ip: "190.129.10.20" };
  const comprado = () => objeto.llave(pedido);
  const ajustar = (clave: string, valor: string) => sql.exec("INSERT OR REPLACE INTO ajustes (clave, valor, cambiado) VALUES (?, ?, ?)", clave, valor, T0);
  return { objeto, comprado, ajustar };
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchDeMentira);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
  fila.desplegadorPrincipal = DESPLEGADOR.publicKey();
  pedidosAfuera.length = 0;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  fila.desplegadorPrincipal = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("lo que se atiende con la llave, en el objeto entero", () => {
  it("con el proveedor configurado y la columna del pagador, dice bolsa", async () => {
    const m = montar({ ...BASE, ...LLAVE });
    const r = await m.comprado();
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ bolsa: true });
  });

  it("sin el proveedor configurado, no dice bolsa", async () => {
    const { POLLAR_SECRETO: _secreto, ...sinProveedor } = BASE;
    const m = montar({ ...sinProveedor, ...LLAVE });
    const r = await m.comprado();
    expect(r.estado).toBe(200);
    expect(r.cuerpo).not.toHaveProperty("bolsa");
  });

  it("con las uniones en pausa, no dice bolsa", async () => {
    const m = montar({ ...BASE, ...LLAVE });
    await m.comprado();
    m.ajustar(AJUSTES_LLAVE.union, "1");
    const r = await m.comprado();
    expect(r.estado).toBe(200);
    expect(r.cuerpo).not.toHaveProperty("bolsa");
  });

  it("preguntar lo que se atiende no le pide nada al proveedor de cuentas", async () => {
    const m = montar({ ...BASE, ...LLAVE });
    for (let i = 0; i < 3; i++) expect((await m.comprado()).cuerpo).toMatchObject({ bolsa: true });
    expect(pedidosAfuera.filter((p) => p.startsWith("server.api.pollar.xyz"))).toEqual([]);
  });
});
