/**
 * La compra con un toque en el objeto entero, sin Cloudflare: el módulo `cloudflare:workers` se reemplaza por una clase vacía, el
 * SQLite es el de prueba, el reloj es el de la prueba y el `fetch` es uno de mentira que hace de RPC, de Horizon y del proveedor de
 * cuentas. Lo que se mira es que las piezas estén conectadas: la orden que crea la venta es la que mira el pago, y la alarma de
 * siempre la acredita.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AHORA_DE_PRUEBA, armarPago } from "./armar-pago";
import { EMISOR_USDC, VIGILAR_CADA_MS } from "./cobros";
import { horizonDeCobros } from "./cobros-prueba";
import { sqlDePrueba } from "./sqlite-prueba";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

const { default: trabajador, Patrocinio } = await import("./index");

const T0 = AHORA_DE_PRUEBA * 1000;
const COBROS = Keypair.random().publicKey();
const TOKEN = `tok_usr_uno_${"x".repeat(24)}`;
const cuentaDeAna = Keypair.random();
let horizon = horizonDeCobros(COBROS);

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

/** Una cuenta con su línea de USDC y saldo de sobra. */
const linea = {
  asset_type: "credit_alphanum4",
  asset_code: "USDC",
  asset_issuer: EMISOR_USDC,
  balance: "100.0000000",
  limit: "922337203685.4775807",
  buying_liabilities: "0.0000000",
  selling_liabilities: "0.0000000",
  is_authorized: true,
};

async function fetchDeMentira(url: string | URL, init?: RequestInit): Promise<Response> {
  const u = new URL(String(url));
  if (u.hostname === "server.api.pollar.xyz") {
    if (u.pathname === "/v3/tokens/verify") {
      const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
      const content = { userId: "usr_uno", applicationId: "app_x", expiresAt, network: "mainnet", wallet: null, authProvider: "google" };
      return json({ code: "SERVER_TOKEN_VERIFIED", success: true, content });
    }
    if (u.pathname === "/v3/users") {
      const items = [{ id: "usr_uno", email: "x@example.org", wallets: [{ network: "STELLAR", public_key: cuentaDeAna.publicKey() }] }];
      return json({ code: "SERVER_SDK_USERS_LIST", success: true, content: { items } });
    }
    if (u.pathname === "/v3/billing/credits") return json({ code: "SERVER_BILLING_CREDITS", success: true, content: { available: 100_000, movements: [] } });
    return json({ code: "SERVER_TREASURY_SPONSORSHIP", success: true, content: { sponsor_trustlines: false } });
  }
  if (u.hostname === "horizon.stellar.org") {
    if (u.pathname.endsWith("/payments")) return horizon.fetch(String(url));
    return u.pathname.startsWith("/accounts/") ? json({ id: "G", balances: [linea], data: {} }) : json({}, 404);
  }
  const { method } = JSON.parse(String(init?.body)) as { method: string };
  const respuestas: Record<string, unknown> = { getLedgerEntries: { entries: null }, sendTransaction: { status: "PENDING" } };
  return json({ jsonrpc: "2.0", id: 1, result: respuestas[method] ?? { status: "NOT_FOUND" } });
}

function montar(extra: Record<string, unknown> = {}) {
  const sql = sqlDePrueba();
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => null,
      setAlarm: async () => {},
    },
  };
  const env: Record<string, unknown> = {
    RED: "mainnet",
    ALTAS: "1",
    ALTAS_PAGO: "1",
    PRECIOS: "sorteo:1:1:365",
    POLLAR_APP_ID: "app_x",
    POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000",
    CUENTA_PATROCINADORA: Keypair.random().publicKey(),
    CLAVE_PATROCINADOR: Keypair.random().secret(),
    CUENTA_COBROS: COBROS,
    ADMIN_TOKEN: "o".repeat(40),
    CUPON_SECRETO: "c".repeat(32),
    ...extra,
  };
  const objeto = new Patrocinio(ctx as never, env as never);
  env.PATROCINIO = { idFromName: (nombre: string) => nombre, get: () => objeto };
  /** Una orden de cinco, creada como la crea la venta. */
  const orden = async () => {
    const r = await objeto.pagoAlta("orden", { token: TOKEN, ip: "190.129.10.20", cuerpo: { producto: "sorteo", cantidad: 5 } });
    return (r.cuerpo as { orden: { id: string } }).orden.id;
  };
  const comprar = async (xdr: string) => {
    const headers = { Origin: "https://tinkazo.app", "Content-Type": "application/json", "CF-Connecting-IP": "190.129.10.21" };
    const cuerpo = JSON.stringify({ forma: "compra", xdr });
    const r = await trabajador.fetch(new Request("https://pm.tinkazo.app/v1/patrocinio/pago", { method: "POST", headers, body: cuerpo }), env as never);
    return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
  };
  const sorteos = () => Number(sql.exec("SELECT COALESCE(SUM(sorteos), 0) AS n FROM derechos").toArray()[0]?.n ?? 0);
  return { objeto, orden, comprar, sorteos };
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchDeMentira);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T0));
  horizon = horizonDeCobros(COBROS);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la compra con un toque en el objeto", () => {
  const sobre = (id: string, monto: string) => armarPago({ firmante: cuentaDeAna, forma: "compra", cobros: COBROS, orden: id, monto });

  it("prendida: el cupo lo dice, paga la orden que creó la venta y la alarma la acredita sola", async () => {
    const m = montar({ PAGOS_COMPRA: "1" });
    expect((await m.objeto.cupo(cuentaDeAna.publicKey())).cuerpo).toMatchObject({ pagos: { premio: false, retiro: false, compra: true } });
    const id = await m.orden();
    expect(await m.comprar(sobre(id, "4.0000000").xdr)).toMatchObject({ estado: 400, cuerpo: { razon: "monto", detalle: "orden" } });
    const t = sobre(id, "5.0000000");
    expect(await m.comprar(t.xdr)).toMatchObject({ estado: 200, cuerpo: { hash: t.hash, forma: "compra", status: "PENDING" } });
    horizon.sumar({ monto: "5.0000000", nota: `tk:o:${id}`, interna: t.hash, de: cuentaDeAna.publicKey(), ms: T0 + 5_000 });
    vi.setSystemTime(new Date(T0 + VIGILAR_CADA_MS));
    await m.objeto.alarm();
    expect(m.sorteos()).toBe(5);
    // Ya pagada, el mismo sobre otra vez no vuelve a sumar nada.
    await m.comprar(t.xdr);
    await m.objeto.alarm();
    expect(m.sorteos()).toBe(5);
  });

  it("apagada: ni el cupo ni la ruta cambian, y la orden se sigue pagando a mano", async () => {
    const m = montar();
    expect((await m.objeto.cupo(cuentaDeAna.publicKey())).cuerpo).not.toHaveProperty("pagos");
    const id = await m.orden();
    expect(await m.comprar(sobre(id, "5.0000000").xdr)).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
  });
});
