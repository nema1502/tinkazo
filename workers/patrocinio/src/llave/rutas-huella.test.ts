/**
 * Entrar con la huella, de punta a punta por el Worker y el objeto, sin Cloudflare y sin Google: los tokens se firman acá y la llave es de
 * programa, con su firma de verdad.
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERRORES_DE_HUELLA, aBase64url, deBase64url, leerDesafioDeHuella, leerEntradaConHuella, leerMotivoDeHuella, loQueSeFirma } from "../../../../src/entrar-con-la-huella/contrato";
import { perfilDelToken } from "../../../../src/ingreso/perfil";
import { sujetoDelToken } from "../../../../src/llave/aparato";
import { type Autenticador, autenticadorDePrograma } from "../../../../src/llave/ayuda-de-pruebas";
import * as portero from "../../../../src/llave/contrato-portero";
import { derA64, resumenDeEntrada } from "../../../../src/llave/firma";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { registroDePrueba } from "./crear-prueba";
import { emitirDesafio } from "./desafio";
import { comprobarFirmaDelSello } from "./firma-webauthn";
import { URL_DE_LLAVES_DE_GOOGLE } from "./identidad-google";
import { personaDe } from "./personas";
import { Formas, crearTablaDeFormas, personaDelCorreo, sujetoDelCorreo } from "./formas-de-entrar";
import { descifrarQuien, nombreDelToken } from "./quien-entra";
import { sujetoDelPase } from "./pase-del-premio";
import { DESAFIOS_DE_HUELLA_HORA, ENTRADAS_CON_HUELLA_HORA, GRACIA_PARA_CONFIRMAR_MS, VIGENCIA_DEL_FRENO_MS, atenderHuella, olvidarFrenosDeHuella } from "./rutas-huella";
import { FILA, llamadaCualquiera } from "./sellar-prueba";
import { SESION_MS, SESION_PARA_CREAR_MS } from "./sesion";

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
const SORTEADORA = Keypair.random();
const DESPLEGADOR = Keypair.random();
const ENTORNO = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  HUELLA_ENTRA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: DESPLEGADOR.publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: DESPLEGADOR.secret(),
  CUENTA_PATROCINADORA: Keypair.random().publicKey(),
  CLAVE_PATROCINADOR: Keypair.random().secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
};
const T = Date.UTC(2027, 0, 1, 12, 0, 0);
const MINUTO = 60_000;
const NOMBRE = "  Ana María Ñandú 🦙 ";

const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const JWK = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "llave-1", alg: "RS256", use: "sig" };
vi.stubGlobal("fetch", async (url: string | URL | Request) => {
  if (String(url instanceof Request ? url.url : url) === URL_DE_LLAVES_DE_GOOGLE) return new Response(JSON.stringify({ keys: [JWK] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } });
  throw new Error("sin-red-en-la-prueba");
});
afterAll(() => vi.unstubAllGlobals());

let lineas: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  olvidarFrenosDeHuella();
  lineas = [];
  vi.spyOn(console, "log").mockImplementation((l) => void lineas.push(String(l)));
  vi.spyOn(console, "error").mockImplementation((l) => void lineas.push(String(l)));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const pasa = (ms: number) => vi.setSystemTime(Date.now() + ms);

const parte = (o: unknown) => aBase64url(new TextEncoder().encode(JSON.stringify(o)));
async function token(o: { sub: string; nonce: string; nombre?: string | undefined }): Promise<string> {
  const s = Math.floor(Date.now() / 1000);
  const entrada = `${parte({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${parte({ iss: "https://accounts.google.com", aud: CLIENTE, sub: o.sub, email: `p${o.sub}@example.org`, email_verified: true, name: o.nombre ?? NOMBRE, picture: "https://example.org/foto.png", iat: s, exp: s + 3000, nonce: o.nonce })}`;
  return `${entrada}.${aBase64url(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, new TextEncoder().encode(entrada))))}`;
}

const aparato = (semilla: string, o: { origen?: string; rpId?: string; firmaMala?: boolean; banderas?: number } = {}): Autenticador => autenticadorDePrograma({ semilla, rpId: "localhost", origen: SITIO, ...o });

type Contestado = { estado: number; cuerpo: Record<string, unknown>; texto: string; cabeceras: Record<string, string> };

function montar(o: { env?: Record<string, unknown>; sql?: ReturnType<typeof sqlDePrueba> } = {}) {
  const sql = o.sql ?? sqlDePrueba();
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <R>(fn: () => R): R => sql.transaccion(fn),
      getAlarm: async () => null,
      setAlarm: async () => undefined,
    },
  };
  const env: Record<string, unknown> = { ...ENTORNO, ...o.env };
  const objeto = new Patrocinio(ctx as never, env as never);
  const delObjeto = vi.spyOn(objeto, "huella");
  env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  const crudo = async (camino: string, x: { cuerpo?: unknown; metodo?: string; origen?: string | null; sesion?: string; ip?: string; host?: string } = {}): Promise<Contestado> => {
    const metodo = x.metodo ?? "POST";
    const headers: Record<string, string> = { "CF-Connecting-IP": x.ip ?? "190.129.5.5" };
    if (x.origen !== null) headers.Origin = x.origen ?? SITIO;
    if (x.sesion) headers.Authorization = `Bearer ${x.sesion}`;
    const esperas: Promise<unknown>[] = [];
    const cuerpo = typeof x.cuerpo === "string" ? x.cuerpo : JSON.stringify(x.cuerpo ?? {});
    const r = await trabajador.fetch(new Request(`http://${x.host ?? "127.0.0.1:8793"}${camino}`, { method: metodo, headers, ...(metodo === "POST" ? { body: cuerpo } : {}) }), env as never, { waitUntil: (p: Promise<unknown>) => void esperas.push(p) } as never);
    await Promise.all(esperas);
    const texto = await r.text();
    return { estado: r.status, texto, cuerpo: (texto ? JSON.parse(texto) : null) as Record<string, unknown>, cabeceras: Object.fromEntries(r.headers.entries()) };
  };
  const HUELLA = "/v1/llave/huella";
  const desafio = async (): Promise<string> => {
    const r = await crudo(HUELLA, { metodo: "GET" });
    expect(leerDesafioDeHuella(r.cuerpo), r.texto).not.toBeNull();
    return String(r.cuerpo.desafio);
  };
  /** Lo que arma la página con lo que contesta la llave. */
  const firmado = async (a: Autenticador, d: string, x: { nueva?: boolean; firma?: Uint8Array<ArrayBuffer> } = {}) => {
    const c = (await a.get({ publicKey: { challenge: x.firma ?? (await loQueSeFirma(d)) } })) as PublicKeyCredential;
    const r = c.response as AuthenticatorAssertionResponse;
    const b = (y: ArrayBuffer) => aBase64url(new Uint8Array(y));
    return { desafio: d, credentialId: c.id, authenticatorData: b(r.authenticatorData), clientDataJSON: b(r.clientDataJSON), firma: b(r.signature), nueva: x.nueva ?? false };
  };
  const mandar = async (cuerpo: unknown): Promise<Contestado> => {
    const r = await crudo(HUELLA, { cuerpo });
    if (r.estado === 200) expect(leerEntradaConHuella(r.cuerpo), r.texto).not.toBeNull();
    else expect(leerMotivoDeHuella(r.estado, r.cuerpo), r.texto).not.toBeNull();
    return r;
  };
  const conHuella = async (a: Autenticador, x: { nueva?: boolean } = {}) => mandar(await firmado(a, await desafio(), x));
  const pedirDesafio = async (proposito: string) => String((await crudo("/v1/llave/desafio", { cuerpo: { proposito } })).cuerpo.desafio);
  const conGoogle = async (sub = "1001", nombre?: string) => {
    const t = await token({ sub, nombre, nonce: await pedirDesafio("entrar") });
    return { ...(await crudo("/v1/llave/entrar", { cuerpo: { token: t } })), token: t };
  };
  const personaDel = (sub: string) => personaDe(`google:${sub}`, ENTORNO.PERSONA_SECRETO_V1);
  let n = 0;
  /** La cuenta de sellar de `a`, a nombre de quien tiene ese Google. */
  const preparar = async (a: Autenticador, x: { sub?: string; estado?: string; sello?: number | null; pub?: Uint8Array } = {}) => {
    const cuenta = StrKey.encodeContract(Buffer.alloc(32, ++n));
    sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, ultimo_sello, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', ?, 1, ?, ?, ?)",
      aBase64url(a.credencial), cuenta, await personaDel(x.sub ?? "1001"), aBase64url(x.pub ?? a.llave), x.estado ?? "activa", x.sello ?? null, T + n, T,
    );
    return cuenta;
  };
  const ajuste = (clave: string, valor: string) => sql.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES (?, ?, 0) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor", clave, valor);
  const filas = (consulta: string) => sql.exec(consulta).toArray();
  return { sql, env, objeto, delObjeto, crudo, desafio, firmado, mandar, conHuella, pedirDesafio, conGoogle, personaDel, preparar, ajuste, filas };
}
const cargaDe = (sesion: unknown) => JSON.parse(Buffer.from(String(sesion).split(".")[1] ?? "", "base64url").toString()) as { p: string; i: number; e: number };
const resultado = (r: Contestado) => [r.estado, r.cuerpo.motivo];

describe("el contrato de la huella", () => {
  it("sus dos funciones de base64url dan lo mismo que las del contrato del portero", () => {
    for (let n = 0; n < 70; n++) {
      const b = crypto.getRandomValues(new Uint8Array(n));
      expect(aBase64url(b)).toBe(portero.aBase64url(b));
      expect(deBase64url(aBase64url(b))).toEqual(b);
    }
    for (const mal of ["", "A", "AB", "AA", "AAA=", "A A", "á", "AAAA+", "-_-_", "AAB", null, 3, undefined]) expect(deBase64url(mal), String(mal)).toEqual(portero.deBase64url(mal));
  });

  it("lo que se firma al entrar no es el desafío: lleva su propio prefijo", async () => {
    const d = aBase64url(new Uint8Array(32).fill(7));
    const esperado = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`tinkazo.entrar.v1:${d}`)));
    expect(await loQueSeFirma(d)).toEqual(esperado);
  });
});

describe("entrar con la huella", () => {
  it("abre la cuenta de quien la preparó, con su sujeto y su nombre, los mismos que da Google", async () => {
    const m = montar();
    const a = aparato("ana");
    const g = await m.conGoogle();
    expect(g.estado, g.texto).toBe(200);
    await m.preparar(a);
    pasa(10 * MINUTO);
    const r = await m.conHuella(a);
    expect(r.estado, r.texto).toBe(200);
    expect(r.cuerpo.sujeto).toBe(await sujetoDelToken(g.token));
    expect(r.cuerpo.nombre).toBe("Ana María Ñandú 🦙");
    expect(r.cuerpo.nombre).toBe(perfilDelToken(g.token)?.nombre);
    expect(Object.keys(r.cuerpo).sort()).toEqual(["nombre", "sesion", "sujeto", "vence"]);
    const carga = cargaDe(r.cuerpo.sesion);
    expect(carga.p).toBe(await m.personaDel("1001"));
    expect(r.cuerpo.vence).toBe(carga.i + SESION_MS);
    // Y esa sesión sirve: el estado contesta lo suyo.
    const e = await m.crudo("/v1/llave/estado", { metodo: "GET", sesion: String(r.cuerpo.sesion) });
    expect(e.estado, e.texto).toBe(200);
    expect(JSON.stringify(e.cuerpo.llaves)).toContain(aBase64url(a.credencial));
  });

  it("no cambia la huella del correo ni cuándo nació la persona, y anota la entrada", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    const antes = m.filas("SELECT * FROM personas")[0];
    pasa(10 * MINUTO);
    expect((await m.conHuella(a)).estado).toBe(200);
    expect(m.filas("SELECT * FROM personas")).toEqual([{ ...antes, ultimo: T + 10 * MINUTO }]);
  });

  it("el GET no llega al objeto y no escribe nada", async () => {
    const m = montar();
    const d = await m.desafio();
    expect(deBase64url(d)).toHaveLength(32);
    expect(m.delObjeto).not.toHaveBeenCalled();
    expect(m.filas("SELECT * FROM desafios")).toEqual([]);
  });

  it("dos personas en la misma compu: cada llave abre la suya", async () => {
    const m = montar();
    const [ana, beto] = [aparato("ana"), aparato("beto")];
    const [ga, gb] = [await m.conGoogle("1001", "Ana"), await m.conGoogle("2002", "Beto")];
    await m.preparar(ana);
    await m.preparar(beto, { sub: "2002" });
    pasa(10 * MINUTO);
    const [ra, rb] = [await m.conHuella(ana), await m.conHuella(beto)];
    expect([ra.cuerpo.nombre, rb.cuerpo.nombre]).toEqual(["Ana", "Beto"]);
    expect([ra.cuerpo.sujeto, rb.cuerpo.sujeto]).toEqual([await sujetoDelToken(ga.token), await sujetoDelToken(gb.token)]);
  });

  it("la misma credencial en dos filas: vale solo la cuenta de la llave que firmó", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle("1001", "Ana");
    await m.conGoogle("6666", "Quien copia");
    // Alguien anotó antes la credencial de Ana con otra llave.
    await m.preparar(a, { sub: "6666", pub: aparato("otra").llave, sello: T });
    await m.preparar(a);
    pasa(10 * MINUTO);
    const r = await m.conHuella(a);
    expect(r.cuerpo.nombre).toBe("Ana");
    expect(cargaDe(r.cuerpo.sesion).p).toBe(await m.personaDel("1001"));
  });
});

describe("lo que no abre", () => {
  async function conAna(o: Parameters<typeof montar>[0] = {}) {
    const m = montar(o);
    const a = aparato("ana");
    await m.conGoogle();
    const cuenta = await m.preparar(a);
    pasa(10 * MINUTO);
    return { ...m, a, cuenta };
  }

  it("el mismo desafío dos veces: la segunda no entra, y no dice nada de la llave", async () => {
    const m = await conAna();
    const p = await m.firmado(m.a, await m.desafio());
    expect((await m.mandar(p)).estado).toBe(200);
    expect(resultado(await m.mandar(p))).toEqual([401, "otra-vez"]);
    // Ni con otra llave: se mira antes que ella.
    expect(resultado(await m.mandar({ ...(await m.firmado(aparato("nadie"), p.desafio)) }))).toEqual([401, "otra-vez"]);
  });

  it("dos pedidos a la vez con el mismo desafío: entra uno solo", async () => {
    const m = await conAna();
    const p = await m.firmado(m.a, await m.desafio());
    const r = await Promise.all([m.mandar(p), m.mandar(p), m.mandar(p)]);
    expect(r.map((x) => x.estado).sort()).toEqual([200, 401, 401]);
  });

  it("un desafío vencido, de otro propósito o inventado: otra-vez, sin llegar al objeto", async () => {
    const m = await conAna();
    const viejo = await m.firmado(m.a, await m.desafio());
    pasa(5 * MINUTO + 1000);
    const deEntrar = await m.firmado(m.a, await m.pedirDesafio("entrar"));
    const inventado = await m.firmado(m.a, aBase64url(crypto.getRandomValues(new Uint8Array(32))));
    const deOtroSecreto = await m.firmado(m.a, (await emitirDesafio("huella", Date.now(), "x".repeat(32))).desafio);
    for (const p of [viejo, deEntrar, inventado, deOtroSecreto]) expect(resultado(await m.mandar(p))).toEqual([401, "otra-vez"]);
    expect(m.delObjeto).not.toHaveBeenCalled();
    // Y la buena sigue abriendo.
    expect((await m.conHuella(m.a)).estado).toBe(200);
  });

  it("el desafío de la huella no sirve como nonce de Google, ni al revés", async () => {
    const m = await conAna();
    const t = await token({ sub: "1001", nonce: await m.desafio() });
    expect((await m.crudo("/v1/llave/entrar", { cuerpo: { token: t } })).cuerpo).toEqual({ motivo: "token", razon: "nonce" });
  });

  it("una llave que no conoce, una firma que no da, otro sitio u otro dominio: siempre la misma respuesta", async () => {
    const m = await conAna();
    const d = await m.desafio();
    const buena = await m.firmado(m.a, d);
    const malas = [
      await m.firmado(aparato("nadie"), d),
      await m.firmado(aparato("ana", { firmaMala: true }), d),
      await m.firmado(aparato("ana", { origen: "https://tinkazo.example" }), d),
      await m.firmado(aparato("ana", { origen: "http://localhost:4174" }), d),
      await m.firmado(aparato("ana", { rpId: "tinkazo.example" }), d),
      // Firmó el desafío tal cual, sin el prefijo.
      await m.firmado(m.a, d, { firma: deBase64url(d) as Uint8Array<ArrayBuffer> }),
      // La firma de otra persona con la credencial de Ana.
      { ...(await m.firmado(aparato("nadie"), d)), credentialId: buena.credentialId },
    ];
    for (const [i, p] of malas.entries()) {
      const r = await m.mandar(p);
      expect(r.estado, String(i)).toBe(401);
      expect(r.texto, String(i)).toBe('{"motivo":"no-abre"}');
    }
    // Nada de eso gastó el desafío.
    expect((await m.mandar(buena)).estado).toBe(200);
  });

  it("sin que la persona se haya verificado (solo presencia) no abre", async () => {
    const m = await conAna();
    const p = await m.firmado(m.a, await m.desafio());
    const datos = deBase64url(p.authenticatorData) as Uint8Array;
    datos[32] = 0x01;
    expect(resultado(await m.mandar({ ...p, authenticatorData: aBase64url(datos) }))).toEqual([401, "no-abre"]);
  });

  it("un aparato que se sacó lo dice, solo con su firma buena", async () => {
    const m = await conAna();
    m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida'");
    expect(resultado(await m.conHuella(m.a))).toEqual([403, "sacada"]);
    expect(resultado(await m.conHuella(aparato("ana", { firmaMala: true })))).toEqual([401, "no-abre"]);
  });

  it("una cuenta en cualquier otro estado contesta como una que no se conoce", async () => {
    const m = await conAna();
    for (const estado of ["creando", "alterada", "rechazada"]) {
      m.sql.exec("UPDATE cuentas_llave SET estado = ?", estado);
      expect(resultado(await m.conHuella(m.a)), estado).toEqual([401, "no-abre"]);
    }
  });

  it("una persona bloqueada no entra, y su fila no cambia", async () => {
    const m = await conAna();
    m.sql.exec("UPDATE personas SET bloqueada = 1");
    const antes = m.filas("SELECT * FROM personas");
    expect(resultado(await m.conHuella(m.a))).toEqual([403, "bloqueada"]);
    expect(m.filas("SELECT * FROM personas")).toEqual(antes);
  });

  it("la cuenta que se saca mientras se comprueba la firma no abre", async () => {
    const m = await conAna();
    const p = await m.firmado(m.a, await m.desafio());
    const verificar = crypto.subtle.verify.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "verify").mockImplementation(async (...x: Parameters<SubtleCrypto["verify"]>) => {
      const r = await verificar(...x);
      m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida'");
      return r;
    });
    expect(resultado(await m.mandar(p))).toEqual([403, "sacada"]);
  });
});

describe("las tres reglas que cuidan la cuenta", () => {
  it("1. con una sesión recién nacida de la huella no se suma otra llave", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    const r = await m.conHuella(a);
    expect(Date.now() - cargaDe(r.cuerpo.sesion).i).toBe(SESION_PARA_CREAR_MS + 1);
    const fabricada = await registroDePrueba();
    const c = await m.crudo("/v1/llave/crear", { sesion: String(r.cuerpo.sesion), cuerpo: { ...fabricada.pedido, etiqueta: "compu" } });
    expect([c.estado, c.cuerpo]).toEqual([401, { motivo: "sesion", razon: "vieja" }]);
    expect(m.filas("SELECT * FROM cuentas_llave")).toHaveLength(1);
  });

  it("2. después de Salir en todos la huella no abre hasta pasar por Google, y después sí", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    const sesion = String((await m.conHuella(a)).cuerpo.sesion);
    expect((await m.crudo("/v1/llave/cerrar-sesiones", { sesion })).estado).toBe(200);
    pasa(10 * MINUTO);
    const p = await m.firmado(a, await m.desafio());
    expect(resultado(await m.mandar(p))).toEqual([409, "falta-google"]);
    // No gastó el desafío: con el mismo sigue contestando lo mismo, y lo que firmó sirve para confirmar.
    expect(resultado(await m.mandar(p))).toEqual([409, "falta-google"]);
    pasa(1000);
    const g = await m.conGoogle();
    expect((await m.mandar({ ...p, sesion: String(g.cuerpo.sesion) })).estado).toBe(200);
    expect((await m.conHuella(a)).estado).toBe(200);
  });

  it("2. un Google en el celular no le abre la puerta a la compu prestada: cada llave lo pide en su aparato", async () => {
    const m = montar();
    const [celular, prestada] = [aparato("celular"), aparato("prestada")];
    const g = await m.conGoogle();
    await m.preparar(celular);
    await m.preparar(prestada);
    pasa(10 * MINUTO);
    expect((await m.crudo("/v1/llave/cerrar-sesiones", { sesion: String(g.cuerpo.sesion) })).estado).toBe(200);
    pasa(10 * MINUTO);
    const firmado = await m.firmado(celular, await m.desafio());
    expect(resultado(await m.mandar(firmado))).toEqual([409, "falta-google"]);
    const nueva = String((await m.conGoogle()).cuerpo.sesion);
    expect((await m.mandar({ ...firmado, sesion: nueva })).estado).toBe(200);
    for (const _ of [1, 2]) {
      expect((await m.conHuella(celular)).estado).toBe(200);
      expect(resultado(await m.conHuella(prestada))).toEqual([409, "falta-google"]);
      // Ni con otro Google más en el celular, ni pasado un mes.
      await m.conGoogle();
      pasa(31 * 24 * 60 * MINUTO);
    }
  });

  it("2. la llave que se copia a otros aparatos no vuelve a abrir nunca, tampoco al confirmar en uno: el prestado tiene la misma", async () => {
    // Puede copiarse, y ya copiada.
    for (const banderas of [0x0d, 0x1d]) {
      const m = montar();
      const llave = aparato(`en-la-cuenta-${banderas}`, { banderas });
      const g = await m.conGoogle();
      await m.preparar(llave);
      pasa(10 * MINUTO);
      expect((await m.conHuella(llave)).estado).toBe(200);
      expect((await m.crudo("/v1/llave/cerrar-sesiones", { sesion: String(g.cuerpo.sesion) })).estado).toBe(200);
      pasa(10 * MINUTO);
      const enElCelular = await m.firmado(llave, await m.desafio());
      expect(resultado(await m.mandar(enElCelular))).toEqual([409, "siempre-google"]);
      const sesion = String((await m.conGoogle()).cuerpo.sesion);
      // Lo que manda la página después de ese Google. En la compu prestada la firma es de la misma llave.
      expect(resultado(await m.mandar({ ...enElCelular, sesion }))).toEqual([409, "siempre-google"]);
      expect(resultado(await m.conHuella(llave)), "en la compu prestada").toEqual([409, "siempre-google"]);
      await m.conGoogle();
      pasa(31 * 24 * 60 * MINUTO);
      expect(resultado(await m.conHuella(llave))).toEqual([409, "siempre-google"]);
      // Preparar el aparato otra vez le da una llave nueva, sin esa marca. La de antes sigue sin abrir.
      const otra = aparato(`otra-vez-${banderas}`, { banderas });
      await m.preparar(otra);
      expect((await m.conHuella(otra)).estado).toBe(200);
      expect(resultado(await m.conHuella(llave))).toEqual([409, "siempre-google"]);
    }
  });

  it("2. confirmar pide una sesión vigente de esa misma persona: ni la de antes del corte, ni la de otra, ni una inventada", async () => {
    const m = montar();
    const a = aparato("ana");
    const vieja = String((await m.conGoogle()).cuerpo.sesion);
    const ajena = String((await m.conGoogle("2002", "Beto")).cuerpo.sesion);
    await m.preparar(a);
    pasa(10 * MINUTO);
    await m.crudo("/v1/llave/cerrar-sesiones", { sesion: vieja });
    pasa(1000);
    const buena = String((await m.conGoogle()).cuerpo.sesion);
    for (const sesion of [vieja, ajena, `tk1.e30.${"A".repeat(43)}`]) expect(resultado(await m.mandar({ ...(await m.firmado(a, await m.desafio())), sesion })), sesion.slice(0, 20)).toEqual([409, "falta-google"]);
    // Y la sesión sola, sin la firma de esa llave, tampoco.
    expect(resultado(await m.mandar({ ...(await m.firmado(aparato("ana", { firmaMala: true }), await m.desafio())), sesion: buena }))).toEqual([401, "no-abre"]);
    expect(resultado(await m.conHuella(a))).toEqual([409, "falta-google"]);
    for (const sesion of ["", "tk1.a", 3, null]) expect(resultado(await m.crudo("/v1/llave/huella", { cuerpo: { ...(await m.firmado(a, await m.desafio())), sesion } }))).toEqual([400, "forma"]);
  });

  it("2. si la marca no se puede escribir, cerrar las sesiones sale igual y la huella no abre hasta el próximo Google", async () => {
    const m = montar({ sql: sqlQueFallaEn(/INSERT OR IGNORE INTO llaves_piden_google \(cuenta\) SELECT cuenta /) });
    const a = aparato("ana");
    const g = await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    expect((await m.crudo("/v1/llave/cerrar-sesiones", { sesion: String(g.cuerpo.sesion) })).estado).toBe(200);
    expect(resultado(await m.conHuella(a))).toEqual([409, "falta-google"]);
    expect(lineas.join("\n")).toContain("llaves-piden-google");
  });

  it("2. un Salir en todos hecho con esto apagado sigue valiendo el día que se prende: la compu prestada no abre con el Google del celular", async () => {
    const m = montar({ env: { HUELLA_ENTRA: "0" } });
    const [celular, prestada, otra] = [aparato("celular"), aparato("prestada"), aparato("otra")];
    const g = await m.conGoogle();
    await m.preparar(celular);
    await m.preparar(prestada);
    await m.conGoogle("2002", "Beto");
    await m.preparar(otra, { sub: "2002" });
    pasa(10 * MINUTO);
    expect((await m.crudo("/v1/llave/cerrar-sesiones", { sesion: String(g.cuerpo.sesion) })).estado).toBe(200);
    expect(m.filas("SELECT cuenta FROM llaves_piden_google")).toHaveLength(2);
    // Se prende otro día.
    pasa(24 * 60 * MINUTO);
    const n = montar({ sql: m.sql });
    const firmado = await n.firmado(celular, await n.desafio());
    expect(resultado(await n.mandar(firmado))).toEqual([409, "falta-google"]);
    const nueva = String((await n.conGoogle()).cuerpo.sesion);
    expect(resultado(await n.conHuella(prestada))).toEqual([409, "falta-google"]);
    expect((await n.mandar({ ...firmado, sesion: nueva })).estado).toBe(200);
    expect((await n.conHuella(celular)).estado).toBe(200);
    expect(resultado(await n.conHuella(prestada))).toEqual([409, "falta-google"]);
    // Y a quien nunca cerró sus sesiones le alcanza con pasar una vez por Google, en cualquier aparato.
    await n.conGoogle("2002", "Beto");
    expect((await n.conHuella(otra)).estado).toBe(200);
  });

  it("2. los cierres de antes de que existiera la marca también cuentan, y la llave preparada después no pide nada", async () => {
    const m = montar({ env: { HUELLA_ENTRA: "0" } });
    const [vieja, nueva, sacada] = [aparato("vieja"), aparato("nueva"), aparato("sacada")];
    await m.conGoogle();
    await m.preparar(vieja);
    await m.preparar(sacada, { estado: "perdida" });
    // Como lo dejaba el servicio de antes: el corte en la persona, y nada más.
    m.sql.exec("UPDATE personas SET sesion_desde = ?", T + MINUTO);
    const cuenta = await m.preparar(nueva);
    m.sql.exec("UPDATE cuentas_llave SET creada = ? WHERE cuenta = ?", T + 2 * MINUTO, cuenta);
    expect(m.filas("SELECT name FROM sqlite_master WHERE name = 'llaves_piden_google'")).toEqual([]);
    pasa(10 * MINUTO);
    const n = montar({ sql: m.sql });
    await n.conGoogle();
    expect(n.filas("SELECT cuenta FROM llaves_piden_google")).toHaveLength(1);
    expect(resultado(await n.conHuella(vieja))).toEqual([409, "falta-google"]);
    expect((await n.conHuella(nueva)).estado).toBe(200);
  });

  it("2. si la tabla no se pudo llenar con los cierres de antes no queda a medias, y la huella no abre", async () => {
    const m = montar({ sql: sqlQueFallaEn(/JOIN personas p ON p.persona = c.persona WHERE c.creada/) });
    const a = aparato("ana");
    expect((await m.conGoogle()).estado).toBe(200);
    await m.preparar(a);
    pasa(10 * MINUTO);
    expect(resultado(await m.conHuella(a))).toEqual([503, "apagado"]);
    expect(m.filas("SELECT name FROM sqlite_master WHERE name = 'llaves_piden_google'")).toEqual([]);
  });

  it("2. quien tarda en elegir su Google confirma igual: lo firmado vale diez minutos más, solo con su sesión y una sola vez", async () => {
    const m = montar();
    const a = aparato("ana");
    const g = await m.conGoogle();
    await m.preparar(a);
    const ajena = String((await m.conGoogle("2002", "Beto")).cuerpo.sesion);
    pasa(10 * MINUTO);
    await m.crudo("/v1/llave/cerrar-sesiones", { sesion: String(g.cuerpo.sesion) });
    pasa(MINUTO);
    const [p, tarde] = [await m.firmado(a, await m.desafio()), await m.firmado(a, await m.desafio())];
    pasa(12 * MINUTO);
    const sesion = String((await m.conGoogle()).cuerpo.sesion);
    expect(resultado(await m.mandar(p))).toEqual([401, "otra-vez"]);
    expect(resultado(await m.mandar({ ...p, sesion: ajena }))).toEqual([401, "otra-vez"]);
    expect(resultado(await m.conHuella(a))).toEqual([409, "falta-google"]);
    expect((await m.mandar({ ...p, sesion })).estado).toBe(200);
    expect(resultado(await m.mandar({ ...p, sesion }))).toEqual([401, "otra-vez"]);
    expect((await m.conHuella(a)).estado).toBe(200);
    pasa(5 * MINUTO + GRACIA_PARA_CONFIRMAR_MS - 12 * MINUTO);
    expect(resultado(await m.mandar({ ...tarde, sesion }))).toEqual([401, "otra-vez"]);
  });

  it("2. uno que ya entró no vuelve a servir en esos diez minutos, tampoco con la sesión", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    const p = await m.firmado(a, await m.desafio());
    const sesion = String((await m.mandar(p)).cuerpo.sesion);
    pasa(6 * MINUTO);
    // Gastar otro borra de la tabla los que ya no sirven para nada.
    expect((await m.conHuella(a)).estado).toBe(200);
    expect(resultado(await m.mandar({ ...p, sesion }))).toEqual([401, "otra-vez"]);
  });

  it("recién cortadas las sesiones la huella abre enseguida, con una sesión que vale y que tampoco suma otra llave", async () => {
    const m = montar();
    const [celular, compu] = [aparato("celular"), aparato("compu")];
    await m.conGoogle();
    await m.preparar(celular);
    const cuenta = await m.preparar(compu);
    // Al otro día: las que se prepararon hoy ya no cuentan para el tope, que contestaría antes.
    pasa(25 * 60 * MINUTO);
    const s = await m.crudo("/v1/llave/perdida", { cuerpo: { token: await token({ sub: "1001", nonce: await m.pedirDesafio("perdida") }), cuenta } });
    expect(s.estado, s.texto).toBe(200);
    for (const _ of [1, 2]) {
      pasa(1000);
      const r = await m.conHuella(celular);
      expect(r.estado, r.texto).toBe(200);
      const sesion = String(r.cuerpo.sesion);
      expect((await m.crudo("/v1/llave/estado", { metodo: "GET", sesion })).estado).toBe(200);
      const c = await m.crudo("/v1/llave/crear", { sesion, cuerpo: { ...(await registroDePrueba()).pedido, etiqueta: "compu" } });
      expect([c.estado, c.cuerpo]).toEqual([401, { motivo: "sesion", razon: "vieja" }]);
    }
    expect(m.filas("SELECT * FROM cuentas_llave")).toHaveLength(2);
    expect(resultado(await m.conHuella(compu))).toEqual([403, "sacada"]);
  });

  it("sacar un aparato con Google no deja sin huella a los demás: pasados tres minutos, siguen entrando", async () => {
    const m = montar();
    const [celular, compu] = [aparato("celular"), aparato("compu")];
    await m.conGoogle();
    await m.preparar(celular);
    const cuenta = await m.preparar(compu);
    pasa(10 * MINUTO);
    const s = await m.crudo("/v1/llave/perdida", { cuerpo: { token: await token({ sub: "1001", nonce: await m.pedirDesafio("perdida") }), cuenta } });
    expect(s.estado, s.texto).toBe(200);
    pasa(SESION_PARA_CREAR_MS + 2);
    expect((await m.conHuella(celular)).estado).toBe(200);
    expect(resultado(await m.conHuella(compu))).toEqual([403, "sacada"]);
  });

  it("3. una llave que nunca selló no abre donde no estaba anotada", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    expect(resultado(await m.conHuella(a, { nueva: true }))).toEqual([409, "falta-google"]);
    // Donde estaba anotada, sí.
    expect((await m.conHuella(a)).estado).toBe(200);
    m.sql.exec("UPDATE cuentas_llave SET ultimo_sello = ?", T);
    expect((await m.conHuella(a, { nueva: true })).estado).toBe(200);
  });

  it("3. con la sesión de su misma persona sí: nadie la está haciendo entrar a una cuenta ajena", async () => {
    const m = montar();
    const a = aparato("ana");
    const [suya, ajena] = [String((await m.conGoogle()).cuerpo.sesion), String((await m.conGoogle("2002", "Beto")).cuerpo.sesion)];
    await m.preparar(a);
    const p = await m.firmado(a, await m.desafio(), { nueva: true });
    expect(resultado(await m.mandar({ ...p, sesion: ajena }))).toEqual([409, "falta-google"]);
    expect((await m.mandar({ ...p, sesion: suya })).estado).toBe(200);
  });
});

describe("quién es, sin Google", () => {
  it("quien entró antes de esto pasa una vez más por Google", async () => {
    const m = montar({ env: { HUELLA_ENTRA: "0" } });
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    expect(m.filas("SELECT name FROM sqlite_master WHERE name = 'quien_entra'")).toEqual([]);
    const n = montar({ sql: m.sql });
    pasa(10 * MINUTO);
    expect(resultado(await n.conHuella(a))).toEqual([409, "falta-google"]);
    await n.conGoogle();
    expect((await n.conHuella(a)).estado).toBe(200);
  });

  it("lo guardado no se puede leer, no lleva el correo ni la foto, y está atado a esa persona", async () => {
    const m = montar();
    const g = await m.conGoogle();
    const persona = await m.personaDel("1001");
    const [fila] = m.filas("SELECT * FROM quien_entra");
    expect(fila?.persona).toBe(persona);
    expect(fila?.cuando).toBe(T);
    const sujeto = await sujetoDelToken(g.token);
    const crudo = [String(fila?.quien), Buffer.from(String(fila?.quien), "base64url").toString("latin1"), Buffer.from(String(fila?.quien), "base64url").toString("utf8")].join("|");
    for (const secreto of ["Ana", "María", sujeto, "1001", "example.org"]) expect(crudo).not.toContain(secreto);
    const abierto = await descifrarQuien(persona, String(fila?.quien), ENTORNO.PERSONA_SECRETO_V1);
    expect(abierto).toEqual({ sujeto, nombre: "Ana María Ñandú 🦙" });
    expect(await descifrarQuien(await m.personaDel("2002"), String(fila?.quien), ENTORNO.PERSONA_SECRETO_V1)).toBeNull();
    expect(await descifrarQuien(persona, String(fila?.quien), "q".repeat(32))).toBeNull();
    expect(await descifrarQuien(persona, "AAAA", ENTORNO.PERSONA_SECRETO_V1)).toBeNull();
    // Cada vez con otros bytes al azar.
    await m.conGoogle();
    expect(m.filas("SELECT * FROM quien_entra")[0]?.quien).not.toBe(fila?.quien);
  });

  it("con un Google unido a la cuenta de un correo dice también cuál es, cifrado: sin eso un aparato nuevo lo toma por otra persona", async () => {
    const m = montar();
    const a = aparato("ana");
    const g = await m.conGoogle();
    const suyo = await sujetoDelToken(g.token);
    const cuenta = await personaDelCorreo("ana@example.org", ENTORNO.PERSONA_SECRETO_V1);
    const sujeto = await sujetoDelCorreo(cuenta);
    await m.preparar(a);
    crearTablaDeFormas(m.sql);
    new Formas(m.sql).unir(await m.personaDel("1001"), { persona: cuenta, sujeto }, T);
    m.sql.exec("UPDATE cuentas_llave SET persona = ?", cuenta);
    pasa(1000);
    expect((await m.conGoogle()).estado).toBe(200);
    pasa(10 * MINUTO);
    const r = await m.conHuella(a);
    expect(r.cuerpo).toMatchObject({ sujeto, deGoogle: suyo });
    expect(leerEntradaConHuella({ ...r.cuerpo, deGoogle: "otra cosa" })).toBeNull();
    for (const f of m.filas("SELECT quien FROM quien_entra")) expect(Buffer.from(String(f.quien), "base64url").toString("latin1")).not.toContain(suyo);
  });

  it("quien entra con su propio Google no lleva ese dato de más", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    expect(Object.keys((await m.conHuella(a)).cuerpo).sort()).toEqual(["nombre", "sesion", "sujeto", "vence"]);
  });

  it("el nombre es el que lee el sitio, también largo, vacío o sin él", async () => {
    for (const nombre of ["Ana", "a".repeat(300), "", "   ", "José Ñ 🦙🦙", "x".repeat(199) + " y"]) {
      const t = await token({ sub: "1001", nonce: "n", nombre });
      expect(nombreDelToken(t)).toBe(perfilDelToken(t)?.nombre);
    }
    expect(nombreDelToken("nada")).toBe("");
  });

  it("un nombre nuevo en Google es el que sale la próxima vez", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle("1001", "Ana");
    await m.preparar(a);
    await m.conGoogle("1001", "Ana Paz");
    pasa(10 * MINUTO);
    expect((await m.conHuella(a)).cuerpo.nombre).toBe("Ana Paz");
  });

  it("no va en la copia semanal", async () => {
    const m = montar();
    await m.conGoogle();
    const r = await m.objeto.administrar("exportar");
    expect(Object.keys(r.cuerpo.tablas as object)).toContain("personas");
    expect(JSON.stringify(r.cuerpo)).not.toContain("quien");
  });

  it("si su tabla no se puede crear o escribir, entrar con Google sigue igual", async () => {
    for (const falla of [/CREATE TABLE IF NOT EXISTS quien_entra/, /INSERT INTO quien_entra/]) {
      const m = montar({ sql: sqlQueFallaEn(falla) });
      const r = await m.conGoogle();
      expect(r.estado, String(falla)).toBe(200);
      expect(m.filas("SELECT persona FROM personas")).toHaveLength(1);
    }
  });
});

describe("el pase para ver los premios que esperan", () => {
  const SALA = "z".repeat(32);

  it("con el secreto de la sala va en la entrada, es de su Google y vale lo que la sesión. Sin él no va, y se entra igual", async () => {
    const m = montar({ env: { SALA_SECRETO: SALA } });
    const a = aparato("ana");
    const g = await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    const r = await m.conHuella(a);
    const pase = String(r.cuerpo.premio);
    expect(leerEntradaConHuella(r.cuerpo)?.premio).toBe(pase);
    expect(await sujetoDelPase(pase, Date.now(), SALA)).toBe(await sujetoDelToken(g.token));
    expect(pase.split(".")[1]).toBe(String(r.cuerpo.vence));
    for (const SALA_SECRETO of [undefined, "", "corto"]) {
      const sin = await montar({ sql: m.sql, env: { SALA_SECRETO } }).conHuella(a);
      expect([sin.estado, "premio" in sin.cuerpo]).toEqual([200, false]);
    }
    // Uno que no abre no lo lleva.
    expect((await m.conHuella(aparato("nadie"))).cuerpo).toEqual({ motivo: "no-abre" });
  });

  it("con un Google unido a la cuenta de un correo, el pase es del Google: la sala no conoce la otra", async () => {
    const m = montar({ env: { SALA_SECRETO: SALA } });
    const a = aparato("ana");
    const suyo = await sujetoDelToken((await m.conGoogle()).token);
    const cuenta = await personaDelCorreo("ana@example.org", ENTORNO.PERSONA_SECRETO_V1);
    await m.preparar(a);
    crearTablaDeFormas(m.sql);
    new Formas(m.sql).unir(await m.personaDel("1001"), { persona: cuenta, sujeto: await sujetoDelCorreo(cuenta) }, T);
    m.sql.exec("UPDATE cuentas_llave SET persona = ?", cuenta);
    pasa(1000);
    await m.conGoogle();
    pasa(10 * MINUTO);
    expect(await sujetoDelPase(String((await m.conHuella(a)).cuerpo.premio), Date.now(), SALA)).toBe(suyo);
  });

  it("uno que el sitio no entiende no deja a nadie afuera", async () => {
    const m = montar({ env: { SALA_SECRETO: SALA } });
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    const { cuerpo } = await m.conHuella(a);
    for (const premio of ["", "h1.", 3, null, "h2.1.a.b", `h1.${"a".repeat(300)}`, "h1.<b>"]) {
      const e = leerEntradaConHuella({ ...cuerpo, premio });
      expect([e?.sujeto, e && "premio" in e], String(premio)).toEqual([cuerpo.sujeto, false]);
    }
  });
});

describe("apagado, con el freno y lo mal armado", () => {
  const CASOS: Array<[string, Record<string, unknown>]> = [["sin la variable", { HUELLA_ENTRA: undefined }], ["en 0", { HUELLA_ENTRA: "0" }], ["mal escrita", { HUELLA_ENTRA: "si" }], ["con la llave apagada", { LLAVE: "0" }]];
  it.each(CASOS)("%s contesta byte a byte lo mismo que una ruta que no existe, y no guarda a nadie", async (_, env) => {
    const m = montar({ env });
    for (const metodo of ["GET", "POST", "OPTIONS"]) {
      const [r, nada] = [await m.crudo("/v1/llave/huella", { metodo }), await m.crudo("/v1/llave/no-hay", { metodo })];
      expect([r.estado, r.texto, r.cabeceras]).toEqual([nada.estado, nada.texto, nada.cabeceras]);
      if (metodo !== "OPTIONS") expect(resultado(r)).toEqual([404, "no-existe"]);
    }
    if (env.LLAVE !== "0") await m.conGoogle();
    expect(m.delObjeto).not.toHaveBeenCalled();
    expect(m.filas("SELECT name FROM sqlite_master WHERE name = 'quien_entra'")).toEqual([]);
  });

  it("el freno en caliente la apaga en el objeto en el acto y en el Worker al minuto, y quien está adentro sigue", async () => {
    const m = montar();
    const a = aparato("ana");
    await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    const sesion = String((await m.conHuella(a)).cuerpo.sesion);
    const p = await m.firmado(a, await m.desafio());
    m.ajuste("llave_huella", "1");
    expect(resultado(await m.mandar(p))).toEqual([404, "no-existe"]);
    pasa(VIGENCIA_DEL_FRENO_MS);
    await m.crudo("/v1/llave/huella", { metodo: "GET" });
    const [r, nada] = [await m.crudo("/v1/llave/huella", { metodo: "GET" }), await m.crudo("/v1/llave/no-hay", { metodo: "GET" })];
    expect([r.estado, r.texto]).toEqual([404, nada.texto]);
    expect((await m.crudo("/v1/llave/estado", { metodo: "GET", sesion })).estado).toBe(200);
    // Y vuelve al sacarlo.
    m.ajuste("llave_huella", "0");
    pasa(VIGENCIA_DEL_FRENO_MS);
    await m.crudo("/v1/llave/huella", { metodo: "GET" });
    expect((await m.conHuella(a)).estado).toBe(200);
  });

  it("en la red de prueba solo atiende en esta máquina", async () => {
    const m = montar();
    expect(resultado(await m.crudo("/v1/llave/huella", { metodo: "GET", host: "portero.example" }))).toEqual([404, "no-existe"]);
  });

  it("el método, el origen, el cuerpo y la forma, cada uno con su motivo", async () => {
    const m = montar();
    const bueno = await m.firmado(aparato("ana"), await m.desafio());
    expect(resultado(await m.crudo("/v1/llave/huella", { metodo: "PUT" }))).toEqual([405, "metodo"]);
    for (const origen of ["https://tinkazo.example", null]) {
      expect(resultado(await m.crudo("/v1/llave/huella", { metodo: "GET", origen }))).toEqual([403, "origen"]);
      expect(resultado(await m.crudo("/v1/llave/huella", { cuerpo: bueno, origen }))).toEqual([403, "origen"]);
    }
    for (const cuerpo of ["", "no es json", `"${"a".repeat(9000)}"`]) expect(resultado(await m.crudo("/v1/llave/huella", { cuerpo })), cuerpo.slice(0, 12)).toEqual([400, "cuerpo"]);
    const malos = [null, [], {}, { ...bueno, demas: 1 }, { ...bueno, nueva: "no" }, { ...bueno, desafio: "AAAA" }, { ...bueno, credentialId: "" }, { ...bueno, authenticatorData: "AAAA" }, { ...bueno, clientDataJSON: aBase64url(new Uint8Array(1025)) }, { ...bueno, firma: aBase64url(new Uint8Array(70)) }, { ...bueno, firma: aBase64url(derA64(deBase64url(bueno.firma) as Uint8Array)) }];
    for (const [i, cuerpo] of malos.entries()) expect(resultado(await m.crudo("/v1/llave/huella", { cuerpo: JSON.stringify(cuerpo) })), String(i)).toEqual([400, "forma"]);
    expect(m.delObjeto).not.toHaveBeenCalled();
  });

  it("el freno por conexión cuenta aparte los desafíos y las entradas", async () => {
    const m = montar();
    const objeto = { huella: async () => ({ estado: 401, cuerpo: { motivo: "no-abre" } }), freno: async () => false };
    const pedir = (init: RequestInit) => atenderHuella(new Request("http://127.0.0.1:8793/v1/llave/huella", { ...init, headers: { Origin: SITIO, "CF-Connecting-IP": "190.1.1.1" } }), m.env as never, objeto);
    for (let i = 0; i < DESAFIOS_DE_HUELLA_HORA; i++) if ((await pedir({ method: "GET" }))?.status !== 200) throw new Error(`frenó en ${i}`);
    const r = await pedir({ method: "GET" });
    expect([r?.status, await r?.json()]).toEqual([429, { motivo: "ip", reintentarEn: T + 3_600_000 }]);
    const body = JSON.stringify(await m.firmado(aparato("ana"), aBase64url(new Uint8Array(32))));
    for (let i = 0; i < ENTRADAS_CON_HUELLA_HORA; i++) if ((await pedir({ method: "POST", body }))?.status !== 401) throw new Error(`frenó en ${i}`);
    expect((await pedir({ method: "POST", body }))?.status).toBe(429);
  });

  it("sin las tablas de la llave, apagado con su detalle", async () => {
    const m = montar({ sql: sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS quien_entra/) });
    const r = await m.conHuella(aparato("ana"));
    expect([r.estado, r.cuerpo]).toEqual([503, { motivo: "apagado", detalle: "tablas-llave" }]);
  });

  it("una falla de adentro contesta interno, y en el registro queda solo el nombre del error", async () => {
    const m = montar();
    m.delObjeto.mockRejectedValue(new TypeError("algo de Ana"));
    const r = await m.conHuella(aparato("ana"));
    expect(resultado(r)).toEqual([500, "interno"]);
    expect(lineas.join("\n")).toContain('"donde":"llave-huella","error":"TypeError"');
    expect(lineas.join("\n")).not.toContain("algo de Ana");
  });
});

describe("lo que queda en el registro y lo que no se puede aprovechar", () => {
  it("solo cómo terminó: ni la persona, ni la llave, ni el nombre, ni la conexión", async () => {
    const m = montar();
    const a = aparato("ana");
    const g = await m.conGoogle();
    await m.preparar(a);
    pasa(10 * MINUTO);
    lineas = [];
    const r = await m.conHuella(a);
    await m.conHuella(aparato("nadie"));
    expect(lineas.map((l) => JSON.parse(l))).toEqual([{ evento: "llave-huella", resultado: "ok" }, { evento: "llave-huella", resultado: "no-abre" }]);
    for (const x of [await m.personaDel("1001"), aBase64url(a.credencial), "Ana", String(r.cuerpo.sesion), String(g.cuerpo.sesion), "190.129"]) expect(lineas.join("\n")).not.toContain(x);
  });

  it("un servicio que manda como desafío el resumen de un sello no se lleva una firma que selle", async () => {
    const a = aparato("ana");
    const cuenta = StrKey.encodeContract(Buffer.alloc(32, 9));
    const { entrada } = llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: [], cuenta, nonce: 7n });
    const vence = 1000;
    const { resumen } = resumenDeEntrada(entrada, vence, FILA.passphrase);
    const mentido = aBase64url(resumen);
    const c = (await a.get({ publicKey: { challenge: await loQueSeFirma(mentido) } })) as PublicKeyCredential;
    const r = c.response as AuthenticatorAssertionResponse;
    const { firmarEntrada } = await import("../../../../src/llave/firma");
    const firmada = (challenge: AuthenticatorAssertionResponse) =>
      firmarEntrada(entrada, vence, { verificador: FILA.verificador, llave: a.llave, credencial: a.credencial, authenticatorData: new Uint8Array(challenge.authenticatorData), clientDataJSON: new Uint8Array(challenge.clientDataJSON), der: new Uint8Array(challenge.signature) });
    const con = { vence, passphrase: FILA.passphrase, verificador: FILA.verificador, llave: a.llave, credencial: a.credencial, rpId: "localhost", origenes: [SITIO] };
    expect(await comprobarFirmaDelSello(firmada(r), con)).toMatchObject({ ok: false, razon: "desafio" });
    // La prueba mira lo que dice: esa misma llave, firmando el resumen tal cual, sí sellaría.
    const directa = (await a.get({ publicKey: { challenge: new Uint8Array(resumen) } })) as PublicKeyCredential;
    expect(await comprobarFirmaDelSello(firmada(directa.response as AuthenticatorAssertionResponse), con)).toEqual({ ok: true });
  });

  it("cada motivo tiene un solo estado, y los del contrato del portero son los mismos", () => {
    for (const [motivo, estado] of Object.entries(ERRORES_DE_HUELLA)) {
      const suyo = (portero.ERRORES as Record<string, { estado: number }>)[motivo];
      if (suyo) expect(estado, motivo).toBe(suyo.estado);
    }
  });
});
