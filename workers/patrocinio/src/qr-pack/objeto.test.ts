/**
 * La venta con QR en el Worker y el objeto enteros, sin Cloudflare: la puerta, la sesión de verdad, la alarma, el estado, el exporte y que sin
 * las variables no exista nada. El reloj es el de la fecha y el `fetch` lleva cada pedido a su servicio de mentira.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearAutenticador } from "../../../../scripts/lib/autenticador-de-programa.mjs";
import { desafioPara, resumenDelPago } from "../../../../src/cuenta-para-pagar/autorizacion";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import { emitirSesion } from "../llave/sesion";
import { sqlDePrueba } from "../sqlite-prueba";
import { ProveedorFalso } from "./falso";
import { ENV_DEPOSITO, ENV_PACKS, MIN, PACKS_DE_PRUEBA, personaDe } from "./montaje-prueba";
import { MundoPolygon, SERVIDORES } from "./mundo-polygon";
import { COBROS } from "./redes-cobro";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
const fila = vi.hoisted(() => ({ desplegador: null as string | null }));
// El desplegador de la red principal está escrito en el código y su semilla no está acá.
vi.mock("../llave/redes", async (orig) => {
  const o = await orig<typeof import("../llave/redes")>();
  return { ...o, desplegadorDe: (red: "testnet" | "mainnet", v?: string | null) => (red === "mainnet" && fila.desplegador !== null ? fila.desplegador : o.desplegadorDe(red, v)) };
});
// De Stellar se lee solo el saldo de la cuenta que paga las comisiones.
vi.mock("../red", async (orig) => {
  const o = await orig<typeof import("../red")>();
  return { ...o, RpcRed: class extends o.RpcRed { override leerCuenta = async () => ({ balance: 2_000n * 10_000_000n }) as never; } };
});

const { default: trabajador, Patrocinio } = await import("../index");

const T0 = Date.UTC(2027, 0, 5, 15, 0, 0);
const BASE = "https://pm.tinkazo.app";
const CUPONES = "q".repeat(40);
const ADMIN = "o".repeat(40);
const ANA = personaDe("ana");
const SESION_SECRETO = "s".repeat(32);
const LLAVES_DE_PRUEBA = { desplegador: Keypair.random(), sorteadora: Keypair.random() };
const COMUN = {
  RED: "mainnet",
  ALTAS: "1",
  ALTAS_PAGO: "1",
  EVENTO_CUENTA_UNO: "1",
  PRECIOS: "sorteo:0.49:1:365",
  POLLAR_APP_ID: "app_inventada",
  POLLAR_SECRETO: "la-llave-de-las-altas-0000",
  LLAVE: "1",
  LLAVE_MAINNET: "1",
  GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  LLAVE_RP_ID: "tinkazo.app",
  LLAVE_ORIGENES: "https://tinkazo.app",
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  CLAVE_SELLADORAS: Keypair.random().secret(),
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: LLAVES_DE_PRUEBA.sorteadora.publicKey(),
  CLAVE_SORTEADORA: LLAVES_DE_PRUEBA.sorteadora.secret(),
  CUENTA_PATROCINADORA: Keypair.random().publicKey(),
  CLAVE_PATROCINADOR: Keypair.random().secret(),
  CUENTA_COBROS: Keypair.random().publicKey(),
  CLAVE_DESPLEGADOR: LLAVES_DE_PRUEBA.desplegador.secret(),
  SESION_SECRETO,
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "e".repeat(32),
  ADMIN_TOKEN: ADMIN,
  CUPONES_TOKEN: CUPONES,
  CUPON_SECRETO: "c".repeat(32),
};

function mundo(variables: Record<string, string>) {
  const proveedor = new ProveedorFalso(() => Date.now());
  const red = new MundoPolygon(() => Date.now());
  const base = new MundoPolygon(() => Date.now(), Date.now(), COBROS.base);
  const llavesDeCreditos: Array<string | null> = [];
  vi.stubGlobal("fetch", async (u: string | URL, i?: RequestInit) => {
    const url = new URL(String(u));
    if (SERVIDORES.includes(String(u))) return red.fetch(String(u), i);
    if (COBROS.base.rpc.includes(String(u))) return base.fetch(String(u), i);
    if (url.origin === "https://puente.tinkazo.app") return new Response('{"cobrar":true}');
    if (url.origin !== "https://server.api.pollar.xyz") return new Response("{}", { status: 404 });
    if (url.pathname.startsWith("/v3/ramps")) return proveedor.fetch(url.href, i);
    llavesDeCreditos.push(new Headers(i?.headers).get("x-pollar-api-key"));
    return new Response(JSON.stringify({ code: "SERVER_BILLING_CREDITS", success: true, content: { billingModel: "PREPAID", available: 50_000, movements: [] } }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  const sql = sqlDePrueba();
  let alarma: number | null = null;
  const storage = {
    sql: { exec: (q: string, ...e: unknown[]) => sql.exec(q, ...e) },
    transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
    getAlarm: async () => alarma,
    setAlarm: async (ms: number) => void (alarma = ms),
  };
  const env: Record<string, unknown> = { ...COMUN, ...variables };
  const objeto = new Patrocinio({ storage } as never, env as never);
  env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  const pedir = async (ruta: string, o: { metodo?: string; cuerpo?: unknown; auth?: string } = {}) => {
    const r = await trabajador.fetch(
      new Request(`${BASE}${ruta}`, { method: o.metodo ?? "GET", headers: { Origin: "https://tinkazo.app", ...(o.auth ? { Authorization: `Bearer ${o.auth}` } : {}) }, ...(o.cuerpo ? { body: JSON.stringify(o.cuerpo) } : {}) }),
      env as never,
    );
    return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
  };
  /** Hace sonar la alarma cada vez que toca, hasta `hasta`. */
  const correr = async (hasta: number) => {
    for (let i = 0; i < 200 && alarma !== null && alarma <= hasta; i++) {
      vi.setSystemTime(Math.max(alarma, Date.now() + 1));
      await objeto.alarm();
    }
    vi.setSystemTime(hasta);
  };
  /** Ana entró y preparó su celular. */
  const ana = async () => {
    await pedir("/v1/alta/precios");
    const aparato = crearAutenticador({ rpId: "tinkazo.app", origen: "https://tinkazo.app" });
    const { credentialId, publicKey } = aparato.registrar({ desafio: new Uint8Array(32) });
    sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, NULL, ?, ?)", ANA, Date.now(), Date.now());
    sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, etiqueta, creada, actualizada) VALUES (?, 'CANA', ?, ?, 'tinkazo.app', 'activa', 'celular', ?, ?)", credentialId, ANA, publicKey, Date.now(), Date.now());
    const { sesion } = await emitirSesion(ANA, Date.now(), SESION_SECRETO);
    const huella = (p: PorFirmar) => {
      const f = aparato.firmar({ desafio: desafioPara(p.cuenta, resumenDelPago(p), p.red) });
      return { orden: p.orden, monto: p.monto, credencial: f.credentialId, authenticatorData: f.authenticatorData, clientDataJSON: f.clientDataJSON, firma: Buffer.from(f.firma64).toString("base64url") };
    };
    return { auth: sesion, huella };
  };
  const tablas = () => sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE 'packs%' OR name IN ('qr_compras','qr_cuentas'))").toArray();
  return { proveedor, red, base, pedir, correr, tablas, ana, llavesDeCreditos };
}

const CON_PACKS = { PACKS: PACKS_DE_PRUEBA, ...ENV_PACKS };
const errores = () => (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]));

beforeEach(() => {
  fila.desplegador = LLAVES_DE_PRUEBA.desplegador.publicKey();
  vi.useFakeTimers({ toFake: ["Date"], now: T0 });
  for (const m of ["log", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => {
  fila.desplegador = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("la venta con QR en el objeto", () => {
  it("de la lista de precios al pack dado con la página cerrada", async () => {
    const m = mundo(CON_PACKS);
    const { auth, huella } = await m.ana();
    const lista = (await m.pedir("/v1/alta/precios", { auth })).cuerpo;
    expect(lista).toMatchObject({ qr: { abierto: true }, tuyos: [] });
    expect((lista.packs as object[])[1]).toMatchObject({ id: "eventos10", usdc: "4.49", bs: "50" });
    const p = (await m.pedir("/v1/packs/qr/preparar", { metodo: "POST", cuerpo: { producto: "eventos10" }, auth })).cuerpo as unknown as PorFirmar;
    expect(p).toMatchObject({ estado: "firmar", que: "pago", destino: CAJA });
    expect((await m.pedir("/v1/packs/qr/firmar", { metodo: "POST", cuerpo: huella(p), auth })).cuerpo).toMatchObject({ estado: "esperando", orden: p.orden });
    m.proveedor.completar();
    m.red.entrar(p.cuenta, p.monto);
    await m.correr(T0 + 5 * MIN);
    expect((await m.pedir("/v1/packs/qr/estado", { auth })).cuerpo).toMatchObject({ estado: "listo", orden: p.orden, eventos: 10 });
    expect((await m.pedir("/v1/alta/precios", { auth })).cuerpo.tuyos).toMatchObject([{ eventos: 10, sorteos: 40 }]);
    expect(Number(m.red.saldo(CAJA))).toBe(p.monto);
    const estado = (await m.pedir("/v1/patrocinio/estado", { auth: ADMIN })).cuerpo;
    expect(estado.packsConQr).toMatchObject({ vende: true, enCurso: 0, porResolver: 0, semana: "4.15973", topeSemana: "900", sinCobrar: 0, sinRecibir: 0 });
    const exporte = JSON.stringify((await m.pedir("/v1/patrocinio/exportar", { auth: ADMIN })).cuerpo);
    for (const t of ["qr_cuentas", "qr_compras", "qr_entradas", "qr_pruebas", "qr_ordenes", "qr_envios", "qr_salidas"]) expect(exporte).toContain(`"${t}"`);
    expect(exporte).not.toContain("data:image");
    expect((await m.pedir("/v1/admin/packs/quitar", { metodo: "POST", cuerpo: { orden: p.orden, ref: "dev-1" }, auth: CUPONES })).cuerpo).toEqual({ ok: true, repetido: false, devolver: "50", moneda: "BOB" });
    // Los créditos de la venta se leen con la llave de la app de compras.
    expect(m.llavesDeCreditos).toContain(ENV_PACKS.PACKS_QR_LLAVE);
  });

  it("con algo mal escrito no se abre, y el registro dice qué falta sin decir ningún valor", async () => {
    const m = mundo({ ...CON_PACKS, PACKS_QR_LLAVE: "", PACKS_QR_CUENTA_COBRO: CAJA });
    const { auth } = await m.ana();
    expect((await m.pedir("/v1/alta/precios", { auth })).cuerpo).toMatchObject({ qr: { abierto: false, motivo: "apagado" } });
    expect((await m.pedir("/v1/packs/qr/preparar", { metodo: "POST", cuerpo: { producto: "eventos10" }, auth })).estado).toBe(404);
    expect(errores().filter((e) => e.includes("faltaPacksQr"))).toEqual(['{"evento":"error-config","faltaPacksQr":["llave","cuenta-cobro"]}']);
    expect([m.proveedor.pedidos, m.tablas()]).toEqual([[], []]);
  });

  it("sin las variables no hay rutas, ni tablas, ni packs en la lista", async () => {
    const m = mundo({});
    const { auth } = await m.ana();
    for (const r of ["/v1/packs/qr/estado", "/v1/packs/cuenta"]) expect((await m.pedir(r, { auth })).estado).toBe(404);
    expect((await m.pedir("/v1/admin/packs-qr", { auth: CUPONES })).estado).toBe(404);
    expect(Object.keys((await m.pedir("/v1/alta/precios")).cuerpo)).not.toContain("packs");
    expect((await m.pedir("/v1/patrocinio/estado", { auth: ADMIN })).cuerpo.packsConQr).toBeUndefined();
    expect(m.tablas()).toEqual([]);
  });

  it("solo con los depósitos: del botón al pack, sin nada del proveedor configurado", async () => {
    const m = mundo({ ...CON_PACKS, ...ENV_DEPOSITO, PACKS_QR: "0", PACKS_QR_PRECIOS: "", PACKS_QR_LLAVE: "", PACKS_QR_AVISO_SECRETO: "", PACKS_QR_NOMBRE: "", PACKS_QR_PILOTO: "" });
    const { auth, huella } = await m.ana();
    expect((await m.pedir("/v1/alta/precios?pagar=1", { auth })).cuerpo).toMatchObject({ qr: { abierto: false, motivo: "apagado" }, formas: [{ id: "qr-bo", abierta: false }, { id: "pix" }, { id: "dolares", abierta: true }] });
    const p = (await m.pedir("/v1/packs/qr/preparar", { metodo: "POST", cuerpo: { producto: "eventos10", con: "deposito", red: "base" }, auth })).cuerpo as unknown as PorFirmar;
    expect(p).toMatchObject({ estado: "firmar", red: "base", cual: 1, monto: 4_490_000 });
    const v = (await m.pedir("/v1/packs/qr/firmar", { metodo: "POST", cuerpo: { ...huella(p), red: "base" }, auth })).cuerpo;
    expect(v).toMatchObject({ estado: "deposito", red: "base", usdc: "4.49" });
    m.base.entrar(String(v.cuenta), 4_490_000);
    await m.correr(T0 + 5 * MIN);
    expect((await m.pedir("/v1/packs/qr/estado", { auth })).cuerpo).toMatchObject({ estado: "listo", eventos: 10 });
    const estado = (await m.pedir("/v1/patrocinio/estado", { auth: ADMIN })).cuerpo.packsConQr;
    expect(estado).toMatchObject({ vende: false, deposito: { vende: true, esperan: 0, redes: [{ red: "base", abierta: true, caja: "4.49", cajaFalta: "0" }, { red: "polygon" }] } });
    expect((await m.pedir("/v1/admin/packs/quitar", { metodo: "POST", cuerpo: { orden: p.orden, ref: "dev-1" }, auth: CUPONES })).cuerpo).toEqual({ ok: true, repetido: false, devolver: "4.49", moneda: "USDC" });
    expect([m.proveedor.pedidos, errores().filter((e) => /faltaPacks|qr-pack/.test(e))]).toEqual([[], []]);
  });

  it("con la llave de paso cerrada, la lista dice los packs y que el QR no está", async () => {
    const m = mundo({ ...CON_PACKS, PACKS_QR: "0" });
    const { auth } = await m.ana();
    expect((await m.pedir("/v1/alta/precios")).cuerpo).toMatchObject({ packs: [{ id: "eventos4" }, { id: "eventos10" }, {}, {}], qr: { abierto: false, motivo: "apagado" } });
    expect((await m.pedir("/v1/packs/qr/preparar", { metodo: "POST", cuerpo: { producto: "eventos10" }, auth })).estado).toBe(503);
    expect(m.proveedor.pedidos).toEqual([]);
    expect(m.tablas()).toEqual([]);
  });
});
