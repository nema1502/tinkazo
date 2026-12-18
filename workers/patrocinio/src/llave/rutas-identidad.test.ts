/**
 * Las rutas de la identidad de la llave de punta a punta, por el Worker y el objeto, sin Cloudflare ni Google: las llaves de
 * Google las sirve un `fetch` de mentira y los tokens se firman acá con una llave RSA de la prueba. Cada respuesta se mira
 * contra el contrato (`problemaDeRespuesta`).
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type RutaLlave, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { leerConfig } from "../config";
import { Cupos } from "../cupos";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { quitarPendiente } from "./conciliacion";
import { emitirDesafio } from "./desafio";
import { URL_DE_LLAVES_DE_GOOGLE, crearMemoriaDeLlaves } from "./identidad-google";
import { atenderLlaveEnElObjeto } from "./index-llave";
import { Personas, huellaDeCorreo, personaDe } from "./personas";
import { SESION_MS, emitirSesion } from "./sesion";
import { crearTablasDeLlave } from "./tablas-llave";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

const { default: trabajador, Patrocinio } = await import("../index");

const SITIO = "http://localhost:4173";
const CLIENTE = "prueba.tinkazo.invalid";
/** La sorteadora de la corrida local, con su semilla: sin ella la llave no prende. */
const SORTEADORA_DE_PRUEBA = Keypair.random();
const CLAVES = { SESION_SECRETO: "s".repeat(32), PERSONA_SECRETO_V1: "p".repeat(32), CORREO_SECRETO_V1: "c".repeat(32), CLAVE_DESPLEGADOR: Keypair.random().secret(), CLAVE_SELLADORAS: Keypair.random().secret() };
const ENV = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA_DE_PRUEBA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA_DE_PRUEBA.secret(),
  ...CLAVES,
};
const T = Date.UTC(2026, 11, 8, 12, 0, 0);

// La Google de mentira: una llave RSA de la prueba, servida por el `fetch` del Worker.
const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const JWK = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "llave-1", alg: "RS256", use: "sig" };
const pedidosAGoogle: string[] = [];
vi.stubGlobal("fetch", async (url: string | URL | Request) => {
  const u = String(url instanceof Request ? url.url : url);
  pedidosAGoogle.push(u);
  if (u === URL_DE_LLAVES_DE_GOOGLE) return new Response(JSON.stringify({ keys: [JWK] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
  throw new Error("sin-red-en-la-prueba");
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => {
  vi.useRealTimers();
});

const b64 = (bytes: Uint8Array | ArrayBuffer) => Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes).toString("base64url");
const texto = (o: unknown) => b64(new TextEncoder().encode(JSON.stringify(o)));

/** Un token de Google firmado con la llave de la prueba, emitido ahora (con el reloj de la prueba). */
async function token(o: { sub?: string; email?: string; nonce?: string | null; iatS?: number; expS?: number; aud?: string } = {}): Promise<string> {
  const ahoraS = Math.floor(Date.now() / 1000);
  const cuerpo: Record<string, unknown> = {
    iss: "https://accounts.google.com",
    aud: o.aud ?? CLIENTE,
    sub: o.sub ?? "100000000000000000001",
    email: o.email ?? "ana.perez@gmail.com",
    email_verified: true,
    iat: o.iatS ?? ahoraS - 5,
    exp: o.expS ?? ahoraS + 3000,
    ...(o.nonce === null ? {} : { nonce: o.nonce }),
  };
  const entrada = `${texto({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${texto(cuerpo)}`;
  return `${entrada}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, new TextEncoder().encode(entrada)))}`;
}

function montar(env: Record<string, unknown> = ENV) {
  const sql = sqlDePrueba();
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => null,
      setAlarm: async () => undefined,
    },
  };
  const e: Record<string, unknown> = { ...env };
  const objeto = new Patrocinio(ctx as never, e as never);
  e.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  let ip = 0;
  /** Un pedido a una ruta de la llave, con su cuerpo y su sesión; la respuesta se mira contra el contrato. */
  const llamar = async (ruta: RutaLlave, o: { cuerpo?: unknown; sesion?: string; ip?: string } = {}) => {
    const metodo = ruta === "estado" || ruta === "sello" ? "GET" : "POST";
    const cabeceras: Record<string, string> = { Origin: SITIO, "Content-Type": "application/json", "CF-Connecting-IP": o.ip ?? `10.0.0.${++ip % 250}` };
    if (o.sesion) cabeceras.Authorization = `Bearer ${o.sesion}`;
    const req = new Request(`http://127.0.0.1:8793/v1/llave/${ruta}`, { method: metodo, headers: cabeceras, ...(metodo === "POST" ? { body: JSON.stringify(o.cuerpo ?? {}) } : {}) });
    const r = await trabajador.fetch(req, e as never);
    const cuerpo = (await r.json()) as Record<string, unknown>;
    expect(problemaDeRespuesta(ruta, r.status, cuerpo), `${ruta} ${r.status} ${JSON.stringify(cuerpo)}`).toBeNull();
    return { estado: r.status, cuerpo };
  };
  const desafio = async (proposito: "entrar" | "crear" | "perdida") => String((await llamar("desafio", { cuerpo: { proposito } })).cuerpo.desafio);
  /** Entra con un token nuevo y su desafío: la sesión. */
  const entrar = async (o: Parameters<typeof token>[0] = {}) => {
    const r = await llamar("entrar", { cuerpo: { token: await token({ nonce: await desafio("entrar"), ...o }) } });
    expect(r.estado).toBe(200);
    return String(r.cuerpo.sesion);
  };
  const persona = () => String(sql.exec("SELECT persona FROM personas ORDER BY creada LIMIT 1").toArray()[0]?.persona);
  return { sql, objeto, env: e, llamar, desafio, entrar, persona };
}

describe("entrar con Google", () => {
  it("con un token bueno y su desafío: una sesión de 30 días desde la emisión del token y la persona anotada, sin nada de Google guardado", async () => {
    const m = montar();
    const d = await m.desafio("entrar");
    const r = await m.llamar("entrar", { cuerpo: { token: await token({ nonce: d }) } });
    // La emisión es la del token (`iat`, 5 s antes): la ventana para crear con la sesión se cuenta desde el último Google.
    expect(r).toMatchObject({ estado: 200, cuerpo: { vence: T - 5_000 + SESION_MS } });
    const filas = m.sql.exec("SELECT * FROM personas").toArray();
    expect(filas).toHaveLength(1);
    const guardado = JSON.stringify(filas);
    expect(guardado).toMatch(/"persona":"v1:[0-9a-f]{64}"/);
    expect(guardado).toMatch(/"huella_correo":"c1:[0-9a-f]{64}"/);
    for (const dato of ["100000000000000000001", "ana", "gmail", "google:"]) expect(guardado, dato).not.toContain(dato);
    // Cada una con su secreto: la persona con el de persona y la huella con el del correo, nunca al revés.
    expect(filas[0]).toMatchObject({
      persona: await personaDe("google:100000000000000000001", CLAVES.PERSONA_SECRETO_V1),
      huella_correo: await huellaDeCorreo("anaperez@gmail.com", CLAVES.CORREO_SECRETO_V1),
    });
  });

  it("el desafío sirve una sola vez: el mismo token otra vez da nonce", async () => {
    const m = montar();
    const t = await token({ nonce: await m.desafio("entrar") });
    expect((await m.llamar("entrar", { cuerpo: { token: t } })).estado).toBe(200);
    expect(await m.llamar("entrar", { cuerpo: { token: t } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
  });

  it("pedir desafíos no escribe nada; se anota como usado recién al entrar, con su propósito y su vencimiento", async () => {
    const m = montar();
    const desafios: string[] = [];
    for (let i = 0; i < 5; i++) desafios.push(await m.desafio(i % 2 ? "crear" : "entrar"));
    expect(new Set(desafios).size).toBe(5);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM desafios").toArray()).toEqual([{ n: 0 }]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM personas").toArray()).toEqual([{ n: 0 }]);
    expect((await m.llamar("entrar", { cuerpo: { token: await token({ nonce: desafios[0] }) } })).estado).toBe(200);
    expect(m.sql.exec("SELECT desafio, proposito, vence, usado FROM desafios").toArray()).toEqual([{ desafio: desafios[0], proposito: "entrar", vence: T + 300_000, usado: 1 }]);
  });

  it("un desafío firmado con otro SESION_SECRETO no sirve", async () => {
    const m = montar();
    const otro = montar({ ...ENV, SESION_SECRETO: "z".repeat(32) });
    const ajeno = await otro.desafio("entrar");
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: ajeno }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect((await otro.llamar("entrar", { cuerpo: { token: await token({ nonce: ajeno }) } })).estado).toBe(200);
  });

  it("dos entradas a la vez con el mismo token: pasa una sola", async () => {
    const m = montar();
    const t = await token({ nonce: await m.desafio("entrar") });
    const [a, b] = await Promise.all([m.llamar("entrar", { cuerpo: { token: t } }), m.llamar("entrar", { cuerpo: { token: t } })]);
    expect([a.estado, b.estado].sort()).toEqual([200, 401]);
  });

  it("un token de más de 300 segundos es viejo, y su desafío no se gasta", async () => {
    const m = montar();
    const d = await m.desafio("entrar");
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: d, iatS: T / 1000 - 301 }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "viejo" } });
    expect((await m.llamar("entrar", { cuerpo: { token: await token({ nonce: d, iatS: T / 1000 - 300 }) } })).estado).toBe(200);
  });

  it("sin nonce, con uno que el portero no emitió o con un desafío de otro propósito: nonce", async () => {
    const m = montar();
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: null }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: Buffer.alloc(32, 7).toString("base64url") }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: "no-es-un-desafio" }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    const deCrear = await m.desafio("crear");
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: deCrear }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    // Y uno vencido.
    const d = await m.desafio("entrar");
    vi.setSystemTime(T + 5 * 60_000);
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: d }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM personas").toArray()).toEqual([{ n: 0 }]);
  });

  it("un token para otra audiencia (otra app con el mismo Google) no entra", async () => {
    const m = montar();
    expect(await m.llamar("entrar", { cuerpo: { token: await token({ nonce: await m.desafio("entrar"), aud: "sala.apps.example.org" }) } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "audiencia" } });
  });

  it("una persona bloqueada no entra, y el desafío queda gastado igual", async () => {
    const m = montar();
    await m.entrar();
    m.sql.exec("UPDATE personas SET bloqueada = 1");
    const t = await token({ nonce: await m.desafio("entrar") });
    expect(await m.llamar("entrar", { cuerpo: { token: t } })).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
    m.sql.exec("UPDATE personas SET bloqueada = 0");
    expect(await m.llamar("entrar", { cuerpo: { token: t } })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
  });

  it("sin las llaves de Google: 503 google", async () => {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    const tablas = crearTablasDeLlave(sql);
    const cfg = leerConfig(ENV as never);
    const contexto = {
      sql,
      tablas,
      cfg,
      reloj: () => T,
      cupos,
      claves: { sesion: CLAVES.SESION_SECRETO, persona: CLAVES.PERSONA_SECRETO_V1, correo: CLAVES.CORREO_SECRETO_V1 },
      google: { memoria: crearMemoriaDeLlaves(), pedir: async () => Promise.reject(new Error("sin-red")) },
    };
    const r = await atenderLlaveEnElObjeto({ ruta: "entrar", pedido: { token: await token({ nonce: "x" }) }, sesion: null, anfitrion: "127.0.0.1", ip: "1.1.1.1" }, contexto);
    expect(r).toEqual({ estado: 503, cuerpo: { motivo: "google" } });
    expect(problemaDeRespuesta("entrar", r.estado, r.cuerpo)).toBeNull();
  });
});

describe("la hora se vuelve a leer después de esperar", () => {
  const C1 = StrKey.encodeContract(Buffer.alloc(32, 1));
  /** Un objeto cuyas llaves de Google tardan `espera` ms en llegar, en el reloj del propio contexto. */
  function conEspera(espera: number) {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    let ahora = T;
    const pedir = async () => {
      ahora += espera;
      return new Response(JSON.stringify({ keys: [JWK] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
    };
    const contexto = {
      sql,
      tablas: crearTablasDeLlave(sql),
      cfg: leerConfig(ENV as never),
      reloj: () => ahora,
      cupos,
      claves: { sesion: CLAVES.SESION_SECRETO, persona: CLAVES.PERSONA_SECRETO_V1, correo: CLAVES.CORREO_SECRETO_V1 },
      google: { memoria: crearMemoriaDeLlaves(), pedir, tiempoMaxMs: 1_000_000 },
    };
    const llamar = (ruta: "entrar" | "perdida", pedido: Record<string, unknown>) => atenderLlaveEnElObjeto({ ruta, pedido: pedido as never, sesion: null, anfitrion: "127.0.0.1", ip: "1.1.1.1" }, contexto);
    return { sql, llamar };
  }
  const desafio = async (proposito: "entrar" | "perdida") => (await emitirDesafio(proposito, T, CLAVES.SESION_SECRETO)).desafio;

  it("un token que vence mientras llegan las llaves de Google: vencido", async () => {
    const e = conEspera(120_000);
    const r = await e.llamar("entrar", { token: await token({ nonce: await desafio("entrar"), expS: T / 1000 + 60 }) });
    expect(r).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "vencido" } });
  });

  it("un token que deja de ser fresco mientras llegan las llaves: viejo", async () => {
    const e = conEspera(296_000);
    expect(await e.llamar("entrar", { token: await token({ nonce: await desafio("entrar"), iatS: T / 1000 - 5 }) })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "viejo" } });
  });

  it("un desafío que vence mientras llegan las llaves: nonce, y no se anota nada", async () => {
    const e = conEspera(301_000);
    // El token es de después de la espera: lo único que venció es el desafío.
    const r = await e.llamar("entrar", { token: await token({ nonce: await desafio("entrar"), iatS: T / 1000 + 1 }) });
    expect(r).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(e.sql.exec("SELECT COUNT(*) AS n FROM personas").toArray()).toEqual([{ n: 0 }]);
  });

  it("la persona que se anota lleva la hora de después de esperar, y la sesión, la emisión del token", async () => {
    const e = conEspera(100_000);
    const r = await e.llamar("entrar", { token: await token({ nonce: await desafio("entrar") }) });
    expect(r).toMatchObject({ estado: 200, cuerpo: { vence: T - 5_000 + SESION_MS } });
    expect(e.sql.exec("SELECT creada, ultimo FROM personas").toArray()).toEqual([{ creada: T + 100_000, ultimo: T + 100_000 }]);
  });

  it("marcar perdida: la cuenta, el corte de las sesiones y la sesión nueva con la hora de después de esperar", async () => {
    const e = conEspera(100_000);
    const persona = await personaDe("google:100000000000000000001", CLAVES.PERSONA_SECRETO_V1);
    e.sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES ('cred', ?, ?, 'pub', 'localhost', 'activa', ?, ?)",
      C1,
      persona,
      T - 1000,
      T - 1000,
    );
    const r = await e.llamar("perdida", { token: await token({ nonce: await desafio("perdida") }), cuenta: C1 });
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "perdida", vence: T + 100_000 + 1 + SESION_MS } });
    expect(e.sql.exec("SELECT actualizada FROM cuentas_llave").toArray()).toEqual([{ actualizada: T + 100_000 }]);
    expect(e.sql.exec("SELECT sesion_desde FROM personas").toArray()).toEqual([{ sesion_desde: T + 100_000 + 1 }]);
  });
});

describe("la sesión en estado, regalo y cerrar sesiones", () => {
  it("con la sesión, el estado de la persona; vencida a los 30 días", async () => {
    const m = montar();
    const sesion = await m.entrar();
    const r = await m.llamar("estado", { sesion });
    expect(r).toEqual({
      estado: 200,
      cuerpo: {
        llaves: [],
        sorteos: { quedan: 0, venceProximo: null },
        cupoMes: { sellos: 0, max: 20, liberaEn: Date.UTC(2027, 0, 1) },
        regalo: { estado: "disponible" },
        topes: { activas: 0, maxActivas: 4, puedeCrear: true, proximaEn: null },
      },
    });
    vi.setSystemTime(T + SESION_MS);
    expect(await m.llamar("estado", { sesion })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "vencida" } });
  });

  it("cerrar las sesiones corta esa y las demás de la persona; entrar otra vez da una que vale", async () => {
    const m = montar();
    const a = await m.entrar();
    vi.setSystemTime(T + 1000);
    const b = await m.entrar();
    expect((await m.llamar("cerrar-sesiones", { sesion: b })).estado).toBe(200);
    for (const s of [a, b]) {
      expect(await m.llamar("estado", { sesion: s })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
      expect(await m.llamar("regalo", { sesion: s })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
      expect(await m.llamar("cerrar-sesiones", { sesion: s })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    }
    vi.setSystemTime(T + 2000);
    const c = await m.entrar();
    expect((await m.llamar("estado", { sesion: c })).estado).toBe(200);
  });

  it("la sesión de una persona bloqueada, o de una que ya no está, queda cortada", async () => {
    const m = montar();
    const s = await m.entrar();
    m.sql.exec("UPDATE personas SET bloqueada = 1");
    expect(await m.llamar("estado", { sesion: s })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    m.sql.exec("DELETE FROM personas");
    expect(await m.llamar("regalo", { sesion: s })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
  });

  it("una sesión firmada con otro secreto no vale", async () => {
    const m = montar();
    const s = await m.entrar();
    const otro = montar({ ...ENV, SESION_SECRETO: "z".repeat(32) });
    expect(await otro.llamar("estado", { sesion: s })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "forma" } });
  });

  it("el regalo: una vez, con los sorteos de la bienvenida de la red, y el estado lo muestra", async () => {
    const m = montar();
    const s = await m.entrar();
    const r = await m.llamar("regalo", { sesion: s });
    expect(r).toEqual({ estado: 200, cuerpo: { dado: true, sorteos: 3, vence: T + 60 * 86_400_000 } });
    expect(await m.llamar("regalo", { sesion: s })).toEqual({ estado: 200, cuerpo: { dado: false, motivo: "ya" } });
    expect((await m.llamar("estado", { sesion: s })).cuerpo).toMatchObject({ sorteos: { quedan: 3, venceProximo: T + 60 * 86_400_000 }, regalo: { estado: "dado" } });
  });

  it("dos personas con el mismo correo de gmail escrito distinto: el regalo es uno solo", async () => {
    const m = montar();
    const a = await m.entrar({ sub: "1001", email: "ana.perez@gmail.com" });
    const b = await m.entrar({ sub: "1002", email: "AnaPerez+otra@gmail.com" });
    expect((await m.llamar("regalo", { sesion: a })).cuerpo).toMatchObject({ dado: true });
    expect(await m.llamar("regalo", { sesion: b })).toEqual({ estado: 200, cuerpo: { dado: false, motivo: "otro-camino" } });
    expect((await m.llamar("estado", { sesion: b })).cuerpo).toMatchObject({ regalo: { estado: "otro-camino" } });
  });

  it("el regalo cerrado (bienvenida_cerrada, la pausa de las altas o un 0 en sus frenos): cerrado en las dos rutas; al abrirlo, sale", async () => {
    for (const [clave, valor] of [
      ["bienvenida_cerrada", "1"],
      ["altas_pausadas", "1"],
      ["llave_regalo_dia", "0"],
      ["llave_regalo_hora", "0"],
    ] as const) {
      const m = montar();
      const cupos = new Cupos(m.sql);
      cupos.fijarAjuste(clave, valor, T);
      const s = await m.entrar();
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      try {
        expect(await m.llamar("regalo", { sesion: s }), clave).toEqual({ estado: 200, cuerpo: { dado: false, motivo: "cerrado" } });
        // Cerrado a propósito, no por el relleno: la bitácora no dice sinConciliar.
        expect(log).toHaveBeenCalledWith(expect.stringContaining('"evento":"llave-regalo","resultado":"cerrado"}'));
      } finally {
        log.mockRestore();
      }
      expect((await m.llamar("estado", { sesion: s })).cuerpo, clave).toMatchObject({ regalo: { estado: "cerrado" }, sorteos: { quedan: 0 } });
      cupos.fijarAjuste(clave, clave.startsWith("llave_") ? "5" : "0", T);
      expect((await m.llamar("regalo", { sesion: s })).cuerpo, clave).toMatchObject({ dado: true });
    }
  });

  it("mientras quede un regalo del proveedor sin conciliar: cerrado en las dos rutas, y la bitácora dice por qué", async () => {
    const m = montar();
    new Cupos(m.sql).otorgar({ usuario: "usr_x", cuenta: null, origen: "gratis", ref: "gratis:usr_x", sorteos: 3, dias: 60 }, T);
    const s = await m.entrar();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await m.llamar("regalo", { sesion: s })).toEqual({ estado: 200, cuerpo: { dado: false, motivo: "cerrado" } });
      expect(log).toHaveBeenCalledWith(expect.stringContaining('"evento":"llave-regalo","resultado":"cerrado","sinConciliar":1'));
    } finally {
      log.mockRestore();
    }
    expect((await m.llamar("estado", { sesion: s })).cuerpo).toMatchObject({ regalo: { estado: "cerrado" } });
    // Con su fila, como la deja el relleno o el conciliador: la escribe y lo saca de los pendientes.
    m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('sin-correo|gratis:usr_x', 'proveedor-sin-correo', 'usr_x', 'gratis:usr_x', ?)", T);
    quitarPendiente(m.sql, "gratis:usr_x");
    expect((await m.llamar("estado", { sesion: s })).cuerpo).toMatchObject({ regalo: { estado: "disponible" } });
    expect((await m.llamar("regalo", { sesion: s })).cuerpo).toMatchObject({ dado: true });
  });

  it("en la red principal, con la bienvenida apagada o sus sorteos en 0: cerrado, nunca un 500", async () => {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    const tablas = crearTablasDeLlave(sql);
    const persona = await personaDe("google:4001", CLAVES.PERSONA_SECRETO_V1);
    new Personas(sql, cupos).entrar({ persona, huella: await huellaDeCorreo("cuatro@example.org", CLAVES.CORREO_SECRETO_V1) }, T);
    const { sesion } = await emitirSesion(persona, T, CLAVES.SESION_SECRETO);
    const prueba = leerConfig(ENV as never);
    const claves = { sesion: CLAVES.SESION_SECRETO, persona: CLAVES.PERSONA_SECRETO_V1, correo: CLAVES.CORREO_SECRETO_V1 };
    for (const cfg of [
      { ...prueba, red: "mainnet" as const, bienvenida: false },
      { ...prueba, red: "mainnet" as const, bienvenida: false, bienvenidaSorteos: 0 },
      { ...prueba, bienvenidaSorteos: 0 },
    ]) {
      const contexto = { sql, tablas, cfg, reloj: () => T, cupos, claves };
      const r = await atenderLlaveEnElObjeto({ ruta: "regalo", pedido: {}, sesion, anfitrion: "127.0.0.1", ip: "1.1.1.1" }, contexto);
      expect(r).toEqual({ estado: 200, cuerpo: { dado: false, motivo: "cerrado" } });
      const e = await atenderLlaveEnElObjeto({ ruta: "estado", pedido: null, sesion, anfitrion: "127.0.0.1", ip: "1.1.1.1" }, contexto);
      expect(e.cuerpo).toMatchObject({ regalo: { estado: "cerrado" } });
    }
  });

  it("si poner al día los pendientes falla al escribir, el estado contesta igual (con el regalo cerrado) y no cambia nada", async () => {
    const TABLAS = ["derechos", "personas", "regalos_unicos", "regalos_pendientes", "conciliacion"];
    const claves = { sesion: CLAVES.SESION_SECRETO, persona: CLAVES.PERSONA_SECRETO_V1, correo: CLAVES.CORREO_SECRETO_V1 };
    /** Una persona con su sesión y un regalo del proveedor nuevo, que el estado sumaría a la lista de pendientes. */
    const armar = async () => {
      const sql = sqlDePrueba();
      const cupos = new Cupos(sql);
      const tablas = crearTablasDeLlave(sql);
      const persona = await personaDe("google:4002", CLAVES.PERSONA_SECRETO_V1);
      new Personas(sql, cupos).entrar({ persona, huella: await huellaDeCorreo("cinco@example.org", CLAVES.CORREO_SECRETO_V1) }, T);
      cupos.otorgar({ usuario: "usr_y", cuenta: null, origen: "gratis", ref: "gratis:usr_y", sorteos: 3, dias: 60 }, T);
      const { sesion } = await emitirSesion(persona, T, CLAVES.SESION_SECRETO);
      const contexto = { sql, tablas, cfg: leerConfig(ENV as never), reloj: () => T, cupos, claves };
      const estado = () => atenderLlaveEnElObjeto({ ruta: "estado", pedido: null, sesion, anfitrion: "127.0.0.1", ip: "1.1.1.1" }, contexto);
      return { sql, estado };
    };
    // Sin falla, el estado pone al día la lista: escribe el pendiente nuevo.
    const bien = await armar();
    expect((await bien.estado()).cuerpo).toMatchObject({ regalo: { estado: "cerrado" } });
    expect(bien.sql.exec("SELECT ref FROM regalos_pendientes").toArray()).toEqual([{ ref: "gratis:usr_y" }]);
    // Con esa escritura cayéndose, contesta igual.
    const mal = await armar();
    const antes = TABLAS.map((t) => mal.sql.exec(`SELECT * FROM ${t}`).toArray());
    sqlQueFallaEn(/INSERT INTO (regalos_pendientes|conciliacion)/, mal.sql);
    const e = await mal.estado();
    expect(e.estado).toBe(200);
    expect(problemaDeRespuesta("estado", e.estado, e.cuerpo)).toBeNull();
    // Falla cerrado: sin poder contar los pendientes, el regalo de la llave no se ofrece. Y nada de lo guardado cambió.
    expect(e.cuerpo).toMatchObject({ regalo: { estado: "cerrado" }, sorteos: { quedan: 0 } });
    expect(TABLAS.map((t) => mal.sql.exec(`SELECT * FROM ${t}`).toArray())).toEqual(antes);
  });

  it("con el freno del regalo lleno: 429 freno, y el estado lo dice", async () => {
    const m = montar();
    const cupos = new Cupos(m.sql);
    cupos.fijarAjuste("llave_regalo_hora", "1", T);
    const a = await m.entrar({ sub: "2001", email: "a@example.org" });
    const b = await m.entrar({ sub: "2002", email: "b@example.org" });
    expect((await m.llamar("regalo", { sesion: a })).estado).toBe(200);
    expect(await m.llamar("regalo", { sesion: b })).toEqual({ estado: 429, cuerpo: { motivo: "freno", que: "hora" } });
    expect((await m.llamar("estado", { sesion: b })).cuerpo).toMatchObject({ regalo: { estado: "freno" } });
  });

  it("el regalo cuenta por conexión y por día: una sola conexión no vacía lo de todos, y el tope se mueve en caliente", async () => {
    const m = montar();
    const cupos = new Cupos(m.sql);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const persona = (n: number) => m.entrar({ sub: `30${n}`, email: `p${n}@example.org` });
    try {
      // Cinco cuentas de Google desde el mismo grupo de direcciones.
      for (let n = 0; n < 5; n++) expect((await m.llamar("regalo", { sesion: await persona(n), ip: `10.0.0.${n + 1}` })).cuerpo, String(n)).toMatchObject({ dado: true });
      const sexta = await persona(6);
      expect(await m.llamar("regalo", { sesion: sexta, ip: "10.0.0.200" })).toEqual({ estado: 429, cuerpo: { motivo: "freno", que: "ip" } });
      expect(log).toHaveBeenCalledWith(expect.stringContaining('"evento":"llave-regalo","resultado":"freno-conexion"'));
      // El estado dice lo mismo desde esa conexión, y desde otra lo sigue ofreciendo.
      expect((await m.llamar("estado", { sesion: sexta, ip: "10.0.0.200" })).cuerpo).toMatchObject({ regalo: { estado: "freno" } });
      expect((await m.llamar("estado", { sesion: sexta, ip: "10.7.0.1" })).cuerpo).toMatchObject({ regalo: { estado: "disponible" } });
      // Otra conexión recibe el suyo: los topes de todos siguen con lugar.
      expect((await m.llamar("regalo", { sesion: await persona(7), ip: "10.7.0.1" })).cuerpo).toMatchObject({ dado: true });
      // Antes de un evento se sube, y con un 0 vuelve al de siempre.
      cupos.fijarAjuste("llave_regalo_grupo_dia", "6", T);
      expect((await m.llamar("regalo", { sesion: sexta, ip: "10.0.0.200" })).cuerpo).toMatchObject({ dado: true });
      cupos.fijarAjuste("llave_regalo_grupo_dia", "0", T);
      const octava = await persona(8);
      expect((await m.llamar("regalo", { sesion: octava, ip: "10.0.0.201" })).estado).toBe(429);
      // Se guarda cuántos por grupo y por día, nunca la dirección.
      const filas = m.sql.exec("SELECT grupo, dia, regalos, creaciones FROM frenos_ip ORDER BY regalos DESC").toArray();
      expect(filas).toEqual([
        { grupo: expect.stringMatching(/^[0-9a-f]{32}$/), dia: "2026-12-08", regalos: 6, creaciones: 0 },
        { grupo: expect.stringMatching(/^[0-9a-f]{32}$/), dia: "2026-12-08", regalos: 1, creaciones: 0 },
      ]);
      // Al día siguiente, la misma conexión vuelve a poder (con una sesión nueva).
      vi.setSystemTime(T + 86_400_000);
      expect((await m.llamar("regalo", { sesion: await persona(8), ip: "10.0.0.201" })).cuerpo).toMatchObject({ dado: true });
    } finally {
      log.mockRestore();
    }
  });

  it("pedirlo dos veces o no recibirlo no gasta el lugar de la conexión, y los topes de todos siguen mandando", async () => {
    const m = montar();
    const cupos = new Cupos(m.sql);
    const regalos = () => Number(m.sql.exec("SELECT COALESCE(SUM(regalos), 0) AS n FROM frenos_ip").toArray()[0]?.n);
    const a = await m.entrar({ sub: "4001", email: "a@example.org" });
    for (let i = 0; i < 3; i++) await m.llamar("regalo", { sesion: a, ip: "10.0.0.1" });
    expect(regalos()).toBe(1);
    cupos.fijarAjuste("llave_regalo_grupo_dia", "1000", T);
    cupos.fijarAjuste("llave_regalo_dia", "1", T);
    const b = await m.entrar({ sub: "4002", email: "b@example.org" });
    expect(await m.llamar("regalo", { sesion: b, ip: "10.0.0.2" })).toEqual({ estado: 429, cuerpo: { motivo: "freno", que: "dia" } });
    expect(regalos()).toBe(1);
  });
});

describe("marcar una cuenta perdida", () => {
  const C1 = StrKey.encodeContract(Buffer.alloc(32, 1));
  const C2 = StrKey.encodeContract(Buffer.alloc(32, 2));
  const nacer = (m: ReturnType<typeof montar>, persona: string, cuenta: string) =>
    m.sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, etiqueta, gastada, hash_interno, hash_externo, ledger_nacimiento, sobre, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', 'activa', 'celular', 1, ?, ?, 77, 'AAAA', ?, ?)",
      Buffer.from(cuenta).toString("base64url").slice(0, 20),
      cuenta,
      persona,
      Buffer.alloc(65, 4).toString("base64url"),
      "a".repeat(64),
      "b".repeat(64),
      T - 1000,
      T - 1000,
    );

  it("con un token fresco y su desafío de perdida: la cuenta queda perdida, las sesiones se cortan y vuelve una nueva", async () => {
    const m = montar();
    const vieja = await m.entrar();
    nacer(m, m.persona(), C1);
    expect((await m.llamar("estado", { sesion: vieja })).cuerpo).toMatchObject({
      llaves: [{ cuenta: C1, estado: "activa", etiqueta: "celular", rpId: "localhost", nacimiento: { hash: "b".repeat(64), hashInterno: "a".repeat(64), ledger: 77, sobre: "AAAA" } }],
      // Son dos por día: con una de hoy, todavía puede preparar otro aparato.
      topes: { activas: 1, puedeCrear: true },
    });
    vi.setSystemTime(T + 1000);
    const r = await m.llamar("perdida", { cuerpo: { token: await token({ nonce: await m.desafio("perdida") }), cuenta: C1 } });
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "perdida" } });
    expect(await m.llamar("estado", { sesion: vieja })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    const nueva = String(r.cuerpo.sesion);
    expect((await m.llamar("estado", { sesion: nueva })).cuerpo).toMatchObject({ llaves: [{ cuenta: C1, estado: "perdida" }], topes: { activas: 0 } });
    // Otra vez, igual: idempotente, con otra sesión.
    const otra = await m.llamar("perdida", { cuerpo: { token: await token({ nonce: await m.desafio("perdida") }), cuenta: C1 } });
    expect(otra).toMatchObject({ estado: 200, cuerpo: { estado: "perdida" } });
  });

  it("el mismo pedido otra vez (se perdió la respuesta): el mismo 200 con otra sesión, sin cortar ni gastar nada", async () => {
    const m = montar();
    const vieja = await m.entrar();
    nacer(m, m.persona(), C1);
    vi.setSystemTime(T + 1000);
    const pedido = { token: await token({ nonce: await m.desafio("perdida") }), cuenta: C1 };
    const r = await m.llamar("perdida", { cuerpo: pedido });
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "perdida" } });
    const antes = ["personas", "cuentas_llave", "desafios"].map((t) => m.sql.exec(`SELECT * FROM ${t}`).toArray());
    vi.setSystemTime(T + 2000);
    const otra = await m.llamar("perdida", { cuerpo: pedido });
    expect(otra).toMatchObject({ estado: 200, cuerpo: { estado: "perdida" } });
    expect(otra.cuerpo.sesion).not.toBe(r.cuerpo.sesion);
    // Nada escrito: ni la persona (ni su corte de sesiones), ni la cuenta, ni otro desafío gastado.
    expect(["personas", "cuentas_llave", "desafios"].map((t) => m.sql.exec(`SELECT * FROM ${t}`).toArray())).toEqual(antes);
    // Las dos sesiones nuevas valen; la de antes del primer pedido sigue cortada.
    expect((await m.llamar("estado", { sesion: String(r.cuerpo.sesion) })).estado).toBe(200);
    expect((await m.llamar("estado", { sesion: String(otra.cuerpo.sesion) })).estado).toBe(200);
    expect(await m.llamar("estado", { sesion: vieja })).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
  });

  it("cualquier otra repetición del desafío de perdida sigue en 401 nonce", async () => {
    const m = montar();
    await m.entrar({ sub: "6001", email: "seis@example.org" });
    const ana = m.persona();
    nacer(m, ana, C1);
    nacer(m, ana, C2);
    const repetida = { estado: 401, cuerpo: { motivo: "token", razon: "nonce" } };
    const d1 = await m.desafio("perdida");
    expect((await m.llamar("perdida", { cuerpo: { token: await token({ sub: "6001", nonce: d1 }), cuenta: C1 } })).estado).toBe(200);
    // La otra cuenta, perdida con su propio pedido: el desafío del primero no sirve para ella.
    expect((await m.llamar("perdida", { cuerpo: { token: await token({ sub: "6001", nonce: await m.desafio("perdida") }), cuenta: C2 } })).estado).toBe(200);
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ sub: "6001", nonce: d1 }), cuenta: C2 } })).toEqual(repetida);
    // Otra persona con un token que trae el mismo desafío: tampoco.
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ sub: "6002", email: "otra@example.org", nonce: d1 }), cuenta: C1 } })).toEqual(repetida);
    // Un pedido que no marcó nada (la cuenta era de otra) no deja repetición: su desafío queda gastado.
    const d2 = await m.desafio("perdida");
    expect((await m.llamar("perdida", { cuerpo: { token: await token({ sub: "6002", email: "otra@example.org", nonce: d2 }), cuenta: C1 } })).estado).toBe(403);
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ sub: "6002", email: "otra@example.org", nonce: d2 }), cuenta: C1 } })).toEqual(repetida);
  });

  it("la repetición no vale si algo cortó las sesiones después del primer pedido, ni con la persona bloqueada", async () => {
    const repetida = { estado: 401, cuerpo: { motivo: "token", razon: "nonce" } };
    /** Una persona con dos cuentas que marca perdida la primera: el pedido, para repetirlo, y la sesión que recibió. */
    const primero = async () => {
      const m = montar();
      await m.entrar({ sub: "8001", email: "ocho@example.org" });
      nacer(m, m.persona(), C1);
      nacer(m, m.persona(), C2);
      vi.setSystemTime(T + 1000);
      const pedido = { token: await token({ sub: "8001", email: "ocho@example.org", nonce: await m.desafio("perdida") }), cuenta: C1 };
      const r = await m.llamar("perdida", { cuerpo: pedido });
      expect(r.estado).toBe(200);
      vi.setSystemTime(T + 2000);
      return { m, pedido, sesion: String(r.cuerpo.sesion) };
    };
    // Cerró todas sus sesiones (lo que se hace al sospechar que alguien copió algo): la repetición ya no da una.
    const a = await primero();
    expect(await a.m.llamar("cerrar-sesiones", { sesion: a.sesion })).toEqual({ estado: 200, cuerpo: {} });
    vi.setSystemTime(T + 3000);
    expect(await a.m.llamar("perdida", { cuerpo: a.pedido })).toEqual(repetida);
    // Marcó otra cuenta perdida, que también corta: tampoco.
    const b = await primero();
    expect((await b.m.llamar("perdida", { cuerpo: { token: await token({ sub: "8001", email: "ocho@example.org", nonce: await b.m.desafio("perdida") }), cuenta: C2 } })).estado).toBe(200);
    vi.setSystemTime(T + 3000);
    expect(await b.m.llamar("perdida", { cuerpo: b.pedido })).toEqual(repetida);
    // Bloqueada después del primer pedido: tampoco.
    const c = await primero();
    c.m.sql.exec("UPDATE personas SET bloqueada = 1");
    expect(await c.m.llamar("perdida", { cuerpo: c.pedido })).toEqual(repetida);
    // Sin nada en el medio, sigue el mismo 200.
    const d = await primero();
    expect(await d.m.llamar("perdida", { cuerpo: d.pedido })).toMatchObject({ estado: 200, cuerpo: { estado: "perdida" } });
  });

  it("una cuenta que todavía se está creando: 409 creando, su fila igual, las sesiones sin cortar y sin sesión nueva", async () => {
    const m = montar();
    const vieja = await m.entrar();
    nacer(m, m.persona(), C1);
    // Una que se está creando todavía no tiene nacimiento.
    m.sql.exec("UPDATE cuentas_llave SET estado = 'creando', gastada = 0, hash_interno = NULL, hash_externo = NULL, ledger_nacimiento = NULL, sobre = NULL");
    const antes = m.sql.exec("SELECT * FROM cuentas_llave").toArray();
    vi.setSystemTime(T + 1000);
    const pedido = { token: await token({ nonce: await m.desafio("perdida") }), cuenta: C1 };
    const r = await m.llamar("perdida", { cuerpo: pedido });
    expect(r).toEqual({ estado: 409, cuerpo: { motivo: "creando" } });
    expect(m.sql.exec("SELECT * FROM cuentas_llave").toArray()).toEqual(antes);
    expect((await m.llamar("estado", { sesion: vieja })).estado).toBe(200);
    // El mismo pedido otra vez: su desafío ya se gastó y no marcó nada, así que 401 nonce (hace falta uno nuevo).
    expect(await m.llamar("perdida", { cuerpo: pedido })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    // Una rechazada nunca llegó a existir: sin-llave.
    m.sql.exec("UPDATE cuentas_llave SET estado = 'rechazada'");
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ nonce: await m.desafio("perdida") }), cuenta: C1 } })).toEqual({ estado: 404, cuerpo: { motivo: "sin-llave" } });
  });

  it("una persona bloqueada: 403 bloqueada, sin marcar nada, sin cortar sesiones, sin sesión nueva y sin tocar su fila", async () => {
    const m = montar();
    await m.entrar({ sub: "5001", email: "bloq@example.org" });
    nacer(m, m.persona(), C1);
    m.sql.exec("UPDATE personas SET bloqueada = 1");
    const antes = m.sql.exec("SELECT * FROM personas").toArray();
    vi.setSystemTime(T + 5000);
    // Con otro correo en el token: tampoco cambia la huella guardada.
    const r = await m.llamar("perdida", { cuerpo: { token: await token({ sub: "5001", email: "otro@example.org", nonce: await m.desafio("perdida") }), cuenta: C1 } });
    expect(r).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
    expect(m.sql.exec("SELECT estado, actualizada FROM cuentas_llave").toArray()).toEqual([{ estado: "activa", actualizada: T - 1000 }]);
    expect(m.sql.exec("SELECT * FROM personas").toArray()).toEqual(antes);
    // Antes de mirar la cuenta: con una ajena o una que no existe, también bloqueada.
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ sub: "5001", nonce: await m.desafio("perdida") }), cuenta: C2 } })).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
  });

  it("la cuenta de otra persona: ajena; una que no es de la llave: sin-llave; el desafío de entrar no sirve", async () => {
    const m = montar();
    await m.entrar({ sub: "3001", email: "duena@example.org" });
    nacer(m, m.persona(), C1);
    const intrusa = await token({ sub: "3002", email: "otra@example.org", nonce: await m.desafio("perdida") });
    expect(await m.llamar("perdida", { cuerpo: { token: intrusa, cuenta: C1 } })).toEqual({ estado: 403, cuerpo: { motivo: "ajena" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "activa" }]);
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ sub: "3001", email: "duena@example.org", nonce: await m.desafio("perdida") }), cuenta: C2 } })).toEqual({
      estado: 404,
      cuerpo: { motivo: "sin-llave" },
    });
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ sub: "3001", email: "duena@example.org", nonce: await m.desafio("entrar") }), cuenta: C1 } })).toEqual({
      estado: 401,
      cuerpo: { motivo: "token", razon: "nonce" },
    });
    expect(await m.llamar("perdida", { cuerpo: { token: await token({ sub: "3001", nonce: await m.desafio("perdida"), iatS: T / 1000 - 301 }), cuenta: C1 } })).toEqual({
      estado: 401,
      cuerpo: { motivo: "token", razon: "viejo" },
    });
  });
});
