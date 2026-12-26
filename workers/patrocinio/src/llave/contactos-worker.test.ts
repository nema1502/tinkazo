/**
 * El nombre y el correo de quien organiza, de punta a punta por el Worker y el objeto de la red principal: qué queda guardado según lo que
 * mostró el sitio, el correo al equipo, cambiar las novedades con la sesión, y las dos rutas de quien opera. Sin Cloudflare ni Google.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAMINO_DEL_PROVEEDOR, CAMINO_DE_NOVEDADES, consultaDelRenglon, type RenglonLeido } from "../../../../src/contrato-contacto";
import { leerConfig } from "../config";
import { AVISOS_POR_DIA } from "./aviso-de-alta";
import { sqlDePrueba } from "../sqlite-prueba";
import { URL_DE_LLAVES_DE_GOOGLE } from "./identidad-google";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
// El desplegador de la red principal está escrito en el código: para ver la llave prendida ahí, la prueba le pone uno con su semilla.
const fila = vi.hoisted(() => ({ desplegadorPrincipal: null as string | null }));
vi.mock("./redes", async (importOriginal) => {
  const o = await importOriginal<typeof import("./redes")>();
  return { ...o, desplegadorDe: (red: "testnet" | "mainnet", v?: string | null) => (red === "mainnet" && fila.desplegadorPrincipal !== null ? fila.desplegadorPrincipal : o.desplegadorDe(red, v)) };
});
const { default: trabajador, Patrocinio } = await import("../index");

const T = Date.UTC(2026, 11, 25, 18, 5, 0);
const MANANA = (Math.floor(T / 86_400_000) + 1) * 86_400_000;
const OPERAR = "o".repeat(40), CUPONES = "k".repeat(40), CLIENTE = "123-abc.apps.googleusercontent.com";
const DE_ANA = "ana@example.org", DEL_CODIGO = `tok_ana_${"x".repeat(24)}`;
const LEIDO: RenglonLeido = { version: "1", idioma: "es", aparato: "celular", novedades: false };

/** Cuántas fichas le pidió el objeto al proveedor. */
let fichasPedidas = 0;
const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const JWK = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "llave-1", alg: "RS256", use: "sig" };
vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
  if (String(url instanceof Request ? url.url : url) === URL_DE_LLAVES_DE_GOOGLE) return new Response(JSON.stringify({ keys: [JWK] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
  const u = new URL(String(url instanceof Request ? url.url : url)), json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });
  // El proveedor de cuentas: conoce una sola sesión, la de quien entró con el código de su correo.
  if (u.hostname === "server.api.pollar.xyz" && u.pathname === "/v3/tokens/verify") {
    if ((JSON.parse(String(init?.body)) as { token: string }).token !== DEL_CODIGO) return json({ code: "SDK_AUTH_INVALID_TOKEN", success: false }, 401);
    return json({ code: "SERVER_TOKEN_VERIFIED", success: true, content: { userId: "usuario-1", applicationId: "app_x", expiresAt: new Date(Date.now() + 3_600_000).toISOString(), network: "mainnet", wallet: null, authProvider: "email" } });
  }
  if (u.hostname === "server.api.pollar.xyz" && u.pathname === "/v3/users") fichasPedidas++;
  if (u.hostname === "server.api.pollar.xyz" && u.pathname === "/v3/users") return json({ code: "SERVER_SDK_USERS_LIST", success: true, content: { items: [{ id: "usuario-1", email: DE_ANA, wallets: [], providers: ["email"] }] } });
  throw new Error("sin-red-en-la-prueba");
});
afterAll(() => vi.unstubAllGlobals());

let lineas: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  lineas = [];
  for (const como of ["log", "error"] as const) vi.spyOn(console, como).mockImplementation((l) => void lineas.push(String(l)));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  fila.desplegadorPrincipal = null;
});

const parte = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function token(nonce: string, o: { sub?: string; email?: string; name?: string; aud?: string } = {}): Promise<string> {
  const s = Math.floor(Date.now() / 1000);
  const carga = { iss: "https://accounts.google.com", aud: CLIENTE, sub: "1001", email: DE_ANA, name: "Ana Flores", picture: "https://example.org/foto-de-ana", email_verified: true, iat: s - 5, exp: s + 3000, nonce, ...o };
  const entrada = `${parte({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${parte(carga)}`;
  return `${entrada}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, new TextEncoder().encode(entrada))).toString("base64url")}`;
}

function montar(o: { env?: Record<string, unknown>; falla?: boolean } = {}) {
  const sql = sqlDePrueba(), desplegador = Keypair.random(), sorteadora = Keypair.random(), correos: Array<{ to: string; text: string }> = [];
  /** La hora de la alarma del objeto, o null: como la guarda Cloudflare. */
  const alarma = { hora: null as number | null };
  fila.desplegadorPrincipal = desplegador.publicKey();
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <V>(fn: () => V): V => sql.transaccion(fn),
      getAlarm: async () => alarma.hora,
      setAlarm: async (ms: number) => void (alarma.hora = ms),
    },
  };
  const env: Record<string, unknown> = {
    RED: "mainnet",
    ALTAS: "1",
    ADMIN_TOKEN: OPERAR,
    CUPONES_TOKEN: CUPONES,
    LLAVE: "1",
    LLAVE_MAINNET: "1",
    AVISO_DE_ALTA: "1",
    CORREO: {
      send: async (m: { to: string; text: string }) => {
        if (o.falla) throw new Error(`no salió para ${m.to}`);
        correos.push(m);
      },
    },
    CORREO_DE: "hola@tinkazo.app",
    GOOGLE_CLIENT_ID: CLIENTE,
    LLAVE_RP_ID: "tinkazo.app",
    LLAVE_ORIGENES: "https://tinkazo.app",
    CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
    SORTEO_SERVIDOR: "1",
    CUENTA_SORTEADORA: sorteadora.publicKey(),
    CLAVE_SORTEADORA: sorteadora.secret(),
    CUENTA_PATROCINADORA: Keypair.random().publicKey(),
    CLAVE_PATROCINADOR: Keypair.random().secret(),
    CUENTA_COBROS: Keypair.random().publicKey(),
    SESION_SECRETO: "s".repeat(32),
    PERSONA_SECRETO_V1: "p".repeat(32),
    CORREO_SECRETO_V1: "c".repeat(32),
    CLAVE_DESPLEGADOR: desplegador.secret(),
    CLAVE_SELLADORAS: Keypair.random().secret(),
    ...o.env,
  };
  expect(leerConfig(env as never).llave.activa).toBe(true);
  const objeto = new Patrocinio(ctx as never, env as never);
  env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  const pedir = async (camino: string, x: { metodo?: string; cuerpo?: unknown; clave?: string; origen?: string | null } = {}) => {
    const metodo = x.metodo ?? "POST";
    const headers: Record<string, string> = { ...(x.origen === null ? {} : { Origin: x.origen ?? "https://tinkazo.app" }), ...(x.clave ? { Authorization: `Bearer ${x.clave}` } : {}) };
    const r = await trabajador.fetch(new Request(`https://pm.tinkazo.app${camino}`, { method: metodo, headers, ...(metodo === "POST" ? { body: JSON.stringify(x.cuerpo ?? {}) } : {}) }), env as never);
    return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
  };
  /** Entra con Google como lo hace el sitio. `leido` en null: una pestaña de antes, que no dice qué mostró. */
  const entrar = async (leido: RenglonLeido | null, quien: Parameters<typeof token>[1] = {}) => {
    const { desafio } = (await pedir("/v1/llave/desafio", { cuerpo: { proposito: "entrar" } })).cuerpo;
    const consulta = leido ? `?${new URLSearchParams(consultaDelRenglon(leido)).toString()}` : "";
    const r = await pedir(`/v1/llave/entrar${consulta}`, { cuerpo: { token: await token(String(desafio), quien) } });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    return String(r.cuerpo.sesion);
  };
  const lista = async () => (await pedir("/v1/admin/contactos", { metodo: "GET", clave: OPERAR })).cuerpo.contactos as Array<Record<string, unknown>>;
  const novedades = (sesion: string, cuerpo?: unknown) => pedir(CAMINO_DE_NOVEDADES, { clave: sesion, metodo: cuerpo === undefined ? "GET" : "POST", cuerpo });
  return { sql, env, objeto, alarma, correos, pedir, entrar, lista, novedades, filas: () => sql.exec("SELECT * FROM contactos").toArray() };
}

describe("al entrar con Google", () => {
  it("con el renglón leído guarda a la persona y le avisa al equipo una vez, y nada más queda de Google", async () => {
    const m = montar();
    await m.entrar({ ...LEIDO, novedades: true });
    await m.entrar(LEIDO);
    expect(await m.lista()).toMatchObject([{ nombre: "Ana Flores", correo: DE_ANA, idioma: "es", aparato: "celular", novedades: { frase: "1" } }]);
    await vi.waitFor(() => expect(m.correos).toHaveLength(1));
    expect(m.correos[0]).toMatchObject({ to: "hola@tinkazo.app", text: expect.stringContaining("Correo: ana@example.org") });
    const todo = JSON.stringify((await m.pedir("/v1/patrocinio/exportar", { metodo: "GET", clave: OPERAR })).cuerpo);
    expect(todo).toContain('"contactos":[{');
    for (const dato of ["ana@", "Flores", "foto-de-ana", "1001\""]) expect(todo, dato).not.toContain(dato);
    const estado = JSON.stringify((await m.pedir("/v1/patrocinio/estado", { metodo: "GET", clave: OPERAR })).cuerpo);
    expect(estado).not.toMatch(/contacto|ana@|Flores/u);
    expect(lineas.join("\n")).not.toMatch(/ana@|Flores/u);
  });

  it("sin el renglón, o con uno que no se conoce, entra igual y no se guarda nada", async () => {
    const m = montar();
    await m.entrar(null);
    await m.entrar({ ...LEIDO, version: "9" as never });
    expect(m.filas()).toEqual([]);
    expect(m.correos).toEqual([]);
    // Y la próxima vez que lo lee, queda.
    await m.entrar(LEIDO);
    expect(m.filas()).toHaveLength(1);
  });

  it("en la red de prueba no guarda a nadie", async () => {
    const m = montar({ env: { RED: "testnet", LLAVE_PRUEBA: "1", GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid", LLAVE_RP_ID: "localhost", LLAVE_ORIGENES: "http://localhost:4173", CUENTA_DESPLEGADOR: Keypair.random().publicKey() } });
    const local = async (camino: string, cuerpo: unknown) => {
      const r = await trabajador.fetch(new Request(`http://127.0.0.1:8793/v1/llave/${camino}`, { method: "POST", headers: { Origin: "http://localhost:4173" }, body: JSON.stringify(cuerpo) }), m.env as never);
      return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
    };
    const { desafio } = (await local("desafio", { proposito: "entrar" })).cuerpo;
    expect((await local(`entrar?${new URLSearchParams(consultaDelRenglon(LEIDO)).toString()}`, { token: await token(String(desafio), { aud: "prueba.tinkazo.invalid" }) })).estado).toBe(200);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM personas").toArray()).toEqual([{ n: 1 }]);
    expect(m.filas()).toEqual([]);
  });

  it("si guardar falla, o si el correo al equipo no sale, la persona entra igual", async () => {
    const m = montar({ falla: true });
    await m.entrar(LEIDO);
    await vi.waitFor(() => expect(lineas.join("\n")).toContain('"evento":"aviso-de-alta","que":"una","resultado":"error"'));
    m.sql.exec("DROP TABLE contactos");
    await m.entrar(LEIDO);
    expect(lineas.join("\n")).toContain('"donde":"contactos"');
    expect(lineas.join("\n")).not.toMatch(/ana@|Flores/u);
  });

  it("cuando entra mucha gente junta, la alarma del objeto manda uno solo con las que faltaron", async () => {
    const m = montar();
    for (let i = 0; i < AVISOS_POR_DIA + 3; i++) await m.entrar(LEIDO, { sub: `20${i}`, email: `persona${i}@example.org` });
    await vi.waitFor(() => expect(m.correos).toHaveLength(AVISOS_POR_DIA));
    await vi.waitFor(() => expect(m.alarma.hora).not.toBeNull());
    expect(m.alarma.hora).toBeLessThanOrEqual(MANANA);
    vi.setSystemTime(MANANA);
    m.alarma.hora = null;
    await m.objeto.alarm();
    expect(m.correos).toHaveLength(AVISOS_POR_DIA + 1);
    expect(m.correos.at(-1)?.text).toContain("ya te avisamos: 3.");
    expect(m.filas()).toHaveLength(AVISOS_POR_DIA + 3);
  });

  it("no toca una alarma vencida que todavía no sonó, que puede ser la de un sello o un pago: al sonar pide la suya", async () => {
    const m = montar();
    await m.entrar(LEIDO, { sub: "300", email: "primera@example.org" });
    m.alarma.hora = T - 1;
    for (let i = 0; i < AVISOS_POR_DIA + 3; i++) await m.entrar(LEIDO, { sub: `30${i}x`, email: `persona${i}@example.org` });
    await vi.waitFor(() => expect(m.correos).toHaveLength(AVISOS_POR_DIA));
    await new Promise((listo) => setTimeout(listo, 0));
    expect(m.alarma.hora).toBe(T - 1);
    m.alarma.hora = null;
    await m.objeto.alarm();
    expect(m.alarma.hora).not.toBeNull();
    expect(m.alarma.hora).toBeLessThanOrEqual(MANANA);
  });

  it("con AVISO_DE_ALTA apagada guarda y no avisa", async () => {
    const m = montar({ env: { AVISO_DE_ALTA: "0" } });
    await m.entrar(LEIDO);
    expect(m.filas()).toHaveLength(1);
    expect(m.correos).toEqual([]);
  });
});

describe("las novedades desde Tu cuenta", () => {
  it("con su sesión se miran y se cambian. Quien no está guardada no tiene qué cambiar", async () => {
    const m = montar();
    const sin = await m.entrar(null);
    expect(await m.novedades(sin)).toEqual({ estado: 200, cuerpo: { guardado: false, novedades: false } });
    const s = await m.entrar(LEIDO);
    expect(await m.novedades(s)).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: false } });
    for (const novedades of [true, false]) expect(await m.novedades(s, { novedades, frase: "1" })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades } });
  });

  it("sin sesión, con otra, de otro sitio o mal armado no cambia nada", async () => {
    const m = montar();
    const s = await m.entrar(LEIDO), cambio = { novedades: true, frase: "1" };
    expect((await m.pedir(CAMINO_DE_NOVEDADES, { cuerpo: cambio })).estado).toBe(401);
    expect((await m.novedades(`${s.slice(0, -4)}AAAA`, cambio)).estado).toBe(401);
    expect((await m.pedir(CAMINO_DE_NOVEDADES, { clave: s, cuerpo: cambio, origen: "https://example.org" })).estado).toBe(403);
    expect((await m.pedir(CAMINO_DE_NOVEDADES, { clave: s, metodo: "PUT" })).estado).toBe(405);
    for (const malo of [{}, { novedades: true }, { novedades: "si", frase: "1" }, { novedades: true, frase: "9" }, { ...cambio, otro: 1 }]) expect((await m.novedades(s, malo)).estado, JSON.stringify(malo)).toBe(400);
    expect(await m.novedades(s)).toMatchObject({ cuerpo: { novedades: false } });
  });
});

describe("quien entra con el código del proveedor de cuentas", () => {
  const CON_PROVEEDOR = { POLLAR_APP_ID: "app_x", POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000", CUPON_SECRETO: "u".repeat(32) };

  it("queda guardada con el correo que comprobó el proveedor, avisa al equipo y se cambia con esa sesión", async () => {
    const m = montar({ env: CON_PROVEEDOR });
    expect(await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { pollar: DEL_CODIGO, leido: { ...LEIDO, novedades: true }, hace: 0 } })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: true } });
    expect(await m.lista()).toMatchObject([{ nombre: null, correo: DE_ANA, novedades: { frase: "1" } }]);
    await vi.waitFor(() => expect(m.correos).toHaveLength(1));
    expect(await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { pollar: DEL_CODIGO, cambio: { novedades: false, frase: "1" } } })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: false } });
    expect(lineas.join("\n")).not.toMatch(/ana@|usuario-1|tok_ana/u);
  });

  it("si ahora no se puede leer su correo, la alarma del objeto la guarda y le avisa al equipo, y la ficha de su regalo sirve para las dos cosas", async () => {
    for (const conRegalo of [false, true]) {
      const m = montar({ env: CON_PROVEEDOR });
      // Un regalo sin conciliar que ya toca: el suyo, o el de otra persona que después sale de la lista.
      await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { pollar: DEL_CODIGO } });
      m.sql.exec("INSERT INTO derechos (usuario, origen, ref, sorteos, creado, vence) VALUES ('usuario-1', 'gratis', 'gratis:usuario-1', 5, ?, ?)", T, T * 2);
      m.sql.exec("INSERT INTO regalos_pendientes (id, ref, usuario, creado) VALUES (1, 'gratis:usuario-1', 'usuario-1', ?)", T);
      m.sql.exec("INSERT INTO conciliacion (clave, valor) VALUES ('pendientes', 1), ('hasta', 1) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor");
      expect(await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { pollar: DEL_CODIGO, leido: LEIDO, hace: 0 } })).toEqual({ estado: 200, cuerpo: { guardado: true, novedades: false } });
      expect(m.filas()).toEqual([]);
      expect(m.alarma.hora).not.toBeNull();
      if (!conRegalo) for (const q of ["DELETE FROM regalos_pendientes", "UPDATE conciliacion SET valor = 0 WHERE clave = 'pendientes'"]) m.sql.exec(q);
      vi.setSystemTime(m.alarma.hora!);
      fichasPedidas = 0;
      m.alarma.hora = null;
      await m.objeto.alarm();
      expect(await m.lista(), String(conRegalo)).toMatchObject([{ correo: DE_ANA }]);
      expect(fichasPedidas, String(conRegalo)).toBe(1);
      await vi.waitFor(() => expect(m.correos).toHaveLength(1));
      vi.setSystemTime(T);
    }
  });

  it("al quedar esperando su correo tampoco toca una alarma vencida que todavía no sonó", async () => {
    const m = montar({ env: CON_PROVEEDOR });
    await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { pollar: DEL_CODIGO } });
    m.alarma.hora = T - 1;
    expect(await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { pollar: DEL_CODIGO, leido: LEIDO, hace: 0 } })).toMatchObject({ estado: 200 });
    expect(m.alarma.hora).toBe(T - 1);
  });

  it("con otra sesión, de otro sitio o mal armado no guarda nada", async () => {
    const m = montar({ env: CON_PROVEEDOR }), cuerpo = { pollar: DEL_CODIGO, leido: LEIDO, hace: 0 };
    expect((await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { ...cuerpo, pollar: `tok_beto_${"x".repeat(24)}` } })).estado).toBe(401);
    expect((await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo, origen: "https://example.org" })).estado).toBe(403);
    expect((await m.pedir(CAMINO_DEL_PROVEEDOR, { metodo: "GET" })).estado).toBe(405);
    expect((await m.pedir(CAMINO_DEL_PROVEEDOR, { cuerpo: { ...cuerpo, correo: "otra@example.org" } })).estado).toBe(400);
    expect(m.filas()).toEqual([]);
  });
});

describe("para quien opera", () => {
  it("solo con la clave de operar: ni sin clave, ni con la de los cupones, ni con la sesión de la persona", async () => {
    const m = montar();
    const s = await m.entrar(LEIDO);
    for (const clave of [undefined, CUPONES, s]) {
      expect((await m.pedir("/v1/admin/contactos", { metodo: "GET", ...(clave ? { clave } : {}) })).estado).toBe(401);
      expect((await m.pedir("/v1/admin/contactos/borrar", { cuerpo: { correo: DE_ANA }, ...(clave ? { clave } : {}) })).estado).toBe(401);
    }
    expect(m.filas()).toHaveLength(1);
  });

  it("borrar saca lo de esa persona, y entrar otra vez no lo vuelve a guardar", async () => {
    const m = montar();
    await m.entrar(LEIDO);
    expect(await m.pedir("/v1/admin/contactos/borrar", { clave: OPERAR, cuerpo: { correo: DE_ANA } })).toEqual({ estado: 200, cuerpo: { ok: true, habia: true } });
    const s = await m.entrar(LEIDO);
    expect(await m.lista()).toEqual([]);
    expect(await m.novedades(s)).toMatchObject({ cuerpo: { guardado: false } });
    expect((await m.pedir("/v1/admin/contactos?desde=x", { metodo: "GET", clave: OPERAR })).estado).toBe(400);
  });
});
