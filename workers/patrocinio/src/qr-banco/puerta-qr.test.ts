/** La puerta del cobro con QR en el Worker (#775) y el módulo adentro del objeto: apagado no existe, y la firma del aviso manda. */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emitirSesion } from "../llave/sesion";
import { Personas } from "../llave/personas";
import { Cupos } from "../cupos";
import { sqlDePrueba } from "../sqlite-prueba";
import type { EnvQrBanco } from "./config-qr";
import { SECRETO_FALSO, ServicioFalso, firmar } from "./falso";
import { ENV_QR } from "./montaje-prueba";
import { CABECERA_FIRMA, firmaBuena, leerAviso } from "./puerta-qr";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

// El desplegador de la red principal está escrito en el código y su maestra no está acá: la prueba le pone uno con su semilla.
const fila = vi.hoisted(() => ({ desplegador: null as string | null }));
vi.mock("../llave/redes", async (importOriginal) => {
  const o = await importOriginal<typeof import("../llave/redes")>();
  return { ...o, desplegadorDe: (red: "testnet" | "mainnet", v?: string | null) => (red === "mainnet" && fila.desplegador !== null ? fila.desplegador : o.desplegadorDe(red, v)) };
});

const { default: Worker, Patrocinio } = await import("../index");

const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
const MIN = 60_000;
const SITIO = "https://tinkazo.app";
const CUPONES = "k".repeat(40);
const OPERAR = "o".repeat(40);
const tokenDe = (usuario: string) => `tok_${usuario}_${"x".repeat(24)}`;
const PERSONA = `v1:${"a".repeat(64)}`;
const CLAVES_DE_LA_LLAVE = { SESION_SECRETO: "s".repeat(32), PERSONA_SECRETO_V1: "p".repeat(32), CORREO_SECRETO_V1: "c".repeat(32) };
const pares = Array.from({ length: 6 }, () => Keypair.random());
const [patrocinadora, delWorker, cobros, sorteadora, desplegador, selladoras] = pares as [Keypair, Keypair, Keypair, Keypair, Keypair, Keypair];

let servicio: ServicioFalso;

async function fetchDeMentira(url: string | URL, init?: RequestInit): Promise<Response> {
  const u = new URL(String(url));
  const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
  if (u.hostname === "cobros.example.org") return servicio.fetch(String(url), init);
  if (u.hostname === "server.api.pollar.xyz") {
    if (u.pathname === "/v3/tokens/verify") {
      const token = String((JSON.parse(String(init?.body)) as { token: string }).token);
      const usuario = ["usr_ana", "usr_beto"].find((p) => tokenDe(p) === token);
      if (!usuario) return json({ code: "SDK_AUTH_INVALID_TOKEN", success: false }, 401);
      const content = { userId: usuario, applicationId: "app_x", expiresAt: new Date(Date.now() + 3_600_000).toISOString(), network: "mainnet", wallet: null, authProvider: "google" };
      return json({ code: "SERVER_TOKEN_VERIFIED", success: true, content });
    }
    if (u.pathname === "/v3/users") return json({ code: "SERVER_SDK_USERS_LIST", success: true, content: { items: [{ id: u.searchParams.get("q"), wallets: [] }] } });
    return json({ code: "SERVER_BILLING_CREDITS", success: true, content: { available: 100_000, movements: [] } });
  }
  if (u.hostname === "horizon.stellar.org") return json({ _embedded: { records: [] } });
  return json({ jsonrpc: "2.0", id: 1, result: { entries: null, status: "NOT_FOUND" } });
}

function montar(qr: EnvQrBanco = ENV_QR, extra: Record<string, unknown> = {}, sql = sqlDePrueba()) {
  let alarma: number | null = null;
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => alarma,
      setAlarm: async (ms: number) => void (alarma = ms),
    },
  };
  const env: Record<string, unknown> = {
    RED: "mainnet",
    ALTAS: "1",
    ALTAS_PAGO: "1",
    PRECIOS: "sorteo:0.50:1:365",
    POLLAR_APP_ID: "app_x",
    POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000",
    CUENTA_PATROCINADORA: patrocinadora.publicKey(),
    CLAVE_PATROCINADOR: delWorker.secret(),
    CUENTA_COBROS: cobros.publicKey(),
    ADMIN_TOKEN: OPERAR,
    CUPONES_TOKEN: CUPONES,
    CUPON_SECRETO: "u".repeat(32),
    ...qr,
    ...extra,
  };
  const objeto = new Patrocinio(ctx as never, env as never);
  env.PATROCINIO = { idFromName: () => "x", get: () => objeto };
  const pedir = async (camino: string, init: RequestInit = {}) => {
    const res = await Worker.fetch(new Request(`https://pm.tinkazo.app${camino}`, init), env as never);
    const texto = await res.text();
    return { estado: res.status, cuerpo: (texto ? JSON.parse(texto) : null) as Record<string, unknown> | null, cabeceras: res.headers };
  };
  const con = (token: string | null, mas: Record<string, string> = {}) => ({ Origin: SITIO, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...mas });
  const empezar = (token: string | null, cuerpo: unknown = { producto: "sorteo" }) => pedir("/v1/qr-banco/empezar", { method: "POST", headers: con(token), body: JSON.stringify(cuerpo) });
  const ver = (token: string | null, orden: string) => pedir(`/v1/qr-banco/estado?orden=${orden}`, { headers: con(token) });
  const avisar = (a: { cuerpo: string; firma: string | null }) => pedir("/v1/qr-banco/aviso", { method: "POST", headers: a.firma === null ? {} : { [CABECERA_FIRMA]: a.firma }, body: a.cuerpo });
  const admin = (resto: string, clave: string, cuerpo?: unknown) =>
    pedir(`/v1/admin/qr-banco${resto}`, { method: cuerpo === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${clave}` }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) });
  const disparar = async () => {
    alarma = null;
    await objeto.alarm();
  };
  const sorteos = () => Number(sql.exec("SELECT COALESCE(SUM(sorteos), 0) AS n FROM derechos").toArray()[0]?.n);
  const tablas = () => sql.exec("SELECT name FROM sqlite_master WHERE name LIKE 'qr_%'").toArray().map((f) => f.name);
  return { sql, objeto, env, pedir, empezar, ver, avisar, admin, disparar, sorteos, tablas, alarma: () => alarma };
}

const vaciar = () => new Promise<void>((listo) => setTimeout(listo, 0));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  servicio = new ServicioFalso(() => Date.now());
  vi.stubGlobal("fetch", fetchDeMentira);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  fila.desplegador = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("apagado, nada cambia", () => {
  const RUTAS: Array<[string, RequestInit]> = [
    ["/v1/qr-banco/precios", { headers: { Origin: SITIO } }],
    ["/v1/qr-banco/estado?orden=ABCD2345", { headers: { Origin: SITIO } }],
    ["/v1/qr-banco/empezar", { method: "POST", body: "{}", headers: { Origin: SITIO } }],
    ["/v1/qr-banco/empezar", { method: "OPTIONS", headers: { Origin: SITIO } }],
    ["/v1/qr-banco/aviso", { method: "POST", body: "{}", headers: { [CABECERA_FIRMA]: "0".repeat(64) } }],
    ["/v1/admin/qr-banco", { headers: { Authorization: `Bearer ${CUPONES}` } }],
    ["/v1/admin/qr-banco/devolver", { method: "POST", body: "{}", headers: { Authorization: `Bearer ${CUPONES}` } }],
    ["/v1/admin/qr-banco/reabrir", { method: "POST", headers: { Authorization: `Bearer ${OPERAR}` } }],
  ];
  const inventada = (camino: string) => camino.replace("qr-banco", "qr-inventada");

  it.each<[string, EnvQrBanco]>([
    ["sin variables", {}],
    ["en 0", { ...ENV_QR, QR_BANCO: "0" }],
    ["vacía", { ...ENV_QR, QR_BANCO: "" }],
    ["sin la clave", { ...ENV_QR, QR_BANCO_CLAVE: "" }],
    ["sin el secreto", { ...ENV_QR, QR_BANCO_SECRETO: "" }],
    ["sin la dirección", { ...ENV_QR, QR_BANCO_URL: "" }],
    ["con una clave de prueba", { ...ENV_QR, QR_BANCO_CLAVE: "sk_test_0123456789abcdef" }],
  ])("%s: contesta igual que una ruta que no existe, y no crea ni guarda nada", async (_nombre, qr) => {
    const m = montar(qr);
    for (const [camino, init] of RUTAS) {
      const a = await m.pedir(camino, init);
      const b = await m.pedir(inventada(camino), init);
      expect([a.estado, a.cuerpo, [...a.cabeceras]], camino).toEqual([b.estado, b.cuerpo, [...b.cabeceras]]);
    }
    const estado = (await m.objeto.administrar("estado")).cuerpo;
    expect(estado).not.toHaveProperty("qrBanco");
    expect((await m.objeto.administrar("exportar")).cuerpo.tablas).not.toHaveProperty("qr_pagos");
    await m.disparar();
    expect(m.tablas()).toEqual([]);
    expect(m.alarma()).toBeNull();
    expect(servicio.pedidos).toEqual([]);
  });

  it("en la red de prueba no existe aunque esté todo puesto", async () => {
    const m = montar(ENV_QR, { RED: "testnet" });
    expect((await m.pedir("/v1/qr-banco/precios")).estado).toBe(404);
  });
});

describe("la firma del aviso", () => {
  const conCompra = async () => {
    const m = montar();
    const r = await m.empezar(tokenDe("usr_ana"));
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    const orden = String(r.cuerpo?.orden);
    return { m, orden, cobro: servicio.pagar(`${orden}-1`) };
  };

  it("buena, entrega", async () => {
    const { m, orden, cobro } = await conCompra();
    expect(await m.avisar(await servicio.aviso(cobro))).toMatchObject({ estado: 200, cuerpo: { ok: true } });
    expect(m.sorteos()).toBe(1);
    expect((await m.ver(tokenDe("usr_ana"), orden)).cuerpo).toMatchObject({ estado: "listo", orden, bs: "6" });
  });

  it("falsa, sin firma, de otro secreto o con el cuerpo cambiado: 401, y ni se le pregunta al servicio", async () => {
    const { m, cobro } = await conCompra();
    const { cuerpo, firma } = await servicio.aviso(cobro);
    const antes = servicio.pedidos.length;
    for (const f of [null, "", "0".repeat(64), firma.slice(0, 63), `sha256=${firma}`, await firmar(cuerpo, "otro_secreto_22222222")]) {
      expect(await m.avisar({ cuerpo, firma: f }), String(f)).toMatchObject({ estado: 401, cuerpo: { motivo: "firma" } });
    }
    expect((await m.avisar({ cuerpo: `${cuerpo} `, firma })).estado).toBe(401);
    expect(servicio.pedidos).toHaveLength(antes);
    expect(m.sorteos()).toBe(0);
  });

  it("se comprueba sobre los bytes tal como llegan, no sobre el texto", async () => {
    const bytes = new Uint8Array([0x7b, 0xff, 0x7d]);
    const llave = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRETO_FALSO), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const hex = [...new Uint8Array(await crypto.subtle.sign("HMAC", llave, bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(await firmaBuena(bytes, hex, SECRETO_FALSO)).toBe(true);
    expect(await firmaBuena(bytes, hex.toUpperCase(), SECRETO_FALSO)).toBe(true);
    expect(await firmaBuena(bytes, hex, "")).toBe(false);
  });

  it("firmado pero de otra cosa, sin compra o demasiado grande, no hace nada", async () => {
    const { m, cobro } = await conCompra();
    const mandar = async (o: unknown) => {
      const cuerpo = typeof o === "string" ? o : JSON.stringify(o);
      return m.avisar({ cuerpo, firma: await firmar(cuerpo) });
    };
    expect((await mandar({ event: "checkout.expired", data: { checkout_id: cobro.checkout } })).cuerpo).toEqual({ ok: true, ignorado: true });
    for (const malo of ["", "[]", "no es json", { event: "checkout.completed" }]) expect((await mandar(malo)).estado).toBe(400);
    expect((await mandar({ relleno: "x".repeat(40_000) })).estado).toBe(400);
    expect(m.sorteos()).toBe(0);
  });

  it("lee el cobro en el primer nivel o adentro de data o de checkout", () => {
    const x = { checkout_id: "chk-1", order_id: "A-1" };
    for (const o of [{ event: "checkout.completed", ...x }, { type: "checkout.completed", data: x }, { event: "checkout.completed", checkout: x }, { event: "checkout.completed", data: { checkout: x } }]) {
      expect(leerAviso(JSON.stringify(o))).toEqual({ evento: "checkout.completed", checkout: "chk-1", pedido: "A-1" });
    }
  });
});

describe("la puerta", () => {
  it("pide origen y sesión, y los precios son abiertos", async () => {
    const m = montar();
    expect((await m.pedir("/v1/qr-banco/precios", { headers: { Origin: "https://otra.example.org" } })).cuerpo).toMatchObject({ abierto: true, productos: [{ id: "sorteo", bs: "6" }] });
    expect((await m.pedir("/v1/qr-banco/empezar", { method: "POST", headers: { Origin: "https://otra.example.org" }, body: "{}" })).estado).toBe(403);
    expect((await m.empezar(null)).estado).toBe(401);
    expect((await m.empezar("x".repeat(40))).estado).toBe(401);
    expect((await m.empezar(tokenDe("usr_ana"), { producto: "sorteo", relleno: "x".repeat(3_000) })).estado).toBe(400);
    expect((await m.pedir("/v1/qr-banco/empezar", { headers: { Origin: SITIO } })).estado).toBe(405);
    expect((await m.pedir("/v1/qr-banco/otra", { headers: { Origin: SITIO } })).estado).toBe(404);
    expect((await m.pedir("/v1/qr-banco/empezar", { method: "OPTIONS", headers: { Origin: SITIO } })).cabeceras.get("Access-Control-Allow-Headers")).toContain("Authorization");
    expect(servicio.pedidos).toEqual([]);
  });

  it("la administración pide su clave, y cada clave abre lo suyo", async () => {
    const m = montar();
    expect((await m.admin("", CUPONES)).cuerpo).toEqual({ pagos: [], sinSaber: [], abiertos: 0, factura: null });
    expect((await m.admin("", "z".repeat(40))).estado).toBe(401);
    expect((await m.admin("", OPERAR)).estado).toBe(401);
    expect((await m.admin("/reabrir", CUPONES, {})).estado).toBe(401);
    expect((await m.admin("/reabrir", OPERAR, {})).cuerpo).toEqual({ ok: true, repetido: true });
    expect((await m.admin("/devolver", CUPONES, { pago: "chk-1", ref: "x" })).estado).toBe(404);
    expect((await m.admin("/constructor", CUPONES)).estado).toBe(404);
  });
});

describe("apagado después de haber vendido", () => {
  const pagadoDeMenos = async () => {
    const m = montar();
    const orden = String((await m.empezar(tokenDe("usr_ana"))).cuerpo?.orden);
    servicio.pagar(`${orden}-1`, 5.99);
    return { sql: m.sql, orden };
  };

  it.each<[string, EnvQrBanco]>([
    ["en 0", { ...ENV_QR, QR_BANCO: "0" }],
    ["con un precio mal escrito", { ...ENV_QR, QR_BANCO_PRECIOS: "sorteo:6,5" }],
    ["con el tope del día en 0", { ...ENV_QR, QR_BANCO_DIA: "0" }],
  ])("%s: lo que llega después se ve y se resuelve, y lo público sigue sin existir", async (_nombre, qr) => {
    const { sql, orden } = await pagadoDeMenos();
    const m = montar(qr, {}, sql);
    vi.setSystemTime(T0 + MIN);
    await m.disparar();
    expect((await m.admin("", CUPONES)).cuerpo).toMatchObject({ pagos: [{ orden, como: "otro-monto", recibido: "5.99" }] });
    expect(await m.admin("/dar", CUPONES, { orden: "x" })).toMatchObject({ estado: 400 });
    expect(await m.admin("/dar", CUPONES, { pago: "chk-0001", ref: "x-1" })).toMatchObject({ estado: 200, cuerpo: { orden } });
    expect(m.sorteos()).toBe(1);
    expect((await m.admin("/reabrir", OPERAR, {})).estado).toBe(200);
    expect((await m.empezar(tokenDe("usr_ana"))).estado).toBe(404);
    expect((await m.ver(tokenDe("usr_ana"), orden)).estado).toBe(404);
    // Sin la clave, la lista tampoco existe.
    expect(await m.admin("", "z".repeat(40))).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
  });
});

describe("la lista de prueba", () => {
  it("con una lista, solo esa gente pide un QR, sin mirar la de los dólares y sin frenarla", async () => {
    const m = montar({ ...ENV_QR, QR_BANCO_PILOTO: `v1:${"b".repeat(64)}` });
    expect(await m.empezar(tokenDe("usr_ana"))).toMatchObject({ estado: 503, cuerpo: { motivo: "fuera-del-piloto" } });
    expect(servicio.pedidos).toEqual([]);
  });
});

describe("adentro del objeto", () => {
  it.each([
    ["sin lista", ""],
    ["con su persona en la lista", PERSONA],
  ])("quien entró con su huella también compra, %s, y lo que recibe es de su persona", async (_nombre, piloto) => {
    fila.desplegador = desplegador.publicKey();
    const llave = {
      LLAVE: "1",
      LLAVE_MAINNET: "1",
      GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
      LLAVE_RP_ID: "tinkazo.app",
      LLAVE_ORIGENES: SITIO,
      SORTEO_SERVIDOR: "1",
      CUENTA_SORTEADORA: sorteadora.publicKey(),
      CLAVE_SORTEADORA: sorteadora.secret(),
      CUENTA_DESPLEGADOR: desplegador.publicKey(),
      CLAVE_DESPLEGADOR: desplegador.secret(),
      CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
      CLAVE_SELLADORAS: selladoras.secret(),
      ...CLAVES_DE_LA_LLAVE,
    };
    // La lista de los dólares deja afuera a toda la gente de la huella: con la propia, no se mira.
    const m = montar({ ...ENV_QR, QR_BANCO_PILOTO: piloto }, { ...llave, ...(piloto ? { COMPRAS_QR_PILOTO: cobros.publicKey() } : {}) });
    new Personas(m.sql, new Cupos(m.sql)).entrar({ persona: PERSONA, huella: null }, T0);
    const { sesion } = await emitirSesion(PERSONA, T0 + 1, CLAVES_DE_LA_LLAVE.SESION_SECRETO);
    vi.setSystemTime(T0 + 1_000);
    const r = await m.empezar(sesion);
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    const orden = String(r.cuerpo?.orden);
    await m.avisar(await servicio.aviso(servicio.pagar(`${orden}-1`)));
    expect(m.sql.exec("SELECT usuario, cuenta, sorteos, pagador FROM derechos").toArray()).toEqual([{ usuario: PERSONA, cuenta: null, sorteos: 1, pagador: "portero" }]);
    expect((await m.empezar(`${sesion.slice(0, -4)}AAAA`)).estado).toBe(401);
    // La compra de una persona no la ve otra, entre por donde entre.
    expect((await m.ver(tokenDe("usr_beto"), orden)).estado).toBe(404);
  });

  it("sin aviso ni página, la alarma encuentra el pago, también después de un reinicio y con el interruptor en 0", async () => {
    const m = montar();
    const orden = String((await m.empezar(tokenDe("usr_ana"))).cuerpo?.orden);
    await vaciar();
    expect(m.alarma()).not.toBeNull();
    expect(m.alarma() as number).toBeLessThanOrEqual(T0 + MIN);
    servicio.pagar(`${orden}-1`);
    const otro = montar({ ...ENV_QR, QR_BANCO: "0" }, {}, m.sql);
    await otro.objeto.administrar("estado");
    expect(otro.alarma()).toBe(T0 + MIN);
    vi.setSystemTime(T0 + MIN);
    await otro.disparar();
    expect(otro.sorteos()).toBe(1);
    expect((await otro.empezar(tokenDe("usr_ana"))).estado).toBe(404);
  });

  it("prenderlo sobre un portero que ya andaba suma su tabla y no toca lo que había", async () => {
    const antes = montar({});
    await antes.objeto.administrar("estado");
    antes.sql.exec("INSERT INTO ordenes (id, usuario, producto, monto, sorteos, dias, creada, vence) VALUES ('VXYZ2345', 'usr_ana', 'sorteo', 5000000, 1, 365, ?, ?)", T0, T0 + 72 * 60 * MIN);
    const todo = () => JSON.stringify(antes.sql.exec("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE '%qr_pagos%' ORDER BY name").toArray());
    const esquema = todo();
    const m = montar(ENV_QR, {}, antes.sql);
    const orden = String((await m.empezar(tokenDe("usr_ana"))).cuerpo?.orden);
    expect(orden).not.toBe("VXYZ2345");
    expect(todo()).toBe(esquema);
    expect(m.sql.exec("SELECT metodo, pagada FROM ordenes WHERE id = 'VXYZ2345'").toArray()).toEqual([{ metodo: null, pagada: null }]);
  });

  it("el estado y el exporte lo muestran sin la imagen del QR", async () => {
    const m = montar();
    await m.empezar(tokenDe("usr_ana"));
    expect((await m.objeto.administrar("estado")).cuerpo.qrBanco).toEqual({ vende: true, factura: null, abiertos: 1, porResolver: 0, sinSaber: 0, sorteosHoy: 0, topeDelDia: 100 });
    const { qr_pagos } = (await m.objeto.administrar("exportar")).cuerpo.tablas as { qr_pagos: Array<Record<string, unknown>> };
    expect(qr_pagos).toHaveLength(1);
    expect(qr_pagos[0]).not.toHaveProperty("qr");
  });

  it("con 402 le escribe a quien opera, a la misma dirección de donde sale", async () => {
    const mandados: Array<{ to: string; subject: string }> = [];
    const m = montar(ENV_QR, { CORREO: { send: async (x: { to: string; subject: string }) => void mandados.push(x) }, CORREO_DE: "avisos@example.org" });
    servicio.fallaAlCrear = 402;
    expect((await m.empezar(tokenDe("usr_ana"))).cuerpo).toEqual({ motivo: "factura" });
    await vaciar();
    await m.disparar();
    expect(mandados).toHaveLength(1);
    expect(mandados[0]).toMatchObject({ to: "avisos@example.org" });
  });

  it("si su tabla no se puede crear, solo el QR queda apagado", async () => {
    const sql = sqlDePrueba();
    const exec = sql.exec;
    sql.exec = (q, ...e) => {
      if (/qr_pagos/.test(q) && /CREATE/.test(q)) throw new Error("SQLITE_FULL");
      return exec(q, ...e);
    };
    const m = montar(ENV_QR, {}, sql);
    expect((await m.empezar(tokenDe("usr_ana"))).estado).toBe(503);
    expect((await m.objeto.administrar("estado")).estado).toBe(200);
    expect((await m.pedir("/v1/alta/precios")).estado).toBe(200);
  });
});
