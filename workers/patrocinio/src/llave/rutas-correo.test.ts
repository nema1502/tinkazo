/**
 * Entrar con el correo y un código, de punta a punta por el Worker y el objeto, sin Cloudflare, sin Google y sin mandar nada: el
 * enlace de envío es de mentira y anota cada correo, y los tokens se firman acá. Cada respuesta se mira contra el contrato.
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sujetoDelToken } from "../../../../src/llave/aparato";
import { type MotivoDeCorreo, type RutaDeCorreo, problemaDeRespuestaDeCorreo, sinCodigoDeAca } from "../../../../src/llave/contrato-correo";
import { NOMBRES_DE_RUTAS, type RutaLlave, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import type { FichaDelRegalo } from "../pollar";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { TurnoDeFichas } from "../fichas-proveedor";
import { AVISOS, CODIGOS_POR_BUZON_Y_DIA, CODIGOS_POR_DIA, CODIGOS_POR_HORA, CODIGOS_SEGUIDOS_POR_CONEXION, CODIGO_VIVE_MS, ESPERA_ENTRE_CODIGOS_MS, FALLOS_POR_BUZON_Y_DIA, INTENTOS_POR_CODIGO, MARCA_VIVE_MS, REPETIR_ENTRAR_MS, RESERVA_POR_BUZON, TECHO_POR_BUZON_Y_DIA, TURNO_DE_LAS_DEMAS_MS, TURNO_DE_UNA_NUEVA_MS, codigoAlAzar, paraCualquiera, partesDelDia, porConexion, porConexionDeCuentas } from "./codigo-por-correo";
import { REGALOS_POR_DOMINIO_DIA, buzonDeLosTopes, dominioPropio, sinEtiqueta } from "./cuentas-de-correo";
import { crearTablaDeFormas } from "./formas-de-entrar";
import { FrenoDeSellar } from "./freno-por-hora";
import { URL_DE_LLAVES_DE_GOOGLE } from "./identidad-google";
import { huellaDeCorreo, personaDe } from "./personas";
import { CODIGOS_POR_CONEXION_HORA, atenderCorreoEnElObjeto, olvidarFrenosDeCorreo } from "./rutas-correo";
import { identidadDeSesion } from "./rutas-identidad";
import { SESION_MS } from "./sesion";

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
const LLAVE = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: Keypair.random().secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
  CORREO_DE: "avisos@example.org",
};
const T = Date.UTC(2026, 11, 24, 12, 0, 0);
const ANA = "ana@example.org";
const VENTANA = Buffer.alloc(32, 7).toString("base64url");
const OTRA_VENTANA = Buffer.alloc(32, 8).toString("base64url");
/** Desde dónde pide una persona si la prueba no dice otra cosa. */
const CASA = "190.129.5.5";
const MANANA = Date.UTC(2026, 11, 25);
const CUENTA = StrKey.encodeContract(Buffer.alloc(32, 3));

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
  olvidarFrenosDeCorreo();
  lineas = [];
  vi.spyOn(console, "log").mockImplementation((l) => void lineas.push(String(l)));
  vi.spyOn(console, "error").mockImplementation((l) => void lineas.push(String(l)));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const pasa = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** Lo que sigue después de contestar ya terminó. */
const calma = () => new Promise((listo) => setTimeout(listo, 20));
/** Espera a que se cumpla sin mover la hora de la prueba, que `vi.waitFor` corre de a 50 ms. */
async function hasta(cumple: () => void): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      return cumple();
    } catch (e) {
      if (i >= 400) throw e;
      await new Promise((listo) => setTimeout(listo, 5));
    }
  }
}
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const parte = (o: unknown) => b64(new TextEncoder().encode(JSON.stringify(o)));

async function token(o: { sub?: string; email?: string; nonce: string }): Promise<string> {
  const s = Math.floor(Date.now() / 1000);
  const entrada = `${parte({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${parte({ iss: "https://accounts.google.com", aud: CLIENTE, sub: o.sub ?? "1001", email: o.email ?? ANA, email_verified: true, iat: s - 5, exp: s + 3000, nonce: o.nonce })}`;
  return `${entrada}.${b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, new TextEncoder().encode(entrada))))}`;
}

type Mandado = { to: string; subject: string; text: string; html: string };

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
  const correos: Mandado[] = [];
  const envio = { falla: null as null | string };
  const CORREO = {
    send: async (m: Mandado) => {
      if (envio.falla) throw Object.assign(new Error(`no salió para ${m.to}`), { code: envio.falla });
      correos.push(m);
    },
  };
  const env: Record<string, unknown> = { ...LLAVE, CORREO_PROPIO: "1", CORREO, ...o.env };
  const objeto = new Patrocinio(ctx as never, env as never);
  const delObjeto = vi.spyOn(objeto, "correoPropio");
  env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  let ip = 0;
  const crudo = async (camino: string, x: { cuerpo?: unknown; metodo?: string; origen?: string; sesion?: string; ip?: string } = {}) => {
    const metodo = x.metodo ?? "POST";
    const headers: Record<string, string> = { Origin: x.origen ?? SITIO, "Content-Type": "application/json", "CF-Connecting-IP": x.ip ?? `10.${++ip % 250}.0.1` };
    if (x.sesion) headers.Authorization = `Bearer ${x.sesion}`;
    const r = await trabajador.fetch(new Request(`http://127.0.0.1:8793/v1/llave/${camino}`, { method: metodo, headers, ...(metodo === "POST" ? { body: JSON.stringify(x.cuerpo ?? {}) } : {}) }), env as never);
    return { estado: r.status, cuerpo: (await r.json().catch(() => null)) as Record<string, unknown>, cabeceras: Object.fromEntries(r.headers.entries()) };
  };
  /** Una de las tres rutas del correo. */
  const correo = async (ruta: RutaDeCorreo, cuerpo: unknown, desde = CASA) => {
    const r = await crudo(`correo/${ruta}`, { cuerpo, ip: desde });
    expect(problemaDeRespuestaDeCorreo(ruta, r.estado, r.cuerpo), `${ruta} ${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return { estado: r.estado, cuerpo: r.cuerpo };
  };
  /** Una de las rutas de siempre. */
  const siempre = async (ruta: RutaLlave, x: { cuerpo?: unknown; sesion?: string; ip?: string } = {}) => {
    const r = await crudo(ruta, { ...x, metodo: ruta === "estado" ? "GET" : "POST" });
    expect(problemaDeRespuesta(ruta, r.estado, r.cuerpo), `${ruta} ${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return { estado: r.estado, cuerpo: r.cuerpo };
  };
  const pedir = (x: Record<string, unknown> = {}, desde?: string) => correo("pedir", { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar", ...x }, desde);
  /** El código del último correo que salió. */
  const ultimo = () => (/\b(\d{3}) (\d{3})\b/.exec(correos.at(-1)?.subject ?? "") ?? []).slice(1).join("");
  /** Pide un código y lo lee del correo. */
  const codigo = async (x: Record<string, unknown> = {}, desde?: string) => {
    const antes = correos.length;
    const r = await pedir(x, desde);
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    await hasta(() => expect(correos.length).toBeGreaterThan(antes));
    return { correo: ANA, ventana: VENTANA, ...("correo" in x ? { correo: x.correo } : {}), ...("ventana" in x ? { ventana: x.ventana } : {}), codigo: ultimo() };
  };
  const google = async (x: { sub?: string; email?: string } = {}, para: "entrar" | "crear" | "perdida" = "entrar") => token({ ...x, nonce: String((await siempre("desafio", { cuerpo: { proposito: para } })).cuerpo.desafio) });
  /** De quién es una sesión. */
  const de = (r: { cuerpo: Record<string, unknown> }) => String((JSON.parse(Buffer.from(String(r.cuerpo.sesion).split(".")[1] ?? "", "base64url").toString()) as { p: string }).p);
  const personas = () => sql.exec("SELECT persona FROM personas ORDER BY creada, persona").toArray().map((f) => String(f.persona));
  const cuentaDe = (persona: string, estado = "activa") =>
    sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES ('cred', ?, ?, ?, 'localhost', ?, 1, ?, ?)", CUENTA, persona, Buffer.alloc(65, 4).toString("base64url"), estado, T, T);
  return { sql, objeto, delObjeto, env, correos, envio, crudo, correo, siempre, pedir, ultimo, codigo, google, de, personas, cuentaDe };
}

/** Lo que contesta todo lo que se llenó por hoy. */
const LLENO = { estado: 503, cuerpo: { motivo: "tope", reintentarEn: MANANA } };
/** Lo que hace la ventana con una respuesta sin código, en un aparato donde nunca se entró con uno. */
const sigue = (r: { cuerpo: Record<string, unknown> }) => sinCodigoDeAca(r.cuerpo as { motivo: MotivoDeCorreo; reintentarEn?: number }, Date.now(), false);

const equivocado = (codigo: string) => (codigo === "000000" ? "000001" : "000000");
const deGoogle = (sub = "1001") => personaDe(`google:${sub}`, LLAVE.PERSONA_SECRETO_V1);

describe("con CORREO_PROPIO apagado, todo contesta lo de siempre", () => {
  const apagados: Array<[string, Record<string, unknown>]> = [
    ["sin la variable", { CORREO_PROPIO: undefined }],
    ...["", "0", "true", "si", " 1", "1 ", "01", "Cuentas", "cuenta"].map((v): [string, Record<string, unknown>] => [JSON.stringify(v), { CORREO_PROPIO: v }]),
    ["en 1 sin el enlace de envío", { CORREO: undefined }],
    ["en 1 sin el remitente", { CORREO_DE: "" }],
  ];
  for (const [nombre, env] of apagados) {
    it(`${nombre}: las tres rutas dan byte por byte lo de una que no existe, sin llegar al objeto y sin crear tablas`, async () => {
      const m = montar({ env });
      const noExiste = await m.crudo("otra");
      expect(noExiste).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
      for (const r of ["pedir", "entrar", "perdida", "otra"]) for (const metodo of ["POST", "GET"]) expect(await m.crudo(`correo/${r}`, { metodo, cuerpo: { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar" } }), `${r} ${metodo}`).toEqual(noExiste);
      expect(m.delObjeto).not.toHaveBeenCalled();
      expect(await m.objeto.correoPropio({ ruta: "pedir", pedido: { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar" }, anfitrion: "127.0.0.1", ip: "1.2.3.4" })).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
      expect(m.correos).toEqual([]);
      const tablas = m.sql.exec("SELECT name FROM sqlite_master").toArray().map((f) => String(f.name));
      expect(tablas.filter((t) => /_de_correo|formas_de_entrar|cuentas_miradas/.test(t))).toEqual([]);
    });
  }

  it("las rutas de siempre contestan lo mismo apagado que en un portero que no lo conoce, y el exporte y el estado también", async () => {
    const correr = async (valor: unknown) => {
      vi.setSystemTime(T);
      const m = montar({ env: { CORREO_PROPIO: valor } });
      const g = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
      const estado = await m.siempre("estado", { sesion: String(g.cuerpo.sesion) });
      const mal: unknown[] = [];
      for (const r of NOMBRES_DE_RUTAS.filter((x) => x !== "desafio")) mal.push(await m.crudo(r, { cuerpo: {}, metodo: "POST" }));
      return { g, estado, mal, exporte: await m.objeto.administrar("exportar"), delPortero: await m.objeto.administrar("estado") };
    };
    const sin = await correr(undefined);
    expect(sin.g.estado).toBe(200);
    expect(await correr("0")).toEqual(sin);
  });

  it("con la llave apagada tampoco atiende, y el estado no dice que está en marcha", async () => {
    const m = montar({ env: { LLAVE: "0" } });
    expect(await m.crudo("correo/pedir", { cuerpo: { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar" } })).toMatchObject({ estado: 404 });
    expect((await m.objeto.administrar("estado")).cuerpo).not.toHaveProperty("correoPropio");
    expect((await montar().objeto.administrar("estado")).cuerpo).toHaveProperty("correoPropio");
  });
});

describe("pedir el código", () => {
  it("manda 6 números en el idioma pedido, con lo que vale y sin ningún enlace", async () => {
    const m = montar();
    expect(await m.pedir()).toEqual({ estado: 200, cuerpo: { vence: T + CODIGO_VIVE_MS, otroEn: T + ESPERA_ENTRE_CODIGOS_MS } });
    expect(await m.pedir({ correo: "nora@example.org", idioma: "en" })).toMatchObject({ estado: 200 });
    const [es, en] = m.correos as [Mandado, Mandado];
    expect(es.to).toBe(ANA);
    expect(es.subject).toMatch(/^Tu código: \d{3} \d{3}$/);
    expect(es.text).toContain("Vence en 10 minutos.");
    expect(es.text).toContain("Si no lo pediste, no hagas nada.");
    expect(es.text).not.toContain("perdido");
    expect(en.to).toBe("nora@example.org");
    expect(en.subject).toMatch(/^Your code: \d{3} \d{3}$/);
    expect(en.text).toContain("It expires in 10 minutes.");
    expect(en.text).toContain("If you did not ask for it, do nothing.");
    expect(en.text).toMatch(/^[\x20-\x7e\n]*$/);
    for (const c of [es, en]) {
      const numero = c.subject.slice(-7);
      expect(c.html).toContain(numero);
      expect(c.text).toContain(numero);
      for (const parte of [c.text, c.html]) {
        expect(parte).not.toMatch(/https?:|<a\b|href|<img|src=/i);
        expect(parte.toLowerCase()).not.toMatch(/pollar|google|stellar|whatsapp|decile|tell /);
      }
      expect(`${c.subject}${c.text}`).not.toMatch(/[;«»·—–→]/);
    }
  });

  it("el correo dice que el código no se le da a nadie, y para qué es si es para marcar un aparato", async () => {
    const m = montar();
    await m.pedir();
    await m.pedir({ correo: "nora@example.org", idioma: "en" });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    await m.pedir({ para: "perdida" });
    await m.pedir({ correo: "nora@example.org", idioma: "en", para: "perdida" });
    const dice = [/No se lo des a nadie, tampoco a alguien que diga ser de Tinkazo\./, /Do not give it to anyone, not even someone who says they are from Tinkazo\./];
    const uso = [/Es para marcar un aparato como perdido\./, /It is to mark a device as lost\./];
    expect(m.correos).toHaveLength(4);
    m.correos.forEach((c, i) => {
      for (const parte of [c.text, c.html]) {
        expect(parte, String(i)).toMatch(dice[i % 2] as RegExp);
        if (i < 2) expect(parte, String(i)).not.toMatch(uso[i % 2] as RegExp);
        else expect(parte, String(i)).toMatch(uso[i % 2] as RegExp);
      }
    });
  });

  it("ni el código, ni el correo, ni el número de la ventana quedan en la base, en la respuesta o en el registro", async () => {
    const m = montar();
    const c = await m.codigo();
    await m.correo("entrar", { ...c, codigo: equivocado(c.codigo) });
    const r = await m.correo("entrar", c);
    expect(r.estado).toBe(200);
    const guardado = JSON.stringify(["codigos_de_correo", "personas", "ajustes", "formas_de_entrar", "frenos_de_correo", "cuentas_de_correo"].map((t) => m.sql.exec(`SELECT * FROM ${t}`).toArray()));
    // Una huella son 64 letras y cifras al azar: cada tantas corridas, seis seguidas eran justo las del código. Lo que se mira es lo demás.
    const sinHuellas = (texto: string): string => texto.replace(/(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/g, "huella");
    for (const texto of [guardado, lineas.join("\n"), JSON.stringify(r)]) for (const dato of [c.codigo, ANA, "example", VENTANA, CASA]) expect(sinHuellas(texto), dato).not.toContain(dato);
    expect(guardado).toMatch(/"resumen":"[0-9a-f]{64}"/);
  });

  it("contesta exactamente lo mismo con cuenta, sin cuenta, con Google y con la cuenta bloqueada", async () => {
    const m = montar();
    await m.correo("entrar", await m.codigo({ correo: "con@example.org" }));
    await m.siempre("entrar", { cuerpo: { token: await m.google({ email: "google@example.org" }) } });
    await m.correo("entrar", await m.codigo({ correo: "mala@example.org" }));
    m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE huella_correo = ?", await huellaDeCorreo("mala@example.org", LLAVE.CORREO_SECRETO_V1));
    pasa(3_600_001);
    const respuestas = [];
    for (const correo of ["con@example.org", "google@example.org", "mala@example.org", "nadie@example.org"]) respuestas.push(await m.crudo("correo/pedir", { cuerpo: { correo, idioma: "es", ventana: VENTANA, para: "entrar" } }));
    for (const r of respuestas) expect(r).toEqual(respuestas[0]);
    // Y con un código que no es, tampoco dice nada de la cuenta.
    const malas = [];
    for (const correo of ["con@example.org", "google@example.org", "mala@example.org", "nadie@example.org"]) malas.push(await m.correo("entrar", { correo, codigo: "111111", ventana: OTRA_VENTANA }));
    for (const r of malas) expect(r).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
  });

  it("un Gmail no pasa por acá, escrito como sea y en las tres rutas: no se manda nada", async () => {
    const m = montar();
    for (const correo of ["ana@gmail.com", " Ana.Perez+x@GMAIL.com ", "ana@googlemail.com", "ANA@GoogleMail.Com"]) {
      expect(await m.pedir({ correo }), correo).toEqual({ estado: 409, cuerpo: { motivo: "gmail" } });
      expect(await m.correo("entrar", { correo, codigo: "123456", ventana: VENTANA }), correo).toEqual({ estado: 409, cuerpo: { motivo: "gmail" } });
      expect(await m.correo("perdida", { correo, codigo: "123456", ventana: VENTANA, cuenta: CUENTA }), correo).toEqual({ estado: 409, cuerpo: { motivo: "gmail" } });
    }
    expect(m.correos).toEqual([]);
  });

  it("un correo al que le falta algo, o que arma otro destinatario, no sale", async () => {
    const m = montar();
    for (const correo of ["ana", "ana@", "@example.org", "ana@example", "ana@@example.org", "ana@example.org,otro@example.org", "a na@example.org", "ana@example.org\r\nBcc: x@example.org", "aná@example.org"]) expect(await m.pedir({ correo }), correo).toEqual({ estado: 400, cuerpo: { motivo: "correo" } });
    expect(m.correos).toEqual([]);
    // Con mayúsculas y espacios alrededor es el mismo, y sale a la dirección ya emprolijada: la que dice de quién es la cuenta.
    expect(await m.pedir({ correo: "  ANA@Example.org " })).toMatchObject({ estado: 200 });
    expect(m.correos.map((c) => c.to)).toEqual([ANA]);
  });

  it("a un correo, uno cada 30 segundos, cinco por hora y, después de diez en el día, uno cada tres horas, con cualquier ventana y etiqueta", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    expect((await m.pedir()).estado).toBe(200);
    pasa(ESPERA_ENTRE_CODIGOS_MS - 1);
    for (const correo of ["ANA@example.org", "ana+otra@example.org"]) expect(await m.pedir({ ventana: OTRA_VENTANA, correo }), correo).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + ESPERA_ENTRE_CODIGOS_MS } });
    expect((await m.pedir({ correo: "nora@example.org" })).estado).toBe(200);
    for (let i = 1; i < CODIGOS_POR_HORA; i++) {
      pasa(ESPERA_ENTRE_CODIGOS_MS);
      expect((await m.pedir({ correo: `ana+${i}@example.org` })).estado, String(i)).toBe(200);
    }
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(await m.pedir()).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + 3_600_000 } });
    for (let i = CODIGOS_POR_HORA; i < CODIGOS_POR_BUZON_Y_DIA; i++) {
      pasa(3_600_000);
      expect((await m.pedir()).estado, String(i)).toBe(200);
    }
    // Van diez y son más de las 17. A las 18 empieza un turno, y da uno solo hasta las 21.
    pasa(3_600_000);
    const turno = T + 2 * TURNO_DE_LAS_DEMAS_MS;
    expect(Math.floor(Date.now() / TURNO_DE_LAS_DEMAS_MS) * TURNO_DE_LAS_DEMAS_MS).toBe(turno);
    expect((await m.pedir()).estado).toBe(200);
    pasa(3_600_000);
    expect(await m.pedir()).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: turno + TURNO_DE_LAS_DEMAS_MS } });
    vi.setSystemTime(MANANA);
    expect((await m.pedir()).estado).toBe(200);
  });

  it("desde un aparato donde ya entró, lo que pidan otros a su nombre no la frena, ni en la misma sala ni en otra red", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    const { marca } = (await m.correo("entrar", await m.codigo())).cuerpo;
    // Alguien en su misma conexión pide todo lo que puede, para las dos cosas, durante siete horas.
    for (let i = 0; i < 7 * 12; i++) {
      pasa(5 * 60_000);
      for (const para of ["entrar", "perdida"]) await m.pedir({ ventana: OTRA_VENTANA, para });
    }
    for (const desde of [CASA, "186.2.2.2"]) {
      pasa(ESPERA_ENTRE_CODIGOS_MS);
      for (const para of ["entrar", "perdida"]) expect((await m.pedir({ para, marca }, desde)).estado, `${desde} ${para}`).toBe(200);
    }
    expect((await m.correo("perdida", { correo: ANA, ventana: VENTANA, codigo: m.ultimo(), cuenta: CUENTA })).cuerpo).toEqual({ motivo: "sin-llave" });
  });

  it("los de un aparato con su marca también tienen tope: cinco por hora y, después de seis en el día, uno por hora", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    const { marca } = (await m.correo("entrar", await m.codigo())).cuerpo;
    const antes = m.correos.length;
    // Con otra marca de la misma cuenta, o desde otra red, es lo mismo: cuentan juntos.
    pasa(1_000);
    const otra = (await m.correo("entrar", await m.codigo({ marca }))).cuerpo.marca;
    expect(otra).not.toBe(marca);
    for (let i = 0; i < 10 * 60; i++) {
      pasa(60_000);
      await m.pedir({ marca: i % 2 ? marca : otra }, `200.6.${i % 200}.1`);
    }
    expect(m.correos.length - antes).toBeGreaterThan(CODIGOS_SEGUIDOS_POR_CONEXION);
    expect(m.correos.length - antes).toBeLessThanOrEqual(CODIGOS_SEGUIDOS_POR_CONEXION + 10);
  });

  it("una marca inventada, vencida, de otra persona o de otro correo es como ninguna, y no lo dice", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    const suya = String((await m.correo("entrar", await m.codigo())).cuerpo.marca);
    const deNora = String((await m.correo("entrar", await m.codigo({ correo: "nora@example.org" }))).cuerpo.marca);
    const [vence, mac] = suya.split(".") as [string, string];
    expect(Number(vence)).toBe(T + MARCA_VIVE_MS);
    pasa(1_000);
    const sinMarca = await m.pedir();
    expect(sinMarca).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + ESPERA_ENTRE_CODIGOS_MS } });
    for (const marca of [`${vence}.${"0".repeat(64)}`, `${Number(vence) + 1}.${mac}`, deNora]) expect(await m.pedir({ marca }), marca).toEqual(sinMarca);
    // La misma casilla con una etiqueta es otra cuenta: la marca de una no sirve para la otra.
    expect(await m.pedir({ marca: suya, correo: "ana+x@example.org" })).toEqual(sinMarca);
    expect((await m.pedir({ marca: suya })).estado).toBe(200);
    vi.setSystemTime(T + MARCA_VIVE_MS);
    expect((await m.pedir()).estado).toBe(200);
    expect((await m.pedir({ marca: suya })).cuerpo).toMatchObject({ motivo: "espera" });
    expect((await m.crudo("correo/pedir", { cuerpo: { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar", marca: "x" } })).cuerpo).toEqual({ motivo: "forma" });
  });

  it("desde la misma red donde alguien entró, pedir a su nombre contesta lo mismo que con un correo sin cuenta", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    await m.codigo({ correo: "nadie@example.org" });
    const r = await m.correo("entrar", await m.codigo());
    const vistas: Record<string, unknown[]> = { [ANA]: [], "nadie@example.org": [] };
    for (const [ms, desde] of [[5_000, CASA], [5_000, "200.1.1.1"], [30_000, CASA], [1_000, CASA], [31_000, "200.1.1.1"], [40_000, CASA], [40_000, CASA], [40_000, "200.1.2.1"]] as const) {
      pasa(ms);
      // Mientras tanto, ella pide otro desde su aparato: tampoco se nota.
      await m.pedir({ marca: r.cuerpo.marca });
      for (const [correo, suyas] of Object.entries(vistas)) suyas.push(await m.pedir({ correo, ventana: OTRA_VENTANA }, desde));
    }
    expect(vistas[ANA]).toEqual(vistas["nadie@example.org"]);
    expect(new Set(vistas[ANA]?.map((x) => (x as { estado: number }).estado))).toEqual(new Set([200, 429]));
  });

  it("a un buzón le llegan como mucho 24 en el día, pidan las redes que pidan, y a ella le siguen llegando en su aparato", async () => {
    for (const conCuenta of [true, false]) {
      vi.setSystemTime(MANANA);
      olvidarFrenosDeCorreo();
      const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
      const marca = conCuenta ? (await m.correo("entrar", await m.codigo())).cuerpo.marca : undefined;
      for (let i = 0; i < 23 * 4; i++) {
        pasa(TURNO_DE_UNA_NUEVA_MS);
        await m.pedir({ ventana: OTRA_VENTANA }, `200.1.${i}.1`);
      }
      expect(m.correos, String(conCuenta)).toHaveLength(TECHO_POR_BUZON_Y_DIA);
      const tope = { estado: 503, cuerpo: { motivo: "tope", reintentarEn: MANANA + 86_400_000 } };
      for (const para of ["entrar", "perdida"]) expect(await m.pedir({ para }, "186.2.2.2"), para).toEqual(tope);
      if (!conCuenta) continue;
      expect((await m.correo("entrar", await m.codigo({ marca }))).estado).toBe(200);
      vi.setSystemTime(MANANA + 86_400_000);
      expect((await m.pedir({}, "186.2.2.2")).estado).toBe(200);
    }
  });

  /** Con 24 por día: gasta los 8 para cualquiera con correos inventados, desde muchas conexiones. */
  const gastarLosLibres = async (m: ReturnType<typeof montar>) => {
    const antes = m.correos.length;
    for (let i = 0; i < paraCualquiera(24); i++) expect((await m.pedir({ correo: `inventado${i}@example.org` }, `200.1.${i}.1`)).cuerpo, String(i)).not.toHaveProperty("soloCuentas");
    expect(m.correos).toHaveLength(antes + paraCualquiera(24));
  };
  /** Las cuentas que alguien se preparó antes, una por correo. */
  const conCuenta = async (m: ReturnType<typeof montar>, correos: string[]) => {
    for (const correo of correos) await m.siempre("entrar", { cuerpo: { token: await m.google({ sub: correo.replace(/\W/g, ""), email: correo }) } });
  };

  /** Quien sabe el correo de Ana y pide a su nombre: con la primera red gasta los diez del día, y con cada una de las otras, dos. */
  const pedirASuNombre = async (m: ReturnType<typeof montar>, redes: string[]) => {
    const [primera = "", ...otras] = redes;
    for (let i = 0; i < CODIGOS_POR_BUZON_Y_DIA; i++) {
      expect((await m.pedir({ ventana: OTRA_VENTANA, para: i < CODIGOS_POR_HORA ? "entrar" : "perdida" }, primera)).estado, String(i)).toBe(200);
      pasa(i === CODIGOS_POR_HORA - 1 ? 3_600_000 : ESPERA_ENTRE_CODIGOS_MS);
    }
    for (const red of otras) {
      for (let i = 0; i < 2; i++) {
        pasa(TURNO_DE_UNA_NUEVA_MS);
        expect((await m.pedir({ ventana: OTRA_VENTANA, para: i ? "perdida" : "entrar" }, red)).estado, red).toBe(200);
      }
    }
  };

  it("entre todas las conexiones, a un buzón le llega uno cada 30 segundos, cinco por hora, y desde ahí uno por turno, sumando entrar y marcar un aparato", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    expect((await m.pedir({}, "200.1.0.1")).estado).toBe(200);
    for (const para of ["entrar", "perdida"]) expect(await m.pedir({ para, correo: "ana+x@example.org" }, "200.1.1.1"), para).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + ESPERA_ENTRE_CODIGOS_MS } });
    // Una conexión distinta cada vez, durante una hora: a los cinco se suma uno por turno, y nada más.
    for (let i = 1; i < 60; i++) {
      pasa(60_000);
      await m.pedir({ para: i % 2 ? "entrar" : "perdida" }, `200.1.${i}.1`);
    }
    const porTurnos = 3_600_000 / TURNO_DE_UNA_NUEVA_MS;
    expect(m.correos).toHaveLength(CODIGOS_POR_HORA + porTurnos);
  });

  it("con pocas conexiones no se le llena la casilla a nadie: cada una suma dos en el día, y entre las que ya pidieron, uno cada tres horas", async () => {
    vi.setSystemTime(T - 12 * 3_600_000);
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    const redes = 6;
    for (let i = 0; i < 24 * 12; i++) {
      await m.pedir({ ventana: OTRA_VENTANA, para: i % 2 ? "entrar" : "perdida" }, `200.2.${i % redes}.1`);
      pasa(5 * 60_000 - 1);
    }
    expect(m.correos.length).toBeGreaterThanOrEqual(CODIGOS_POR_BUZON_Y_DIA);
    expect(m.correos.length).toBeLessThanOrEqual(TECHO_POR_BUZON_Y_DIA);
  });

  it("aunque otros pidan a su nombre desde cuatro o seis redes, desde una conexión nueva le sale el suyo en un turno, para entrar y para marcar un aparato", async () => {
    // Con más redes que estas, ese día solo le llegan desde un aparato con su marca (más abajo).
    for (const cuantas of [4, 6]) {
      for (const para of ["entrar", "perdida"]) {
        vi.setSystemTime(T - 12 * 3_600_000);
        olvidarFrenosDeCorreo();
        const m = montar();
        expect((await m.correo("entrar", await m.codigo())).estado).toBe(200);
        pasa(3_600_000);
        await pedirASuNombre(m, Array.from({ length: cuantas }, (_, i) => `200.1.${i}.1`));
        // Pide enseguida, desde donde nunca entró: si justo salió uno a su nombre, le dice cuándo, y es dentro de un turno.
        pasa(ESPERA_ENTRE_CODIGOS_MS);
        let r = await m.pedir({ para }, "186.2.2.2");
        if (r.estado !== 200) {
          expect(r, `${cuantas} ${para}`).toMatchObject({ estado: 429, cuerpo: { motivo: "espera" } });
          const cuando = Number(r.cuerpo.reintentarEn);
          expect(cuando - Date.now()).toBeLessThanOrEqual(TURNO_DE_UNA_NUEVA_MS);
          vi.setSystemTime(cuando);
          r = await m.pedir({ para }, "186.2.2.2");
        }
        expect(r.estado, `${cuantas} ${para} ${JSON.stringify(r.cuerpo)}`).toBe(200);
        await hasta(() => expect(m.correos).toHaveLength(1 + CODIGOS_POR_BUZON_Y_DIA + 2 * (cuantas - 1) + 1));
        const suyo = { correo: ANA, ventana: VENTANA, codigo: m.ultimo() };
        if (para === "entrar") expect((await m.correo("entrar", suyo, "186.2.2.2")).estado).toBe(200);
        // El primero no le llegó o se le venció: en el turno que sigue sale otro.
        else {
          pasa(TURNO_DE_UNA_NUEVA_MS);
          expect((await m.pedir({ para }, "186.2.2.2")).estado).toBe(200);
        }
      }
    }
  });

  it("los cinco de la hora tampoco la hacen esperar una hora desde una conexión nueva", async () => {
    const m = montar();
    for (let i = 0; i < CODIGOS_POR_HORA; i++) {
      expect((await m.pedir({ ventana: OTRA_VENTANA }, "200.1.1.1")).estado).toBe(200);
      pasa(ESPERA_ENTRE_CODIGOS_MS);
    }
    expect(await m.pedir({ ventana: OTRA_VENTANA, para: "perdida" }, "200.1.1.1")).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + 3_600_000 } });
    expect((await m.pedir({}, "186.2.2.2")).estado).toBe(200);
    // El turno es uno solo: otra conexión nueva espera al que sigue.
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(await m.pedir({}, "186.3.3.3")).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + TURNO_DE_UNA_NUEVA_MS } });
  });

  it("si quien pide a su nombre está en su misma sala, donde ella nunca entró, tampoco queda afuera hasta mañana mientras a esa conexión le queden", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    await pedirASuNombre(m, ["190.129.5.77"]);
    for (const para of ["entrar", "perdida"]) {
      const r = await m.pedir({ para });
      if (r.estado === 200) continue;
      expect(r, para).toMatchObject({ estado: 429, cuerpo: { motivo: "espera" } });
      expect(Number(r.cuerpo.reintentarEn) - Date.now(), para).toBeLessThanOrEqual(TURNO_DE_LAS_DEMAS_MS);
      vi.setSystemTime(Number(r.cuerpo.reintentarEn));
      expect((await m.pedir({ para })).estado, para).toBe(200);
    }
    // Y la ventana le ofrece la otra puerta con el aviso, o le dice cuándo volver si en ese aparato ya entró con un código.
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const frena = await m.pedir();
    expect(frena).toMatchObject({ estado: 429, cuerpo: { motivo: "espera" } });
    expect(sigue(frena)).toBe("proveedor-con-aviso");
  });

  it("gastados los de cualquiera, quien pide a su nombre desde seis redes no la deja afuera: desde una conexión nueva saca el suyo", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "24" } });
    await conCuenta(m, [ANA]);
    await gastarLosLibres(m);
    const antes = m.correos.length;
    // Seis redes piden a nombre de Ana.
    for (let i = 0; i < 6; i++) {
      expect((await m.pedir({ ventana: OTRA_VENTANA }, `200.3.${i}.1`)).cuerpo, String(i)).toMatchObject({ soloCuentas: true });
      pasa(TURNO_DE_UNA_NUEVA_MS);
    }
    await hasta(() => expect(m.correos).toHaveLength(antes + 6));
    expect((await m.pedir({}, "186.7.7.7")).cuerpo).toMatchObject({ soloCuentas: true });
    await hasta(() => expect(m.correos).toHaveLength(antes + 7));
    // Y ese código es el suyo: su cuenta es de Google, así que solo le falta tocar Google.
    expect(await m.correo("entrar", { correo: ANA, ventana: VENTANA, codigo: m.ultimo() }, "186.7.7.7")).toEqual({ estado: 409, cuerpo: { motivo: "falta-google" } });
  });

  it("en Proton, los puntos, los guiones y sus otros dominios son el mismo buzón para los topes, y no la misma persona", async () => {
    expect(["a.n-a_1+x@proton.me", "ana1@pm.me", "An.a1@protonmail.com".toLowerCase(), "a.na@example.org"].map(buzonDeLosTopes)).toEqual(["ana1@proton.me", "ana1@proton.me", "ana1@proton.me", "a.na@example.org"]);
    const m = montar();
    const a = await m.correo("entrar", await m.codigo({ correo: "ana.p@proton.me" }));
    for (const correo of ["anap@proton.me", "a-na_p@pm.me", "ana.p+1@protonmail.com"]) expect(await m.pedir({ correo }, "200.1.1.1"), correo).toMatchObject({ estado: 429, cuerpo: { motivo: "espera" } });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(m.de(await m.correo("entrar", await m.codigo({ correo: "anap@proton.me" })))).not.toBe(m.de(a));
  });

  it("una conexión no se lleva los correos del día: usa su parte, y en esa sala siguen saliendo para quien ya tiene cuenta", async () => {
    const m = montar();
    const dia = partesDelDia(CODIGOS_POR_DIA, "todos");
    const parte = porConexion(dia.libres);
    expect([dia, parte, porConexionDeCuentas(dia.cuentas)]).toEqual([{ libres: 33, cuentas: 34, aparatos: 33 }, 8, 3]);
    // Con los correos por día que sean, las partes suman el día, y para gastar las que no piden una marca hacen falta muchas conexiones.
    for (const porDia of [1, 2, 3, 24, 100, 400, 1000]) {
      for (const modo of ["todos", "cuentas"] as const) {
        const { libres, cuentas, aparatos } = partesDelDia(porDia, modo);
        expect(libres + cuentas + aparatos, `${modo} ${porDia}`).toBe(porDia);
        if (porDia < 24) continue;
        expect(libres / porConexion(libres), `${modo} ${porDia}`).toBeGreaterThanOrEqual(modo === "todos" ? 4 : 0);
        expect(cuentas / porConexionDeCuentas(cuentas), `${modo} ${porDia}`).toBeGreaterThanOrEqual(8);
      }
    }
    const nora = await m.correo("entrar", await m.codigo({ correo: "nora@example.org" }));
    for (let i = 0; i < parte; i++) expect((await m.pedir({ correo: `p${i}@example.org` }, "190.129.1.1")).cuerpo, String(i)).not.toHaveProperty("soloCuentas");
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    // Desde otra dirección del mismo grupo, que es la misma conexión: contesta igual a quien tiene cuenta y a quien no.
    const salieron = m.correos.length;
    const [nadie, suya] = [await m.pedir({ correo: "nadie@example.org" }, "190.129.1.200"), await m.pedir({ correo: "nora@example.org" }, "190.129.1.200")];
    expect(nadie).toEqual({ estado: 200, cuerpo: { vence: Date.now() + CODIGO_VIVE_MS, otroEn: Date.now() + ESPERA_ENTRE_CODIGOS_MS, soloCuentas: true } });
    expect(suya).toEqual(nadie);
    await hasta(() => expect(m.correos.slice(salieron).map((x) => x.to)).toEqual(["nora@example.org"]));
    expect(m.de(await m.correo("entrar", { correo: "nora@example.org", ventana: VENTANA, codigo: m.ultimo() }, "190.129.1.200"))).toBe(m.de(nora));
    expect((await m.pedir({ correo: "otra@example.org" }, "190.129.2.2")).cuerpo).not.toHaveProperty("soloCuentas");
    // Aunque el objeto arranque de nuevo: está en la base.
    olvidarFrenosDeCorreo();
    expect((await m.pedir({ correo: "x@example.org" }, "190.129.1.1")).cuerpo).toMatchObject({ soloCuentas: true });
  });

  it("con IPv6 la parte es de toda la red, y cambiar de bloque no hace una conexión nueva", async () => {
    const m = montar();
    const parte = porConexion(paraCualquiera(CODIGOS_POR_DIA));
    for (let i = 0; i < parte; i++) expect((await m.pedir({ correo: `p${i}@example.org` }, `2001:db8:7:${i.toString(16)}::1`)).estado, String(i)).toBe(200);
    expect((await m.pedir({ correo: "otra@example.org" }, "2001:db8:7:ffff::1")).cuerpo).toMatchObject({ soloCuentas: true });
    expect((await m.pedir({ correo: "x@example.org" }, "2001:db8:8:1::1")).cuerpo).not.toHaveProperty("soloCuentas");
    // Y a un buzón, desde la misma red, le llega lo de una sola conexión.
    const n = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    for (let i = 0; i < 60; i++) {
      await n.pedir({}, `2001:db8:7:${i.toString(16)}::1`);
      pasa(10 * 60_000);
    }
    // En diez horas, los diez del día y uno por cada turno de tres horas que quedaba: ninguno por conexión nueva.
    expect(n.correos.length).toBeGreaterThanOrEqual(CODIGOS_POR_BUZON_Y_DIA);
    expect(n.correos.length).toBeLessThanOrEqual(CODIGOS_POR_BUZON_Y_DIA + 4);
  });

  it("desde una conexión no se gastan los de solo cuentas, y con todos gastados contesta tope a cualquiera, tenga cuenta o no", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "60" } });
    await conCuenta(m, [ANA]);
    const { libres, cuentas } = partesDelDia(60, "todos");
    // Una sola red pide todo lo que puede, a correos inventados.
    for (let i = 0; i < 40; i++) await m.pedir({ correo: `inventado${i}@example.org` }, "200.2.2.2");
    expect(await m.pedir({ correo: "uno-mas@example.org" }, "200.2.2.2")).toEqual(LLENO);
    expect((await m.objeto.administrar("estado")).cuerpo.correoPropio).toMatchObject({ pedidos: { libres: porConexion(libres), cuentas: porConexionDeCuentas(cuentas), aparatos: 0 } });
    // Desde muchas, sí. Ahí nadie más saca uno sin su marca, y no se sabe quién tiene cuenta.
    for (let i = 0; i < 60; i++) await m.pedir({ correo: `mas${i}@example.org` }, `200.3.${i}.1`);
    for (const correo of [ANA, "nadie@example.org"]) expect(await m.pedir({ correo }, "186.7.7.7"), correo).toEqual(LLENO);
    expect(lineas.filter((l) => l.includes("correo-parte-agotada")).map((l) => (JSON.parse(l) as { parte: string }).parte)).toEqual(["libres", "cuentas"]);
    vi.setSystemTime(MANANA);
    expect((await m.pedir({}, "186.7.7.7")).cuerpo).not.toHaveProperty("soloCuentas");
  });

  it("los de los aparatos con su marca nadie más los gasta: quien ya entró ahí saca el suyo con el día lleno", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "24" } });
    const { marca } = (await m.correo("entrar", await m.codigo())).cuerpo;
    for (let i = 0; i < 60; i++) await m.pedir({ correo: `inventado${i}@example.org` }, `200.3.${i}.1`);
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(await m.pedir()).toEqual(LLENO);
    // Contesta como los primeros del día, y dice si no salió: que tiene cuenta ya se sabe.
    expect((await m.correo("entrar", await m.codigo({ marca }))).estado).toBe(200);
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    m.envio.falla = "E_RECIPIENT_NOT_ALLOWED";
    expect(await m.pedir({ marca })).toEqual({ estado: 502, cuerpo: { motivo: "no-salio" } });
  });

  it("de la parte de los aparatos, pasada la mitad a cada buzón le tocan dos. Gastada, se pide como cualquiera", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "24" } });
    const gente = [ANA, "beto@example.org", "nora@example.org", "z@example.org"];
    const marcas = new Map<string, unknown>();
    for (const [i, correo] of gente.entries()) marcas.set(correo, (await m.correo("entrar", await m.codigo({ correo }, `200.4.${i}.1`))).cuerpo.marca);
    vi.setSystemTime(MANANA);
    const estado = async () => ((await m.objeto.administrar("estado")).cuerpo.correoPropio as { pedidos: Record<string, number> }).pedidos;
    const pide = async (correo: string, veces: number) => {
      for (let i = 0; i < veces; i++) {
        expect((await m.pedir({ correo, marca: marcas.get(correo) }, `200.5.${i}.1`)).estado, `${correo} ${i}`).toBe(200);
        pasa(ESPERA_ENTRE_CODIGOS_MS);
      }
    };
    // Una sola persona usa la mitad (4 de 8), y desde ahí la de ella sale de las partes de todos.
    await pide("z@example.org", 5);
    expect(await estado()).toEqual({ libres: 1, cuentas: 0, aparatos: 4 });
    for (const correo of gente.slice(0, 2)) await pide(correo, RESERVA_POR_BUZON);
    expect(await estado()).toEqual({ libres: 1, cuentas: 0, aparatos: 8 });
    await pide("nora@example.org", 1);
    expect(await estado()).toEqual({ libres: 2, cuentas: 0, aparatos: 8 });
  });

  /** Una persona con cuenta puesta a mano en la base: solo importa que esté. */
  const cuentaPuesta = async (m: ReturnType<typeof montar>, correo: string) =>
    m.sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, ?, ?, ?)", await personaDe(`google:${correo.replace(/\W/g, "")}`, LLAVE.PERSONA_SECRETO_V1), await huellaDeCorreo(correo, LLAVE.CORREO_SECRETO_V1), T, T);

  it("nada dice después si un correo tenía cuenta, esté donde esté la cuenta del día: ni lo que se contesta, ni lo que le llega a otra cuenta", async () => {
    const DIA = 24;
    const { libres, cuentas } = partesDelDia(DIA, "todos");
    /** Deja `usados` de los de solo cuentas gastados, pide a la víctima y mira de todas las formas en qué quedó. */
    const mirar = async (conCuenta: boolean, usados: number, falla: string | null) => {
      vi.setSystemTime(T);
      olvidarFrenosDeCorreo();
      const m = montar({ env: { CORREO_PROPIO_DIA: String(DIA) } });
      const propias = Array.from({ length: 6 }, (_, i) => `z${i}@example.org`);
      for (const correo of [...propias, ...(conCuenta ? [ANA] : [])]) await cuentaPuesta(m, correo);
      await gastarLosLibres(m);
      for (let i = 0; i < usados; i++) await m.pedir({ correo: propias[i % propias.length], ...(i < propias.length ? {} : { para: "perdida" }) }, `200.7.${i}.1`), pasa(ESPERA_ENTRE_CODIGOS_MS);
      const vistas: unknown[] = [];
      const ver = async (correo: string, desde: string) => {
        vistas.push(await m.pedir({ correo }, desde));
        // Cada pedido se mira con lo del anterior ya terminado.
        await new Promise((listo) => setTimeout(listo, 0));
      };
      m.envio.falla = falla;
      await ver(ANA, "200.9.9.9");
      m.envio.falla = null;
      pasa(ESPERA_ENTRE_CODIGOS_MS);
      for (const desde of ["200.9.9.9", "200.9.8.1"]) await ver("inventado@example.com", desde);
      pasa(TURNO_DE_UNA_NUEVA_MS);
      for (const [i, correo] of [...propias, ANA, propias[0] as string].entries()) await ver(correo, `200.9.${i}.1`), pasa(ESPERA_ENTRE_CODIGOS_MS);
      await calma();
      return { vistas, propias: m.correos.map((x) => x.to).filter((x) => x !== ANA) };
    };
    for (let usados = 0; usados <= cuentas; usados++) {
      const con = await mirar(true, usados, null);
      expect(con, String(usados)).toEqual(await mirar(false, usados, null));
      expect(con.propias.length).toBeGreaterThanOrEqual(libres);
    }
    // Tampoco si a la víctima no le pudo salir, porque falló.
    expect(await mirar(true, 1, "E_RECIPIENT_NOT_ALLOWED")).toEqual(await mirar(false, 1, "E_RECIPIENT_NOT_ALLOWED"));
    // Y si con ella se acabó la cuota de envío, no se contesta.
    expect((await mirar(true, 1, "E_DAILY_LIMIT_EXCEEDED")).vistas).toEqual((await mirar(false, 1, "E_DAILY_LIMIT_EXCEEDED")).vistas);
  }, 30_000);

  it("con solo cuentas, el correo se empieza a mandar cuando ya se contestó: lo que tarda no dice nada", async () => {
    const m = montar({ env: { CORREO_PROPIO: "cuentas" } });
    await cuentaPuesta(m, ANA);
    const envia = vi.spyOn(m.env.CORREO as { send: () => Promise<void> }, "send");
    const pedido = { ruta: "pedir", pedido: { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar" }, anfitrion: "127.0.0.1", ip: CASA } as const;
    expect(await m.objeto.correoPropio(pedido)).toMatchObject({ estado: 200, cuerpo: { soloCuentas: true } });
    expect(envia).not.toHaveBeenCalled();
    await hasta(() => expect(envia).toHaveBeenCalledTimes(1));
  });

  it("dos conexiones no gastan los de cuentas nuevas de todos, y cuando se acaban queda en el registro", async () => {
    const m = montar();
    for (const red of ["200.1.1.1", "200.1.2.1"]) for (let i = 0; i < 60; i++) await m.pedir({ correo: `i${i}@${red.replaceAll(".", "-")}.example` }, red);
    expect(m.correos).toHaveLength(2 * porConexion(paraCualquiera(CODIGOS_POR_DIA)));
    const nuevas = paraCualquiera(CODIGOS_POR_DIA) - m.correos.length;
    expect(nuevas).toBeGreaterThan(paraCualquiera(CODIGOS_POR_DIA) / 2);
    expect(lineas.join("\n")).not.toContain("correo-parte-agotada");
    for (let i = 0; i < nuevas; i++) expect((await m.pedir({ correo: `n${i}@example.org` }, `200.2.${i}.1`)).cuerpo, String(i)).not.toHaveProperty("soloCuentas");
    expect(lineas.filter((l) => l.includes("correo-parte-agotada"))).toHaveLength(1);
  });

  it("el paso a solo cuentas no dice si el último correo pedido tenía una", async () => {
    const testigo = async (conCuenta: boolean) => {
      const m = montar({ env: { CORREO_PROPIO_DIA: "8" } });
      if (conCuenta) await m.siempre("entrar", { cuerpo: { token: await m.google() } });
      for (let i = 1; i < paraCualquiera(8); i++) await m.pedir({ correo: `p${i}@example.org` }, `200.1.${i}.1`);
      await m.pedir({}, "200.1.50.1");
      return (await m.pedir({ correo: "testigo@example.org" }, "200.1.51.1")).cuerpo;
    };
    const con = await testigo(true);
    olvidarFrenosDeCorreo();
    expect(con).toHaveProperty("soloCuentas");
    expect(await testigo(false)).toEqual(con);
  });

  it("y por hora tiene además un freno en memoria, contra el abuso grueso", async () => {
    const m = montar();
    for (let i = 0; i < CODIGOS_POR_CONEXION_HORA; i++) await m.pedir({ correo: "ana@gmail.com" }, "190.129.1.1");
    expect(await m.pedir({}, "190.129.1.1")).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + 3_600_000 } });
    expect((await m.pedir({}, "190.129.2.2")).estado).toBe(200);
  });

  it("gastados los de cuentas nuevas, sigue saliendo para quien ya tiene la suya, y la respuesta es la misma para todos", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "16" } });
    const r = await m.correo("entrar", await m.codigo());
    await m.siempre("entrar", { cuerpo: { token: await m.google({ email: "google@example.org" }) } });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    for (let i = 1; i < paraCualquiera(16); i++) expect((await m.pedir({ correo: `p${i}@example.org` }, `200.1.${i}.1`)).cuerpo, String(i)).not.toHaveProperty("soloCuentas");
    const salieron = m.correos.length;
    const ahora = Date.now();
    const respuestas = [];
    for (const correo of [ANA, "google@example.org", "nadie@example.org"]) respuestas.push(await m.crudo("correo/pedir", { cuerpo: { correo, idioma: "es", ventana: VENTANA, para: "entrar" } }));
    for (const x of respuestas) expect(x).toEqual(respuestas[0]);
    expect(respuestas[0]).toMatchObject({ estado: 200, cuerpo: { vence: ahora + CODIGO_VIVE_MS, otroEn: ahora + ESPERA_ENTRE_CODIGOS_MS, soloCuentas: true } });
    await hasta(() => expect(m.correos.slice(salieron).map((x) => x.to)).toEqual([ANA, "google@example.org"]));
    vi.setSystemTime(ahora);
    // El de Ana sirve, y quien no recibió nada no averigua más probando.
    const codigo = (/\b(\d{3}) (\d{3})\b/.exec(m.correos[salieron]?.subject ?? "") ?? []).slice(1).join("");
    expect(m.de(await m.correo("entrar", { correo: ANA, ventana: VENTANA, codigo }))).toBe(m.de(r));
    for (const correo of ["google@example.org", "nadie@example.org"]) expect((await m.correo("entrar", { correo, ventana: VENTANA, codigo: "000000" })).cuerpo, correo).toEqual({ motivo: "codigo", razon: "equivocado" });
    // Un momento después, otra vez, también lo mismo.
    const otra = ahora + ESPERA_ENTRE_CODIGOS_MS;
    vi.setSystemTime(otra);
    for (const [i, correo] of ["google@example.org", "nadie@example.org"].entries()) expect((await m.crudo("correo/pedir", { ip: `10.9.${i}.9`, cuerpo: { correo, idioma: "es", ventana: VENTANA, para: "perdida" } })).cuerpo, correo).toEqual({ vence: otra + CODIGO_VIVE_MS, otroEn: otra + ESPERA_ENTRE_CODIGOS_MS, soloCuentas: true });
  });

  it("al llenarse los correos del día contesta tope con la hora en que vuelven, y al otro día vuelve", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "2" } });
    await m.correo("entrar", await m.codigo());
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect((await m.pedir({}, "200.1.1.1")).cuerpo).toMatchObject({ soloCuentas: true });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    for (const correo of [ANA, "c@example.org"]) expect(await m.pedir({ correo }, "200.1.2.1"), correo).toEqual(LLENO);
    expect(lineas.join("\n")).toContain("tope-dia");
    await hasta(() => expect(m.correos).toHaveLength(2));
    vi.setSystemTime(MANANA + 1);
    expect((await m.pedir({ correo: "c@example.org" })).estado).toBe(200);
    expect((await m.objeto.administrar("estado")).cuerpo.correoPropio).toEqual({ modo: "todos", topeDia: 2, partes: { libres: 1, cuentas: 1, aparatos: 0 }, pedidos: { libres: 1, cuentas: 0, aparatos: 0 }, hoy: { intentados: 1, nuevos: 1, cuotaAgotada: false, pasoLaMitad: true }, unidas: 0 });
  });

  it("si con solo cuentas un correo falla, probar un código no dice que a ese correo se le intentó mandar uno", async () => {
    const m = montar({ env: { CORREO_PROPIO: "cuentas" } });
    await conCuenta(m, [ANA]);
    m.envio.falla = "E_RECIPIENT_NOT_ALLOWED";
    const razones = [];
    for (const correo of [ANA, "nadie@example.org"]) {
      expect((await m.pedir({ correo })).cuerpo).toMatchObject({ soloCuentas: true });
      await new Promise((listo) => setTimeout(listo, 0));
      razones.push((await m.correo("entrar", { correo, ventana: VENTANA, codigo: "000000" })).cuerpo.razon);
    }
    expect(lineas.join("\n")).toContain("E_RECIPIENT_NOT_ALLOWED");
    expect(razones).toEqual(["equivocado", "equivocado"]);
  });

  it("con solo cuentas, si el nuevo no sale, el código que ya había llegado sigue sirviendo, tenga cuenta o no", async () => {
    const m = montar();
    await m.correo("entrar", await m.codigo({ correo: "con@example.org" }));
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const codigos = [await m.codigo({ correo: "con@example.org" }), await m.codigo({ correo: "sin@example.org" })];
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    m.env.CORREO_PROPIO = "cuentas";
    m.envio.falla = "E_RECIPIENT_NOT_ALLOWED";
    for (const c of codigos) expect((await m.pedir({ correo: c.correo })).cuerpo).toMatchObject({ soloCuentas: true });
    await hasta(() => expect(lineas.join("\n")).toContain("E_RECIPIENT_NOT_ALLOWED"));
    m.env.CORREO_PROPIO = "1";
    // Uno equivocado gasta intentos como siempre, y el bueno entra.
    for (const c of codigos) {
      for (let i = 1; i < INTENTOS_POR_CODIGO; i++) expect((await m.correo("entrar", { ...c, codigo: equivocado(c.codigo) })).cuerpo.razon).toBe("equivocado");
      expect((await m.correo("entrar", c)).estado, String(c.correo)).toBe(200);
    }
  });

  it("si se acabó la cuota de envío contesta tope, y no lo sigue intentando ese día", async () => {
    const m = montar();
    m.envio.falla = "E_DAILY_LIMIT_EXCEEDED";
    expect(await m.pedir()).toEqual({ estado: 503, cuerpo: { motivo: "tope", reintentarEn: MANANA } });
    m.envio.falla = null;
    expect(await m.pedir({ correo: "nora@example.org" })).toEqual({ estado: 503, cuerpo: { motivo: "tope", reintentarEn: MANANA } });
    expect(m.correos).toEqual([]);
  });

  it("si un correo no salió lo dice, cuenta como los demás, y no pisa el código que ya había llegado", async () => {
    const m = montar();
    const c = await m.codigo();
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    m.envio.falla = "E_RECIPIENT_NOT_ALLOWED";
    expect(await m.pedir()).toEqual({ estado: 502, cuerpo: { motivo: "no-salio" } });
    expect(lineas.join("\n")).not.toContain(ANA);
    // Un correo que siempre falla no gasta los de todos: tiene la misma espera y los mismos topes.
    expect(await m.pedir()).toMatchObject({ estado: 429, cuerpo: { motivo: "espera" } });
    expect((await m.correo("entrar", c)).estado).toBe(200);
  });

  it("la capa común: método, origen, cuerpo y forma, con el CORS del sitio", async () => {
    const m = montar();
    expect(await m.crudo("correo/pedir", { metodo: "GET" })).toMatchObject({ estado: 405, cuerpo: { motivo: "metodo" } });
    expect(await m.crudo("correo/pedir", { origen: "https://otro.example" })).toMatchObject({ estado: 403, cuerpo: { motivo: "origen" } });
    expect(await m.crudo("correo/pedir", { cuerpo: "x".repeat(9000) })).toMatchObject({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(await m.crudo("correo/pedir", { cuerpo: { correo: ANA } })).toMatchObject({ estado: 400, cuerpo: { motivo: "forma" } });
    expect(await m.crudo("correo/otra")).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
    expect(m.delObjeto).not.toHaveBeenCalled();
    expect((await m.crudo("correo/pedir", { cuerpo: { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar" } })).cabeceras["access-control-allow-origin"]).toBe(SITIO);
    m.delObjeto.mockRejectedValueOnce(new Error(`falló con ${ANA}`));
    expect(await m.crudo("correo/entrar", { cuerpo: { correo: ANA, codigo: "123456", ventana: VENTANA } })).toMatchObject({ estado: 500, cuerpo: { motivo: "interno" } });
    expect(lineas.join("\n")).not.toContain(ANA);
  });

  it("si sus tablas no se pudieron crear, contesta apagado y lo de siempre sigue", async () => {
    const m = montar({ sql: sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS codigos_de_correo/) });
    expect(await m.pedir()).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } });
    expect((await m.siempre("entrar", { cuerpo: { token: await m.google() } })).estado).toBe(200);
  });
});

describe("entrar con el código", () => {
  it("un correo que nadie usó: nace su cuenta, con su sesión de 30 días, y la próxima vez abre la misma", async () => {
    const m = montar();
    const r = await m.correo("entrar", await m.codigo());
    expect(r).toMatchObject({ estado: 200, cuerpo: { vence: T + SESION_MS } });
    expect(m.personas()).toEqual([m.de(r)]);
    expect((await m.siempre("estado", { sesion: String(r.cuerpo.sesion) })).cuerpo).toMatchObject({ llaves: [], topes: { puedeCrear: true } });
    pasa(27 * 86_400_000);
    const otra = await m.correo("entrar", await m.codigo({ correo: " Ana@EXAMPLE.org" }));
    expect(m.de(otra)).toBe(m.de(r));
    expect(otra.cuerpo.sujeto).toBe(r.cuerpo.sujeto);
    expect(m.personas()).toHaveLength(1);
    const nora = await m.correo("entrar", await m.codigo({ correo: "nora@example.org" }));
    expect(m.de(nora)).not.toBe(m.de(r));
    expect(nora.cuerpo.sujeto).not.toBe(r.cuerpo.sujeto);
  });

  it("con la sesión recién hecha se prepara un aparato, como con la de Google", async () => {
    const m = montar();
    const r = await m.correo("entrar", await m.codigo());
    const c = { sql: m.sql, cupos: (m.objeto as unknown as { cupos: unknown }).cupos, claves: { sesion: LLAVE.SESION_SECRETO }, reloj: () => Date.now() } as never;
    expect(await identidadDeSesion(String(r.cuerpo.sesion), c)).toMatchObject({ ok: true, persona: m.de(r) });
    pasa(180_000);
    expect(await identidadDeSesion(String(r.cuerpo.sesion), c)).toMatchObject({ ok: false, respuesta: { estado: 401, cuerpo: { razon: "vieja" } } });
  });

  it("un código sirve una sola vez: el mismo pedido repetido enseguida recibe la misma sesión, y después de un minuto ya no", async () => {
    const m = montar();
    const c = await m.codigo();
    const vencido = { estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } };
    const r = await m.correo("entrar", c);
    expect(r.estado).toBe(200);
    // Se cortó la conexión antes de la respuesta: la sesión es la de antes, con su hora, y no otra.
    pasa(REPETIR_ENTRAR_MS);
    expect(await m.correo("entrar", c)).toEqual(r);
    // Desde otra ventana, con otro número o con un Google al lado, no.
    expect(await m.correo("entrar", { ...c, ventana: OTRA_VENTANA })).toEqual(vencido);
    expect(await m.correo("entrar", { ...c, codigo: equivocado(c.codigo) })).toEqual(vencido);
    expect(await m.correo("entrar", { ...c, token: await m.google() })).toEqual(vencido);
    pasa(1);
    expect(await m.correo("entrar", c)).toEqual(vencido);
  });

  it("después de cerrar las sesiones, o con la cuenta bloqueada, repetir el pedido no da otra", async () => {
    for (const corta of ["cerrar", "bloquear"]) {
      vi.setSystemTime(T);
      const m = montar();
      const c = await m.codigo();
      const r = await m.correo("entrar", c);
      if (corta === "cerrar") await m.siempre("cerrar-sesiones", { sesion: String(r.cuerpo.sesion) });
      else m.sql.exec("UPDATE personas SET bloqueada = 1");
      expect(await m.correo("entrar", c), corta).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
    }
  });

  it("dos pedidos a la vez con el mismo código: una sola sesión", async () => {
    const m = montar();
    const c = await m.codigo();
    const [a, b] = await Promise.all([m.correo("entrar", c), m.correo("entrar", c)]);
    expect(a?.estado).toBe(200);
    expect(b).toEqual(a);
    expect(m.personas()).toHaveLength(1);
  });

  it("los códigos equivocados se cuentan por buzón y por día: después de veinte, un solo intento por código, y se avisa a la cuenta", async () => {
    const probar = async (conCuenta: boolean) => {
      vi.setSystemTime(MANANA);
      olvidarFrenosDeCorreo();
      const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
      const marca = conCuenta ? (await m.correo("entrar", await m.codigo())).cuerpo.marca : undefined;
      const vistas: unknown[] = [];
      let probados = 0;
      for (let i = 0; i < 23 * 4; i++) {
        pasa(TURNO_DE_UNA_NUEVA_MS);
        const desde = `200.1.${i}.1`;
        if ((await m.pedir({ ventana: OTRA_VENTANA, correo: i % 2 ? ANA : "ana+x@example.org" }, desde)).estado !== 200) continue;
        for (let k = 0; k < INTENTOS_POR_CODIGO; k++) {
          const r = await m.correo("entrar", { correo: i % 2 ? ANA : "ana+x@example.org", ventana: OTRA_VENTANA, codigo: equivocado(m.ultimo()) }, desde);
          vistas.push(r.cuerpo.razon);
          probados++;
          if (r.cuerpo.razon === "muchos") break;
        }
      }
      return { m, marca, vistas, probados };
    };
    const con = await probar(true);
    // Los topes de códigos y de equivocados juntos: unos cuarenta en el día, y no los 120 de 24 códigos con 5 intentos.
    expect(con.probados).toBeGreaterThan(FALLOS_POR_BUZON_Y_DIA);
    expect(con.probados).toBeLessThanOrEqual(FALLOS_POR_BUZON_Y_DIA + TECHO_POR_BUZON_Y_DIA);
    // Un solo aviso, a la cuenta. Desde su aparato sigue con sus cinco intentos, y no le avisa que entró.
    const avisos = () => con.m.correos.filter((x) => x.subject === AVISOS.prueban.asunto || x.subject === AVISOS.entraron.asunto).map((x) => x.subject);
    await hasta(() => expect(avisos()).toEqual([AVISOS.prueban.asunto]));
    const c = await con.m.codigo({ marca: con.marca });
    for (let i = 1; i < INTENTOS_POR_CODIGO; i++) expect((await con.m.correo("entrar", { ...c, codigo: equivocado(c.codigo) })).cuerpo.razon).toBe("equivocado");
    expect((await con.m.correo("entrar", c)).estado).toBe(200);
    await calma();
    expect(avisos()).toHaveLength(1);
    // Con un correo sin cuenta contesta igual, y no se avisa a nadie.
    const sin = await probar(false);
    expect(sin.vistas.slice(0, FALLOS_POR_BUZON_Y_DIA + 5)).toEqual(con.vistas.slice(0, FALLOS_POR_BUZON_Y_DIA + 5));
    await calma();
    expect(sin.m.correos.filter((x) => x.subject === AVISOS.prueban.asunto)).toEqual([]);
  });

  it("si un día así alguien entra con un código desde un aparato nuevo, se le avisa a la cuenta. Al otro día, no", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    await m.correo("entrar", await m.codigo());
    const entraron = () => m.correos.filter((x) => x.subject === AVISOS.entraron.asunto);
    for (let i = 0; i < FALLOS_POR_BUZON_Y_DIA / INTENTOS_POR_CODIGO; i++) {
      pasa(ESPERA_ENTRE_CODIGOS_MS);
      const mal = { ...(await m.codigo({ ventana: OTRA_VENTANA })), codigo: "x" };
      for (let k = 0; k < INTENTOS_POR_CODIGO; k++) await m.correo("entrar", { ...mal, codigo: equivocado(m.correos.filter((x) => x.subject.startsWith("Tu código")).at(-1)?.subject.replace(/\D/g, "") ?? "") });
    }
    pasa(TURNO_DE_UNA_NUEVA_MS);
    expect((await m.pedir({}, "186.2.2.2")).estado).toBe(200);
    expect((await m.correo("entrar", { correo: ANA, ventana: VENTANA, codigo: m.ultimo() }, "186.2.2.2")).estado).toBe(200);
    await hasta(() => expect(entraron()).toHaveLength(1));
    expect(entraron()[0]?.to).toBe(ANA);
    vi.setSystemTime(MANANA + 3_600_000);
    expect((await m.correo("entrar", await m.codigo())).estado).toBe(200);
    await calma();
    expect(entraron()).toHaveLength(1);
  });

  it("los avisos van en los dos idiomas, con las reglas de escritura y sin enlaces", () => {
    for (const a of Object.values(AVISOS)) {
      const [es = "", en = ""] = a.texto.split("------");
      expect(es).toMatch(/^Hola\./);
      expect(en).toMatch(/^[\x20-\x7e\n]*$/);
      expect(`${a.asunto}${a.texto}`).not.toMatch(/[;«»·—–→]|https?:/);
      expect(a.html).not.toMatch(/https?:|<a\b|href|<img/i);
    }
  });

  it("a los 10 minutos venció", async () => {
    const m = montar();
    const c = await m.codigo();
    pasa(CODIGO_VIVE_MS - 1);
    expect(await m.correo("entrar", { ...c, codigo: equivocado(c.codigo) })).toMatchObject({ cuerpo: { razon: "equivocado" } });
    pasa(1);
    expect(await m.correo("entrar", c)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
  });

  it("al quinto intento se acabó, y el sexto no entra ni con el código bueno. Otro código empieza de cero", async () => {
    const m = montar();
    const c = await m.codigo();
    const mal = { ...c, codigo: equivocado(c.codigo) };
    for (let i = 1; i <= 4; i++) expect(await m.correo("entrar", mal), String(i)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "equivocado" } });
    expect(await m.correo("entrar", mal)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "muchos" } });
    expect(await m.correo("entrar", c)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "muchos" } });
    expect(m.personas()).toEqual([]);
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect((await m.correo("entrar", await m.codigo())).estado).toBe(200);
  });

  it("pedido desde otra ventana no sirve, ni le gasta intentos ni lo reemplaza a la que lo pidió", async () => {
    const m = montar();
    const c = await m.codigo();
    for (let i = 0; i < 8; i++) expect(await m.correo("entrar", { ...c, ventana: OTRA_VENTANA })).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    await m.pedir({ ventana: OTRA_VENTANA });
    expect((await m.correo("entrar", c)).estado).toBe(200);
  });

  it("al mandar otro en la misma ventana vale el último", async () => {
    const m = montar();
    const primero = await m.codigo();
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const segundo = await m.codigo();
    // El del correo que llegó tarde no es uno mal escrito: lo dice, y no le gasta intentos al nuevo.
    if (primero.codigo !== segundo.codigo) for (let i = 0; i < 6; i++) expect(await m.correo("entrar", primero)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
    expect((await m.correo("entrar", segundo)).estado).toBe(200);
  });

  it("uno pedido para marcar un aparato no entra, y uno de otro correo tampoco", async () => {
    const m = montar();
    const c = await m.codigo({ para: "perdida" });
    expect(await m.correo("entrar", c)).toMatchObject({ estado: 401, cuerpo: { razon: "vencido" } });
    expect(await m.correo("perdida", { ...c, correo: "nora@example.org", cuenta: CUENTA })).toMatchObject({ estado: 401, cuerpo: { razon: "vencido" } });
  });

  it("una cuenta bloqueada no entra", async () => {
    const m = montar();
    await m.correo("entrar", await m.codigo());
    m.sql.exec("UPDATE personas SET bloqueada = 1");
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(await m.correo("entrar", await m.codigo())).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
  });

  it("después de cerrar todas las sesiones, la nueva vale", async () => {
    const m = montar();
    const r = await m.correo("entrar", await m.codigo());
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const c = await m.codigo();
    await m.siempre("cerrar-sesiones", { sesion: String(r.cuerpo.sesion) });
    expect((await m.siempre("estado", { sesion: String((await m.correo("entrar", c)).cuerpo.sesion) })).estado).toBe(200);
  });
});

describe("mismo correo, misma cuenta", () => {
  it("Google por esta ruta abre la misma cuenta que por la de siempre, con el sujeto que calcula el navegador", async () => {
    const m = montar();
    const a = await m.siempre("entrar", { cuerpo: { token: await m.google({ email: "ana@gmail.com" }) } });
    const t = await m.google({ email: "ana@gmail.com" });
    const b = await m.correo("entrar", { token: t });
    expect(m.de(b)).toBe(m.de(a));
    expect(b.cuerpo.sujeto).toBe(sujetoDelToken(t));
    expect(await m.correo("entrar", { token: t })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
  });

  it("primero Google y después el código: se pide Google una sola vez, y desde ahí los dos abren la misma", async () => {
    const m = montar();
    const g = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    const c = await m.codigo();
    expect(await m.correo("entrar", c)).toEqual({ estado: 409, cuerpo: { motivo: "falta-google" } });
    expect(m.personas()).toHaveLength(1);
    // El mismo código, con Google.
    const t = await m.google();
    const r = await m.correo("entrar", { ...c, token: t });
    expect(r.estado).toBe(200);
    expect(m.de(r)).toBe(m.de(g));
    expect(r.cuerpo.sujeto).toBe(sujetoDelToken(t));
    // Se avisa por correo, una vez, en los dos idiomas y sin decir con qué se entra.
    await hasta(() => expect(m.correos).toHaveLength(2));
    const aviso = m.correos.at(-1) as Mandado;
    expect(aviso.to).toBe(ANA);
    expect(aviso.subject).toBe("Tu cuenta tiene otra forma de entrar / Your account has another way to sign in");
    expect(aviso.text).toContain("Si no fuiste vos, respondé este correo");
    // El código solo ya alcanza, con el mismo sujeto y sin otro aviso.
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const solo = await m.correo("entrar", await m.codigo());
    expect(m.de(solo)).toBe(m.de(g));
    expect(solo.cuerpo.sujeto).toBe(r.cuerpo.sujeto);
    expect(m.personas()).toHaveLength(1);
    expect(m.correos.filter((x) => x.subject === aviso.subject)).toHaveLength(1);
  });

  it("primero el código y después Google: se pide el código una sola vez, y Google abre la del correo en todas las rutas", async () => {
    const m = montar();
    const c = await m.correo("entrar", await m.codigo());
    m.cuentaDe(m.de(c));
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const t = await m.google();
    expect(await m.correo("entrar", { token: t })).toEqual({ estado: 409, cuerpo: { motivo: "falta-codigo" } });
    expect(m.personas()).toHaveLength(1);
    const r = await m.correo("entrar", { ...(await m.codigo()), token: t });
    expect(r.estado).toBe(200);
    expect(m.de(r)).toBe(m.de(c));
    expect(r.cuerpo.sujeto).toBe(c.cuerpo.sujeto);
    const solo = await m.correo("entrar", { token: await m.google() });
    expect([m.de(solo), solo.cuerpo.sujeto]).toEqual([m.de(c), c.cuerpo.sujeto]);
    // La ruta de siempre, y marcar perdido con Google.
    const deSiempre = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    expect([m.de(deSiempre), deSiempre.cuerpo.sujeto]).toEqual([m.de(c), c.cuerpo.sujeto]);
    expect(await m.siempre("perdida", { cuerpo: { token: await m.google({}, "perdida"), cuenta: CUENTA } })).toMatchObject({ estado: 200, cuerpo: { sujeto: c.cuerpo.sujeto } });
    expect(m.personas()).toHaveLength(1);
    // Con la variable apagada después, lo que ya se unió sigue abriendo la misma: nadie pierde su cuenta.
    m.env.CORREO_PROPIO = "0";
    const apagado = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    expect([m.de(apagado), apagado.cuerpo.sujeto]).toEqual([m.de(c), c.cuerpo.sujeto]);
  });

  it("por la ruta de siempre, Google tampoco abre una segunda cuenta: falta el código, y el mismo Google sirve después", async () => {
    const m = montar();
    const c = await m.correo("entrar", await m.codigo());
    const t = await m.google();
    expect(await m.siempre("entrar", { cuerpo: { token: t } })).toEqual({ estado: 409, cuerpo: { motivo: "falta-codigo" } });
    // También con el correo propio apagado después: una segunda cuenta ya no se junta.
    m.env.CORREO_PROPIO = "0";
    expect(await m.siempre("entrar", { cuerpo: { token: await m.google() } })).toEqual({ estado: 409, cuerpo: { motivo: "falta-codigo" } });
    m.env.CORREO_PROPIO = "1";
    expect(m.personas()).toEqual([m.de(c)]);
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(m.de(await m.correo("entrar", { ...(await m.codigo()), token: t }))).toBe(m.de(c));
    // Un Gmail, u otro correo, entra como siempre y sin nada de más en la respuesta.
    for (const [sub, email] of [["2002", "ana@gmail.com"], ["3003", "nora@example.org"]] as const) expect(Object.keys((await m.siempre("entrar", { cuerpo: { token: await m.google({ sub, email }) } })).cuerpo)).toEqual(["sesion", "vence"]);
  });

  it("no alcanza con que el correo coincida: un Google de otro correo no se une, y no gasta el código", async () => {
    const m = montar();
    await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    const c = await m.codigo();
    for (const email of ["nora@example.org", "ana@gmail.com"]) expect(await m.correo("entrar", { ...c, token: await m.google({ sub: "2002", email }) }), email).toEqual({ estado: 409, cuerpo: { motivo: "otra-cuenta" } });
    expect(m.sql.exec("SELECT * FROM formas_de_entrar").toArray()).toEqual([]);
    expect((await m.correo("entrar", { ...c, token: await m.google() })).estado).toBe(200);
  });

  it("con un código que no es, Google solo no une nada", async () => {
    const m = montar();
    await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    const c = await m.codigo();
    const t = await m.google();
    expect(await m.correo("entrar", { ...c, codigo: equivocado(c.codigo), token: t })).toMatchObject({ estado: 401, cuerpo: { razon: "equivocado" } });
    // El mismo toque de Google sirve para corregir el código.
    expect((await m.correo("entrar", { ...c, token: t })).estado).toBe(200);
  });

  it("si las dos cuentas ya existen no se junta nada solo: cada forma abre la suya", async () => {
    const m = montar();
    const c = await m.correo("entrar", await m.codigo());
    // La de Google entró antes con otro correo, y después lo cambió por este.
    await m.siempre("entrar", { cuerpo: { token: await m.google({ email: "vieja@example.org" }) } });
    const g = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    expect(m.de(g)).not.toBe(m.de(c));
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const codigo = await m.codigo();
    expect(await m.correo("entrar", { ...codigo, token: await m.google() })).toEqual({ estado: 409, cuerpo: { motivo: "dos-cuentas" } });
    expect(m.de(await m.correo("entrar", codigo))).toBe(m.de(c));
    expect(m.de(await m.correo("entrar", { token: await m.google() }))).toBe(m.de(g));
    expect(m.sql.exec("SELECT * FROM formas_de_entrar").toArray()).toEqual([]);
  });

  it("dos personas con el mismo correo de empresa: el código solo no abre ninguna, y con Google abre la de ese Google", async () => {
    const m = montar();
    const vieja = await m.siempre("entrar", { cuerpo: { token: await m.google({ sub: "1001" }) } });
    const nueva = await m.siempre("entrar", { cuerpo: { token: await m.google({ sub: "2002" }) } });
    const c = await m.codigo();
    expect(await m.correo("entrar", c)).toEqual({ estado: 409, cuerpo: { motivo: "falta-google" } });
    expect(m.de(await m.correo("entrar", { ...c, token: await m.google({ sub: "2002" }) }))).toBe(m.de(nueva));
    expect(m.de(await m.correo("entrar", { token: await m.google({ sub: "1001" }) }))).toBe(m.de(vieja));
  });

  it("el código no es una vuelta para una cuenta de Google bloqueada, ni Google para una del correo", async () => {
    const m = montar();
    await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    await m.correo("entrar", await m.codigo({ correo: "nora@example.org" }));
    m.sql.exec("UPDATE personas SET bloqueada = 1");
    const c = await m.codigo();
    expect(await m.correo("entrar", c)).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
    expect(await m.correo("entrar", { ...c, token: await m.google() })).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
    expect(await m.correo("entrar", { token: await m.google({ sub: "3003", email: "nora@example.org" }) })).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
    expect(m.personas()).toHaveLength(2);
  });

  it("el exporte lleva las uniones, y nunca los códigos", async () => {
    const m = montar();
    const vacio = (await m.objeto.administrar("exportar")).cuerpo.tablas as Record<string, unknown>;
    expect(Object.keys(vacio)).not.toContain("formas_de_entrar");
    await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    await m.correo("entrar", { ...(await m.codigo()), token: await m.google() });
    const tablas = (await m.objeto.administrar("exportar")).cuerpo.tablas as Record<string, unknown[]>;
    expect(tablas.formas_de_entrar).toMatchObject([{ persona: await deGoogle(), creado: T }]);
    expect(Object.keys(tablas)).not.toContain("codigos_de_correo");
  });
});

describe("el exporte, si lo del correo no se puede leer", () => {
  for (const tabla of ["formas_de_entrar", "cuentas_de_correo"]) {
    it(`${tabla}: las demás tablas salen igual, y queda dicho cuál faltó`, async () => {
      const m = montar({ env: { CORREO_PROPIO: "0" }, sql: sqlQueFallaEn(new RegExp(`table_info\\(${tabla}\\)`)) });
      const r = await m.objeto.administrar("exportar");
      expect(r).toMatchObject({ estado: 200, cuerpo: { incompleto: [tabla] } });
      expect(Object.keys(r.cuerpo.tablas as object)).toEqual(expect.arrayContaining(["uso", "cuentas"]));
      expect(lineas.join("\n")).toContain("exporte-incompleto");
    });
  }
});

describe("con CORREO_PROPIO en cuentas, no nacen cuentas nuevas y las que hay siguen entrando", () => {
  it("quien nació con un código entra, y quien no tiene cuenta recibe la misma respuesta sin que salga nada", async () => {
    const m = montar();
    const r = await m.correo("entrar", await m.codigo());
    m.env.CORREO_PROPIO = "cuentas";
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const [suya, nadie] = [await m.pedir(), await m.pedir({ correo: "nadie@example.org" })];
    expect(nadie).toEqual(suya);
    expect(suya.cuerpo).toMatchObject({ soloCuentas: true });
    await hasta(() => expect(m.correos).toHaveLength(2));
    expect(m.de(await m.correo("entrar", { correo: ANA, ventana: VENTANA, codigo: m.ultimo() }))).toBe(m.de(r));
    expect(m.correos.map((x) => x.to)).toEqual([ANA, ANA]);
    expect((await m.objeto.administrar("estado")).cuerpo.correoPropio).toMatchObject({ modo: "cuentas" });
  });

  it("un código de cuenta nueva que había salido justo antes ya no la abre", async () => {
    const m = montar();
    const c = await m.codigo();
    m.env.CORREO_PROPIO = "cuentas";
    expect(await m.correo("entrar", c)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
    expect(m.personas()).toEqual([]);
    expect((await m.correo("entrar", { token: await m.google() })).estado).toBe(200);
  });
});

describe("el regalo de una cuenta que nació con un código", () => {
  const regalo = async (m: ReturnType<typeof montar>, correo: string, n = 0) => {
    const r = await m.correo("entrar", await m.codigo({ correo }));
    return (await m.siempre("regalo", { cuerpo: {}, sesion: String(r.cuerpo.sesion), ip: `200.3.${n}.1` })).cuerpo;
  };
  const nueva = () => montar({ env: { CORREO_PROPIO_DIA: "1000" } });

  it("es uno por buzón, con cualquier etiqueta, y también si lo pide después con Google", async () => {
    const m = nueva();
    expect(await regalo(m, "ana+1@example.org")).toMatchObject({ dado: true });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(await regalo(m, "ana+2@example.org")).toEqual({ dado: false, motivo: "otro-camino" });
    const g = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    expect((await m.siempre("regalo", { cuerpo: {}, sesion: String(g.cuerpo.sesion) })).cuerpo).toEqual({ dado: false, motivo: "otro-camino" });
  });

  it("un dominio propio tiene unos pocos por día, y uno de un servicio de correo no se cuenta junto", async () => {
    const m = nueva();
    for (let i = 0; i < REGALOS_POR_DOMINIO_DIA; i++) expect(await regalo(m, `p${i}@${i % 2 ? "a." : ""}empresa.example`, i), String(i)).toMatchObject({ dado: true });
    pasa(3_600_001);
    expect(await regalo(m, "otra@b.empresa.example", 50)).toEqual({ motivo: "freno", que: "dia" });
    expect(await regalo(m, "nora@otra.example", 51)).toMatchObject({ dado: true });
    pasa(86_400_000);
    expect(await regalo(m, "mas@empresa.example", 52)).toMatchObject({ dado: true });
  });

  it("usa solo su parte de los del día y de la hora: a quien entra con Google le quedan los suyos", async () => {
    const m = nueva();
    let n = 0;
    const dados = async (cuantos: number) => {
      for (let i = 0; i < cuantos; i++) expect(await regalo(m, `p@d${n}.example`, n++), String(n)).toMatchObject({ dado: true });
    };
    await dados(5);
    expect(await regalo(m, "p@hora.example", 80)).toEqual({ motivo: "freno", que: "hora" });
    pasa(3_600_001);
    await dados(5);
    pasa(3_600_001);
    expect(await regalo(m, "p@dia.example", 81)).toEqual({ motivo: "freno", que: "dia" });
    const g = await m.siempre("entrar", { cuerpo: { token: await m.google({ email: "beto@gmail.com" }) } });
    expect((await m.siempre("regalo", { cuerpo: {}, sesion: String(g.cuerpo.sesion) })).cuerpo).toMatchObject({ dado: true });
  });

  it("qué es un dominio propio y qué es un buzón", () => {
    expect(["ana@outlook.com", "ana@hotmail.com.ar", "ana@icloud.com"].map(dominioPropio)).toEqual([null, null, null]);
    // Gente que no se conoce comparte el servicio, también el de su país o el de su proveedor de internet.
    expect(["yahoo.com.co", "yahoo.com.ve", "hotmail.com.bo", "outlook.com.py", "gmx.de", "web.de", "mail.com", "tutanota.com", "yandex.com", "entelnet.bo", "cotas.com.bo"].filter((d) => dominioPropio(`ana@${d}`) !== null)).toEqual([]);
    expect(["ana@a.empresa.com.bo", "ana@empresa.com.bo", "ana@b.empresa.org", "ana@empresa.org"].map(dominioPropio)).toEqual(["empresa.com.bo", "empresa.com.bo", "empresa.org", "empresa.org"]);
    expect(["ana+x+y@example.org", "ana@example.org", "+x@example.org"].map(sinEtiqueta)).toEqual([ANA, ANA, "+x@example.org"]);
  });
});

describe("marcar un aparato perdido con el código", () => {
  it("lo marca, corta las sesiones de antes y da una nueva. El mismo pedido otra vez contesta igual", async () => {
    const m = montar();
    const r = await m.correo("entrar", await m.codigo());
    m.cuentaDe(m.de(r));
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    const pedido = { ...(await m.codigo({ para: "perdida" })), cuenta: CUENTA };
    const p = await m.correo("perdida", pedido);
    expect(p).toMatchObject({ estado: 200, cuerpo: { estado: "perdida", sujeto: r.cuerpo.sujeto } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "perdida" }]);
    expect(await m.siempre("estado", { sesion: String(r.cuerpo.sesion) })).toMatchObject({ estado: 401, cuerpo: { razon: "cortada" } });
    expect((await m.siempre("estado", { sesion: String(p.cuerpo.sesion) })).estado).toBe(200);
    pasa(1_000);
    expect(await m.correo("perdida", pedido)).toMatchObject({ estado: 200 });
    // Después de otro corte, ya no.
    await m.siempre("cerrar-sesiones", { sesion: String(p.cuerpo.sesion) });
    expect(await m.correo("perdida", pedido)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
  });

  it("si la cuenta es de un Google que no se unió, lo dice sin gastar el código, y unida sí se marca", async () => {
    const m = montar();
    const g = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    m.cuentaDe(m.de(g));
    const pedido = { ...(await m.codigo({ para: "perdida" })), cuenta: CUENTA };
    // Con un código que no es, no dice nada de la cuenta.
    expect(await m.correo("perdida", { ...pedido, codigo: equivocado(pedido.codigo) })).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "equivocado" } });
    expect(await m.correo("perdida", pedido)).toEqual({ estado: 409, cuerpo: { motivo: "falta-google" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "activa" }]);
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect((await m.correo("entrar", { ...(await m.codigo()), token: await m.google() })).estado).toBe(200);
    // El mismo código, que no se había gastado.
    expect((await m.correo("perdida", pedido)).estado).toBe(200);
  });

  it("al revés, si la cuenta entra con un código y se marca con un Google sin unir, falta el código y el mismo Google sirve después", async () => {
    const m = montar();
    const c = await m.correo("entrar", await m.codigo());
    m.cuentaDe(m.de(c));
    const t = await m.google({}, "perdida");
    expect(await m.siempre("perdida", { cuerpo: { token: t, cuenta: CUENTA } })).toEqual({ estado: 409, cuerpo: { motivo: "falta-codigo" } });
    expect(m.sql.exec("SELECT estado FROM cuentas_llave").toArray()).toEqual([{ estado: "activa" }]);
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect((await m.correo("entrar", { ...(await m.codigo()), token: await m.google() })).estado).toBe(200);
    expect((await m.siempre("perdida", { cuerpo: { token: t, cuenta: CUENTA } })).estado).toBe(200);
  });

  it("la de otra persona no", async () => {
    const m = montar();
    m.cuentaDe(m.de(await m.correo("entrar", await m.codigo({ correo: "nora@example.org" }))));
    await m.correo("entrar", await m.codigo());
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(await m.correo("perdida", { ...(await m.codigo({ para: "perdida" })), cuenta: CUENTA })).toEqual({ estado: 403, cuerpo: { motivo: "ajena" } });
  });
});

describe("las cuentas de antes que entraban con correo", () => {
  async function conProveedor(fichas: Record<string, FichaDelRegalo>, usuarios = Object.keys(fichas)) {
    const m = montar();
    const h = await huellaDeCorreo(ANA, LLAVE.CORREO_SECRETO_V1);
    for (const u of usuarios) m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", h, u, T);
    const preguntadas: string[] = [];
    const ficha = async (u: string): Promise<FichaDelRegalo> => {
      preguntadas.push(u);
      return fichas[u] ?? { ok: false, falla: "pasajera" };
    };
    const turno = new TurnoDeFichas(() => Date.now());
    const o = m.objeto as unknown as { dependenciasDeUnir: () => Promise<unknown> };
    vi.spyOn(o, "dependenciasDeUnir").mockImplementation(async () => ({ verificar: async () => ({ ok: false, motivo: "sesion" }), ficha, turno, freno: new FrenoDeSellar() }));
    const uniones = () => m.sql.exec("SELECT usuario, persona, via FROM uniones ORDER BY usuario").toArray();
    return { ...m, preguntadas, uniones, turno };
  }
  const NACIDA: FichaDelRegalo = { ok: true, correo: ANA, probado: true, soloCorreo: true };

  it("la que nació con correo se une sola al entrar con el código, y no se vuelve a preguntar por ella", async () => {
    const m = await conProveedor({ "prov-1": NACIDA });
    const r = await m.correo("entrar", await m.codigo());
    expect(m.uniones()).toEqual([{ usuario: "prov-1", persona: m.de(r), via: "correo" }]);
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    await m.correo("entrar", await m.codigo());
    expect(m.preguntadas).toEqual(["prov-1"]);
  });

  it("si el buzón cambió de manos no se une ninguna: pueden ser de quien lo tenía antes", async () => {
    const m = await conProveedor({ "prov-1": NACIDA });
    const antes = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    const o = m.objeto as unknown as { formasDeEntrarAMano: (a: string, d: unknown) => Promise<{ estado: number; cuerpo: { formas?: Array<{ forma: string }> } }> };
    crearTablaDeFormas(m.sql);
    const [codigo] = (await o.formasDeEntrarAMano("llave-formas", { correo: ANA })).cuerpo.formas ?? [];
    expect((await o.formasDeEntrarAMano("llave-soltar", { correo: ANA, forma: codigo?.forma })).estado).toBe(200);
    const r = await m.correo("entrar", await m.codigo());
    expect(r.estado).toBe(200);
    expect(m.de(r)).not.toBe(m.de(antes));
    // La marca de un aparato vale para la cuenta que ese correo abre hoy. Si vuelve a cambiar de manos, la de antes ya no sirve.
    pasa(1_000);
    expect((await m.pedir()).cuerpo).toMatchObject({ motivo: "espera" });
    expect((await m.pedir({ marca: r.cuerpo.marca })).estado).toBe(200);
    pasa(ESPERA_ENTRE_CODIGOS_MS - 2_000);
    const { formas = [] } = (await o.formasDeEntrarAMano("llave-formas", { correo: ANA })).cuerpo;
    expect((await o.formasDeEntrarAMano("llave-soltar", { correo: ANA, forma: formas[0]?.forma })).estado).toBe(200);
    expect((await m.pedir({ marca: r.cuerpo.marca })).cuerpo).toMatchObject({ motivo: "espera" });
    expect(m.uniones()).toEqual([]);
    expect(m.preguntadas).toEqual([]);
  });

  it("no se unen: la que nació con Google, la que hoy tiene otro correo, la que no se pudo leer y las altas a mano", async () => {
    const m = await conProveedor({ "prov-g": { ok: true, correo: ANA, probado: true }, "prov-o": { ...NACIDA, correo: "nora@example.org" }, "prov-x": { ok: false, falla: "definitiva" } }, ["prov-g", "prov-o", "prov-x", "cuenta:G"]);
    expect((await m.correo("entrar", await m.codigo())).estado).toBe(200);
    expect(m.uniones()).toEqual([]);
    expect(m.preguntadas).not.toContain("cuenta:G");
  });

  it("las que no eran de correo se preguntan una sola vez, y no tapan a la que sí era", async () => {
    const DE_GOOGLE: FichaDelRegalo = { ok: true, correo: ANA, probado: true };
    const m = await conProveedor({ "prov-1": DE_GOOGLE, "prov-2": DE_GOOGLE, "prov-3": DE_GOOGLE, "prov-4": NACIDA });
    const r = await m.correo("entrar", await m.codigo());
    expect(m.preguntadas).toEqual(["prov-1", "prov-2", "prov-3"]);
    pasa(60_001);
    await m.correo("entrar", await m.codigo());
    expect(m.preguntadas).toEqual(["prov-1", "prov-2", "prov-3", "prov-4"]);
    expect(m.uniones()).toEqual([{ usuario: "prov-4", persona: m.de(r), via: "correo" }]);
  });

  it("nunca ocupa el lugar del regalo de quien se anota: se piden de a una y como fondo", async () => {
    const m = await conProveedor({ "prov-1": NACIDA, "prov-2": NACIDA });
    m.turno.ficha("de-fondo", () => new Promise(() => undefined), "fondo");
    expect((await m.correo("entrar", await m.codigo())).estado).toBe(200);
    expect(m.preguntadas).toEqual([]);
    expect(m.turno.hayLugar("alta")).toBe(true);
  });

  it("si una de ese correo ya es de otra persona, o las uniones están en pausa, no une ninguna", async () => {
    const m = await conProveedor({ "prov-1": NACIDA, "prov-2": NACIDA });
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('prov-2', 'v1:otra', NULL, 'a-mano', 1)");
    await m.correo("entrar", await m.codigo());
    expect(m.uniones()).toEqual([{ usuario: "prov-2", persona: "v1:otra", via: "a-mano" }]);
    const p = await conProveedor({ "prov-1": NACIDA });
    p.sql.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES ('llave_union', '1', 0)");
    expect((await p.correo("entrar", await p.codigo())).estado).toBe(200);
    expect(p.uniones()).toEqual([]);
  });
});

it("el código son siempre 6 números, y salen todos", () => {
  const codigos = Array.from({ length: 500 }, codigoAlAzar);
  for (const c of codigos) expect(c).toMatch(/^[0-9]{6}$/);
  expect(new Set(codigos.join("")).size).toBe(10);
});

it("sin mensajero no atiende aunque le llegue un pedido", async () => {
  expect(await atenderCorreoEnElObjeto({ ruta: "pedir", pedido: { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar" }, anfitrion: "127.0.0.1", ip: "1.1.1.1" }, null)).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
});
