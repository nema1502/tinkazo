/**
 * Entrar con el correo y un código, de punta a punta por el Worker y el objeto, sin Cloudflare, sin Google y sin mandar nada: el
 * enlace de envío es de mentira y anota cada correo, y los tokens se firman acá. Cada respuesta se mira contra el contrato.
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sujetoDelToken } from "../../../../src/llave/aparato";
import { type RutaDeCorreo, problemaDeRespuestaDeCorreo } from "../../../../src/llave/contrato-correo";
import { NOMBRES_DE_RUTAS, type RutaLlave, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import type { FichaDelRegalo } from "../pollar";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { TurnoDeFichas } from "../fichas-proveedor";
import { CODIGOS_POR_HORA, CODIGO_VIVE_MS, ESPERA_ENTRE_CODIGOS_MS, codigoAlAzar } from "./codigo-por-correo";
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
  const correo = async (ruta: RutaDeCorreo, cuerpo: unknown, desde?: string) => {
    const r = await crudo(`correo/${ruta}`, { cuerpo, ...(desde ? { ip: desde } : {}) });
    expect(problemaDeRespuestaDeCorreo(ruta, r.estado, r.cuerpo), `${ruta} ${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return { estado: r.estado, cuerpo: r.cuerpo };
  };
  /** Una de las rutas de siempre. */
  const siempre = async (ruta: RutaLlave, x: { cuerpo?: unknown; sesion?: string } = {}) => {
    const r = await crudo(ruta, { ...x, metodo: ruta === "estado" ? "GET" : "POST" });
    expect(problemaDeRespuesta(ruta, r.estado, r.cuerpo), `${ruta} ${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return { estado: r.estado, cuerpo: r.cuerpo };
  };
  const pedir = (x: Record<string, unknown> = {}, desde?: string) => correo("pedir", { correo: ANA, idioma: "es", ventana: VENTANA, para: "entrar", ...x }, desde);
  /** El código del último correo que salió. */
  const ultimo = () => (/\b(\d{3}) (\d{3})\b/.exec(correos.at(-1)?.subject ?? "") ?? []).slice(1).join("");
  /** Pide un código y lo lee del correo. */
  const codigo = async (x: Record<string, unknown> = {}) => {
    const r = await pedir(x);
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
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

const equivocado = (codigo: string) => (codigo === "000000" ? "000001" : "000000");
const deGoogle = (sub = "1001") => personaDe(`google:${sub}`, LLAVE.PERSONA_SECRETO_V1);

describe("con CORREO_PROPIO distinto del 1 exacto, todo contesta lo de siempre", () => {
  const apagados: Array<[string, Record<string, unknown>]> = [
    ["sin la variable", { CORREO_PROPIO: undefined }],
    ...["", "0", "true", "si", " 1", "1 ", "01"].map((v): [string, Record<string, unknown>] => [JSON.stringify(v), { CORREO_PROPIO: v }]),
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
      expect(tablas.filter((t) => /codigos_de_correo|formas_de_entrar/.test(t))).toEqual([]);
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

  it("ni el código, ni el correo, ni el número de la ventana quedan en la base, en la respuesta o en el registro", async () => {
    const m = montar();
    const c = await m.codigo();
    await m.correo("entrar", { ...c, codigo: equivocado(c.codigo) });
    const r = await m.correo("entrar", c);
    expect(r.estado).toBe(200);
    const guardado = JSON.stringify(["codigos_de_correo", "personas", "ajustes", "formas_de_entrar"].map((t) => m.sql.exec(`SELECT * FROM ${t}`).toArray()));
    for (const texto of [guardado, lineas.join("\n"), JSON.stringify(r)]) for (const dato of [c.codigo, ANA, "example", VENTANA]) expect(texto, dato).not.toContain(dato);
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

  it("uno cada 30 segundos y cinco por hora por correo, desde cualquier ventana y conexión", async () => {
    const m = montar();
    expect((await m.pedir()).estado).toBe(200);
    pasa(ESPERA_ENTRE_CODIGOS_MS - 1);
    expect(await m.pedir({ ventana: OTRA_VENTANA, correo: "ANA@example.org" })).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + ESPERA_ENTRE_CODIGOS_MS } });
    expect((await m.pedir({ correo: "nora@example.org" })).estado).toBe(200);
    for (let i = 1; i < CODIGOS_POR_HORA; i++) {
      pasa(ESPERA_ENTRE_CODIGOS_MS);
      expect((await m.pedir()).estado, String(i)).toBe(200);
    }
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect(await m.pedir()).toEqual({ estado: 429, cuerpo: { motivo: "espera", reintentarEn: T + 3_600_000 } });
    vi.setSystemTime(T + 3_600_000);
    expect((await m.pedir()).estado).toBe(200);
  });

  it("la misma conexión tiene un tope alto: una sala entera entra, y uno que no para se frena", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "1000" } });
    for (let i = 0; i < CODIGOS_POR_CONEXION_HORA; i++) expect((await m.pedir({ correo: `p${i}@example.org` }, "190.129.1.1")).estado).toBe(200);
    expect(CODIGOS_POR_CONEXION_HORA).toBeGreaterThanOrEqual(300);
    expect(await m.pedir({ correo: "otra@example.org" }, "190.129.1.1")).toEqual({ estado: 429, cuerpo: { motivo: "ip", reintentarEn: T + 3_600_000 } });
    expect((await m.pedir({ correo: "otra@example.org" }, "190.129.2.2")).estado).toBe(200);
  });

  it("al llenarse los correos del día contesta tope, y al otro día vuelve", async () => {
    const m = montar({ env: { CORREO_PROPIO_DIA: "2" } });
    expect((await m.pedir({ correo: "a@example.org" })).estado).toBe(200);
    expect((await m.pedir({ correo: "b@example.org" })).estado).toBe(200);
    expect(await m.pedir({ correo: "c@example.org" })).toEqual({ estado: 503, cuerpo: { motivo: "tope" } });
    expect(m.correos).toHaveLength(2);
    vi.setSystemTime(Date.UTC(2026, 11, 25, 0, 0, 1));
    expect((await m.pedir({ correo: "c@example.org" })).estado).toBe(200);
    expect((await m.objeto.administrar("estado")).cuerpo.correoPropio).toEqual({ topeDia: 2, hoy: { intentados: 1, cuotaAgotada: false }, unidas: 0 });
  });

  it("si se acabó la cuota de envío contesta tope, y no lo sigue intentando ese día", async () => {
    const m = montar();
    m.envio.falla = "E_DAILY_LIMIT_EXCEEDED";
    expect(await m.pedir()).toEqual({ estado: 503, cuerpo: { motivo: "tope" } });
    m.envio.falla = null;
    expect(await m.pedir({ correo: "nora@example.org" })).toEqual({ estado: 503, cuerpo: { motivo: "tope" } });
    expect(m.correos).toEqual([]);
  });

  it("si un correo no salió lo dice, y se puede probar otra vez enseguida", async () => {
    const m = montar();
    m.envio.falla = "E_RECIPIENT_NOT_ALLOWED";
    expect(await m.pedir()).toEqual({ estado: 502, cuerpo: { motivo: "no-salio" } });
    expect(lineas.join("\n")).not.toContain(ANA);
    m.envio.falla = null;
    expect((await m.correo("entrar", await m.codigo())).estado).toBe(200);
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

  it("un código sirve una sola vez", async () => {
    const m = montar();
    const c = await m.codigo();
    expect((await m.correo("entrar", c)).estado).toBe(200);
    expect(await m.correo("entrar", c)).toEqual({ estado: 401, cuerpo: { motivo: "codigo", razon: "vencido" } });
  });

  it("dos pedidos a la vez con el mismo código: entra uno solo", async () => {
    const m = montar();
    const c = await m.codigo();
    const r = await Promise.all([m.correo("entrar", c), m.correo("entrar", c)]);
    expect(r.map((x) => x.estado).sort()).toEqual([200, 401]);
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
    if (primero.codigo !== segundo.codigo) expect(await m.correo("entrar", primero)).toMatchObject({ cuerpo: { razon: "equivocado" } });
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
    expect(m.de(await m.siempre("entrar", { cuerpo: { token: await m.google() } }))).toBe(m.de(c));
    expect((await m.siempre("perdida", { cuerpo: { token: await m.google({}, "perdida"), cuenta: CUENTA } })).estado).toBe(200);
    expect(m.personas()).toHaveLength(1);
    // Con la variable apagada después, lo que ya se unió sigue abriendo la misma: nadie pierde su cuenta.
    m.env.CORREO_PROPIO = "0";
    expect(m.de(await m.siempre("entrar", { cuerpo: { token: await m.google() } }))).toBe(m.de(c));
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

  it("la de otra persona no, y la de la cuenta unida a Google sí", async () => {
    const m = montar();
    const g = await m.siempre("entrar", { cuerpo: { token: await m.google() } });
    m.cuentaDe(m.de(g));
    expect(await m.correo("perdida", { ...(await m.codigo({ para: "perdida" })), cuenta: CUENTA })).toEqual({ estado: 403, cuerpo: { motivo: "ajena" } });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    await m.correo("entrar", { ...(await m.codigo()), token: await m.google() });
    pasa(ESPERA_ENTRE_CODIGOS_MS);
    expect((await m.correo("perdida", { ...(await m.codigo({ para: "perdida" })), cuenta: CUENTA })).estado).toBe(200);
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
    const o = m.objeto as unknown as { dependenciasDeUnir: () => Promise<unknown> };
    vi.spyOn(o, "dependenciasDeUnir").mockImplementation(async () => ({ verificar: async () => ({ ok: false, motivo: "sesion" }), ficha, turno: new TurnoDeFichas(() => Date.now()), freno: new FrenoDeSellar() }));
    const uniones = () => m.sql.exec("SELECT usuario, persona, via FROM uniones ORDER BY usuario").toArray();
    return { ...m, preguntadas, uniones };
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

  it("no se unen: la que nació con Google, la que hoy tiene otro correo, la que no se pudo leer y las altas a mano", async () => {
    const m = await conProveedor({ "prov-g": { ok: true, correo: ANA, probado: true }, "prov-o": { ...NACIDA, correo: "nora@example.org" }, "prov-x": { ok: false, falla: "definitiva" } }, ["prov-g", "prov-o", "prov-x", "cuenta:G"]);
    expect((await m.correo("entrar", await m.codigo())).estado).toBe(200);
    expect(m.uniones()).toEqual([]);
    expect(m.preguntadas).not.toContain("cuenta:G");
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
