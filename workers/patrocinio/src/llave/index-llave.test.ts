/**
 * El despacho de la llave en el Worker y el objeto enteros, sin Cloudflare (el módulo `cloudflare:workers` se reemplaza por
 * una clase vacía, como en `index.test.ts`). Apagada, `/v1/llave/*` contesta exactamente lo de hoy. Prendida, la capa común
 * del contrato (con el cuerpo leído con tope y el freno de los desafíos), el objeto con sus tablas y sus columnas, las rutas de
 * la identidad y la creación con su lógica y 404 en las que todavía no tienen.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_CUERPO, NOMBRES_DE_RUTAS, RUTAS, type RutaLlave, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { leerDesafio } from "./desafio";
import {
  DESAFIOS_POR_IP_HORA,
  FRENO_IP_MAX,
  FrenoPorIp,
  TOPE_DESAFIOS_VIGENCIA_MS,
  VIDA_DE_LO_COMPRADO_MS,
  atenderLlave,
  leerConTope,
  olvidarLoCompradoDelNodo,
  olvidarTopeDeDesafios,
} from "./index-llave";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

// El desplegador de la red principal está escrito en el código y su maestra no está acá: para ver la llave atender en su
// dominio, la prueba le pone uno con su semilla.
const fila = vi.hoisted(() => ({ desplegadorPrincipal: null as string | null }));
vi.mock("./redes", async (importOriginal) => {
  const o = await importOriginal<typeof import("./redes")>();
  return { ...o, desplegadorDe: (red: "testnet" | "mainnet", v?: string | null) => (red === "mainnet" && fila.desplegadorPrincipal !== null ? fila.desplegadorPrincipal : o.desplegadorDe(red, v)) };
});
afterEach(() => {
  fila.desplegadorPrincipal = null;
  olvidarLoCompradoDelNodo();
});

const { default: trabajador, Patrocinio } = await import("../index");

const SITIO = "http://localhost:4173";
const SESION = `tk1.${"e".repeat(20)}.${"m".repeat(43)}`;
const C = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";

const claves = () => ({
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: Keypair.random().secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
});
const SELLADORAS = `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`;
/** La sorteadora de la corrida local, con su semilla: sin ella la llave no prende. */
const SORTEADORA_DE_PRUEBA = Keypair.random();
/** La llave prendida en la corrida local de la red de prueba, con todo lo que pide el contrato. */
const PRUEBA_LOCAL = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid",
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
  CUENTAS_SELLADORAS: SELLADORAS,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA_DE_PRUEBA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA_DE_PRUEBA.secret(),
  ...claves(),
};

function montar(env: Record<string, unknown> = {}, sql = sqlDePrueba()) {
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
  const espia = vi.spyOn(objeto, "llave");
  e.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  return { sql, objeto, env: e, espia };
}

const CUERPOS: Record<RutaLlave, unknown> = {
  desafio: { proposito: "entrar" },
  entrar: { token: "aaa.bbb.ccc" },
  estado: null,
  regalo: {},
  crear: { token: "aaa.bbb.ccc", credentialId: "AQID", publicKey: "BAUG", clientDataJSON: "e30", authenticatorData: "A".repeat(50), etiqueta: "compu" },
  perdida: { token: "aaa.bbb.ccc", cuenta: C },
  "cerrar-sesiones": {},
  sellar: { cuenta: C, func: "AAAA", auth: "AAAA" },
  sello: null,
  unir: { pollar: "pollar-token-de-prueba-1234567890" },
  cupon: { cupon: "ABCD-EFGH-JKMN" },
  orden: { producto: "p10" },
  pago: { orden: "ABCD2345" },
  comprado: null,
  permiso: { cuenta: C, func: "AAAA", auth: "AAAA" },
};

let ipDePrueba = 0;
/** Una dirección distinta por pedido, salvo que se diga otra: el freno de los desafíos es por dirección. */
const otraIp = () => `190.129.${Math.floor(++ipDePrueba / 250) % 250}.${ipDePrueba % 250}`;

function pedido(ruta: string, o: { anfitrion?: string; metodo?: string; origen?: string | null; sesion?: string | null; texto?: string; cabeceras?: Record<string, string>; consulta?: string; ip?: string } = {}): Request {
  const nombre = ruta as RutaLlave;
  const def = RUTAS[nombre] as (typeof RUTAS)[RutaLlave] | undefined;
  const metodo = o.metodo ?? def?.metodo ?? "POST";
  const cabeceras: Record<string, string> = { "Content-Type": "application/json", "CF-Connecting-IP": o.ip ?? otraIp(), ...(o.cabeceras ?? {}) };
  const origen = o.origen === undefined ? SITIO : o.origen;
  if (origen) cabeceras.Origin = origen;
  const sesion = o.sesion === undefined ? (def?.sesion ? SESION : null) : o.sesion;
  if (sesion) cabeceras.Authorization = `Bearer ${sesion}`;
  const consulta = o.consulta ?? (nombre === "sello" ? `?cuenta=${C}&nonce=7` : "");
  const cuerpo = o.texto ?? (metodo === "POST" ? JSON.stringify(CUERPOS[nombre] ?? {}) : undefined);
  return new Request(`http://${o.anfitrion ?? "127.0.0.1"}:8793/v1/llave/${ruta}${consulta}`, { method: metodo, headers: cabeceras, ...(cuerpo === undefined ? {} : { body: cuerpo }) });
}

async function correr(m: ReturnType<typeof montar>, req: Request) {
  const r = await trabajador.fetch(req, m.env as never);
  return { estado: r.status, cuerpo: (await r.json().catch(() => null)) as unknown, cabeceras: Object.fromEntries(r.headers.entries()) };
}

describe("con la llave apagada, /v1/llave/* contesta lo de hoy", () => {
  const apagadas: Array<[string, Record<string, unknown>, string]> = [
    ["sin LLAVE, en la red de prueba", { RED: "testnet" }, "127.0.0.1"],
    ["sin LLAVE, en la red principal", { RED: "mainnet" }, "pm.tinkazo.app"],
    ["LLAVE sin LLAVE_MAINNET, en la red principal", { RED: "mainnet", LLAVE: "1", ...claves() }, "pm.tinkazo.app"],
    ["LLAVE_PRUEBA en la red principal", { RED: "mainnet", LLAVE: "1", LLAVE_PRUEBA: "1", ...claves() }, "127.0.0.1"],
    ["LLAVE sin LLAVE_PRUEBA, en la red de prueba", { RED: "testnet", LLAVE: "1", ...claves() }, "127.0.0.1"],
    ["prendida en la red de prueba pero en el dominio desplegado", PRUEBA_LOCAL, "p.tinkazo.app"],
    ["prendida en la red de prueba pero sin las claves", { ...PRUEBA_LOCAL, SESION_SECRETO: "" }, "127.0.0.1"],
    ["prendida en la red de prueba pero sin el RP ID", { ...PRUEBA_LOCAL, LLAVE_RP_ID: "" }, "127.0.0.1"],
    ["prendida en la red de prueba pero sin el desplegador", { ...PRUEBA_LOCAL, CUENTA_DESPLEGADOR: "" }, "127.0.0.1"],
    [
      "en la red principal, con todo menos la maestra del desplegador y el sorteo por el servicio",
      { RED: "mainnet", LLAVE: "1", LLAVE_MAINNET: "1", GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com", LLAVE_RP_ID: "tinkazo.app", LLAVE_ORIGENES: "https://tinkazo.app", CUENTAS_SELLADORAS: SELLADORAS, SORTEO_SERVIDOR: "1", ...claves() },
      "pm.tinkazo.app",
    ],
  ];

  for (const [nombre, env, anfitrion] of apagadas) {
    it(`${nombre}: cada ruta da el mismo 404 que una ruta que no existe, y el objeto no se entera`, async () => {
      const m = montar(env);
      const deHoy = await correr(m, new Request(`http://${anfitrion}/v1/no-existe`, { method: "POST", headers: { Origin: SITIO } }));
      expect(deHoy).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
      for (const ruta of [...NOMBRES_DE_RUTAS, "otra"]) {
        expect(await correr(m, pedido(ruta, { anfitrion })), ruta).toEqual(deHoy);
      }
      // El preflight también es el de hoy: sin Authorization entre las cabeceras permitidas.
      const preHoy = await trabajador.fetch(new Request(`http://${anfitrion}/v1/no-existe`, { method: "OPTIONS", headers: { Origin: SITIO } }), m.env as never);
      const pre = await trabajador.fetch(pedido("estado", { anfitrion, metodo: "OPTIONS" }), m.env as never);
      expect(pre.status).toBe(preHoy.status);
      expect(Object.fromEntries(pre.headers.entries())).toEqual(Object.fromEntries(preHoy.headers.entries()));
      expect(m.espia).not.toHaveBeenCalled();
    });
  }
});

/** La llave prendida con el permiso por horas (issue 850), que nace apagado. */
const CON_PERMISO = { ...PRUEBA_LOCAL, LLAVE_PERMISO: "1" };

describe("el permiso por horas (ruta 15), que nace apagado", () => {
  it("sin LLAVE_PERMISO su ruta contesta byte a byte lo mismo que una que no existe, y nada llega al objeto", async () => {
    for (const env of [PRUEBA_LOCAL, { ...PRUEBA_LOCAL, LLAVE_PERMISO: "0" }, { ...PRUEBA_LOCAL, LLAVE_PERMISO: "si" }]) {
      const m = montar(env);
      const noExiste = await correr(m, pedido("otra"));
      expect(noExiste).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
      for (const x of [{}, { sesion: null }, { texto: "{" }, { metodo: "GET" }]) expect(await correr(m, pedido("permiso", x)), JSON.stringify(x)).toEqual(x.metodo ? { ...noExiste } : noExiste);
      expect(m.espia).not.toHaveBeenCalled();
      // Y si le llegara al objeto, tampoco.
      expect(await m.objeto.llave({ ruta: "permiso", pedido: CUERPOS.permiso as never, sesion: SESION, anfitrion: "127.0.0.1", ip: "1.2.3.4" })).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
    }
  });

  it("lo que se atiende dice permiso solo prendido y solo a quien lo pregunta: un sitio de antes no lo entendería", async () => {
    olvidarLoCompradoDelNodo();
    const prendido = montar(CON_PERMISO);
    const sinPreguntar = await correr(prendido, pedido("comprado"));
    expect(sinPreguntar.cuerpo).toEqual({ cupon: false, venta: false });
    expect((await correr(prendido, pedido("comprado", { consulta: "?permiso=1" }))).cuerpo).toEqual({ cupon: false, venta: false, permiso: true });
    // Con la bolsa de hoy llena lo dice, también solo a quien lo pregunta: los que ya están siguen sellando.
    olvidarLoCompradoDelNodo();
    prendido.sql.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES ('llave_bolsa_permiso', '1', 0) ON CONFLICT(clave) DO UPDATE SET valor = '1'");
    expect((await correr(prendido, pedido("comprado", { consulta: "?permiso=1" }))).cuerpo).toEqual({ cupon: false, venta: false, permiso: true, permisoSinLugar: true });
    expect((await correr(prendido, pedido("comprado"))).cuerpo).toEqual({ cupon: false, venta: false });
    // Con el interruptor en caliente se apaga sin desplegar: ni se ofrece ni se abre.
    olvidarLoCompradoDelNodo();
    prendido.sql.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES ('llave_permiso', '1', 0) ON CONFLICT(clave) DO UPDATE SET valor = '1'");
    expect((await correr(prendido, pedido("comprado", { consulta: "?permiso=1" }))).cuerpo).toEqual({ cupon: false, venta: false });
    expect(await correr(prendido, pedido("permiso"))).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    olvidarLoCompradoDelNodo();
    expect((await correr(montar(PRUEBA_LOCAL), pedido("comprado", { consulta: "?permiso=1" }))).cuerpo).toEqual({ cupon: false, venta: false });
    olvidarLoCompradoDelNodo();
  });
});

describe("con la llave prendida", () => {
  it("cada ruta contesta según el contrato y con su CORS, todas desde su manejador", async () => {
    const m = montar(CON_PERMISO);
    for (const ruta of NOMBRES_DE_RUTAS) {
      const r = await correr(m, pedido(ruta));
      expect(problemaDeRespuesta(ruta, r.estado, r.cuerpo), `${ruta} ${JSON.stringify(r.cuerpo)}`).toBeNull();
      expect(r.cabeceras["access-control-allow-origin"], ruta).toBe(SITIO);
      expect(r, ruta).not.toMatchObject({ estado: 404 });
    }
    // Sellar (paquete D) mira la forma antes que nada: "AAAA" no es una llamada. La consulta del sello solo lee.
    expect(await correr(m, pedido("sellar"))).toMatchObject({ estado: 400, cuerpo: { motivo: "forma" } });
    expect(await correr(m, pedido("sello"))).toMatchObject({ estado: 200, cuerpo: { estado: "no-recibido" } });
    // Las de la identidad, con lo que se les mandó acá (un token y una sesión que no valen): su rechazo del contrato.
    expect(await correr(m, pedido("desafio"))).toMatchObject({ estado: 200 });
    expect(await correr(m, pedido("entrar"))).toMatchObject({ estado: 401, cuerpo: { motivo: "token", razon: "mal-formado" } });
    expect(await correr(m, pedido("estado"))).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion", razon: "forma" } });
    expect(await correr(m, pedido("perdida"))).toMatchObject({ estado: 401, cuerpo: { motivo: "token", razon: "mal-formado" } });
    // Crear mira el registro antes que el token: una llave de 3 bytes no es un punto de la curva.
    expect(await correr(m, pedido("crear"))).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "llave" } });
    expect(m.espia).toHaveBeenCalled();
    // Lo que le llega al objeto: el pedido validado, la sesión por su forma, el anfitrión y la dirección.
    const ip = otraIp();
    await correr(m, pedido("estado", { ip }));
    expect(m.espia.mock.calls.at(-1)?.[0]).toEqual({ ruta: "estado", pedido: null, sesion: SESION, anfitrion: "127.0.0.1", ip });
    // El sitio que entiende el evento que cuenta como uno lo pide en la dirección. Cualquier otra cosa se ignora, como siempre.
    await correr(m, pedido("estado", { ip, consulta: "?evento=1" }));
    expect(m.espia.mock.calls.at(-1)?.[0]).toEqual({ ruta: "estado", pedido: null, sesion: SESION, anfitrion: "127.0.0.1", ip, evento: true });
    await correr(m, pedido("estado", { ip, consulta: "?evento=2&otra=1" }));
    expect(m.espia.mock.calls.at(-1)?.[0]).not.toHaveProperty("evento");
    await correr(m, pedido("sello"));
    expect(m.espia.mock.calls.at(-1)?.[0].pedido).toEqual({ cuenta: C, nonce: "7" });
  });

  it("la capa común contesta antes que el objeto: ruta, método, origen, largo, JSON, forma y sesión", async () => {
    const m = montar(PRUEBA_LOCAL);
    const casos: Array<[string, Request, number, Record<string, unknown>]> = [
      ["ruta que no existe", pedido("otra"), 404, { motivo: "no-existe" }],
      ["método", pedido("desafio", { metodo: "GET" }), 405, { motivo: "metodo" }],
      ["sin origen", pedido("desafio", { origen: null }), 403, { motivo: "origen" }],
      ["otro origen", pedido("desafio", { origen: "https://otro.example" }), 403, { motivo: "origen" }],
      ["largo declarado", pedido("desafio", { cabeceras: { "Content-Length": String(MAX_CUERPO + 1) } }), 400, { motivo: "cuerpo" }],
      ["largo real", pedido("entrar", { texto: JSON.stringify({ token: "a".repeat(MAX_CUERPO) }) }), 400, { motivo: "cuerpo" }],
      ["JSON roto", pedido("desafio", { texto: "{" }), 400, { motivo: "cuerpo" }],
      ["forma", pedido("desafio", { texto: JSON.stringify({ proposito: "otro" }) }), 400, { motivo: "forma" }],
      ["sin sesión", pedido("estado", { sesion: null }), 401, { motivo: "sesion", razon: "forma" }],
      ["sesión del proveedor", pedido("regalo", { sesion: "eyJhbGciOiJSUzI1NiJ9.e30.c2ln" }), 401, { motivo: "sesion", razon: "forma" }],
      ["consulta del sello", pedido("sello", { consulta: `?cuenta=${C}&nonce=07` }), 400, { motivo: "forma" }],
    ];
    for (const [nombre, req, estado, cuerpo] of casos) expect(await correr(m, req), nombre).toMatchObject({ estado, cuerpo });
    expect(m.espia).not.toHaveBeenCalled();
    const pre = await trabajador.fetch(pedido("estado", { metodo: "OPTIONS" }), m.env as never);
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });

  it("el desafío lo contesta el Worker: no llega al objeto, no escribe y se lee con la clave de las sesiones", async () => {
    const m = montar(PRUEBA_LOCAL);
    const antes = Date.now();
    const vistos = new Set<string>();
    for (const proposito of ["entrar", "crear", "perdida"] as const) {
      const r = await correr(m, pedido("desafio", { texto: JSON.stringify({ proposito }) }));
      expect(r.estado, proposito).toBe(200);
      expect(problemaDeRespuesta("desafio", r.estado, r.cuerpo)).toBeNull();
      const { desafio, vence } = r.cuerpo as { desafio: string; vence: number };
      vistos.add(desafio);
      expect(await leerDesafio(desafio, proposito, PRUEBA_LOCAL.SESION_SECRETO)).toEqual({ vence });
      expect(vence - antes).toBeGreaterThan(298_000);
      expect(vence - antes).toBeLessThanOrEqual(301_000);
    }
    expect(vistos.size).toBe(3);
    expect(m.espia).not.toHaveBeenCalled();
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM desafios").toArray()).toEqual([{ n: 0 }]);
  });

  it("la cabecera del caso del portero de mentira no cambia nada", async () => {
    const m = montar(PRUEBA_LOCAL);
    expect(await correr(m, pedido("crear", { cabeceras: { "x-caso-prueba": "ip" } }))).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "llave" } });
    expect(await correr(m, pedido("desafio", { cabeceras: { "x-caso-prueba": "ip" } }))).toMatchObject({ estado: 200 });
  });

  it("si las tablas de la llave no se pudieron crear: 503 apagado tablas-llave, y el portero de hoy sigue", async () => {
    const m = montar(CON_PERMISO, sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS sellos_llave/));
    for (const ruta of NOMBRES_DE_RUTAS) {
      const r = await correr(m, pedido(ruta));
      // El desafío no llega al objeto ni escribe: se emite igual, y lo que lo usa contesta el 503.
      if (ruta === "desafio") expect(r.estado).toBe(200);
      else expect(r, ruta).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } });
      expect(problemaDeRespuesta(ruta, r.estado, r.cuerpo), ruta).toBeNull();
    }
    expect(await correr(m, new Request("http://127.0.0.1/"))).toMatchObject({ estado: 200, cuerpo: { servicio: "tinkazo-patrocinio" } });
    // El exporte trae las de la llave que existen y dice cuál falta; la falla queda anotada con su tabla, y el exporte
    // incompleto con su propio evento.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const exporte = await m.objeto.administrar("exportar");
      expect(exporte.estado).toBe(200);
      expect(exporte.cuerpo.incompleto).toEqual(["sellos_llave"]);
      expect(Object.keys(exporte.cuerpo.tablas as Record<string, unknown>)).toEqual(expect.arrayContaining(["uso", "personas", "cuentas_llave", "regalos_unicos", "selladoras"]));
      expect(Object.keys(exporte.cuerpo.tablas as Record<string, unknown>)).not.toContain("sellos_llave");
      expect(error).toHaveBeenCalledWith(expect.stringContaining('"evento":"error-interno","donde":"exportar-llave","tabla":"sellos_llave"'));
      expect(log).toHaveBeenCalledWith('{"evento":"exporte-incompleto","tablas":"sellos_llave"}');
    } finally {
      error.mockRestore();
      log.mockRestore();
    }
  });

  it("si no se pudo sumar uso.titular o derechos.pagador: 503 apagado tablas-llave, y el portero de hoy sigue", async () => {
    for (const falla of [/^ALTER TABLE uso ADD COLUMN titular/, /^ALTER TABLE derechos ADD COLUMN pagador/]) {
      const m = montar(CON_PERMISO, sqlQueFallaEn(falla));
      for (const ruta of NOMBRES_DE_RUTAS) {
        const r = await correr(m, pedido(ruta));
        if (ruta === "desafio") expect(r.estado).toBe(200);
        else expect(r, `${String(falla)} ${ruta}`).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } });
      }
      expect(await correr(m, new Request("http://127.0.0.1/"))).toMatchObject({ estado: 200 });
      expect((await m.objeto.administrar("exportar")).estado).toBe(200);
    }
  });

  it("en la red principal, con todo lo que pide el contrato y el desplegador en el código, atiende en su dominio", async () => {
    // El desplegador y su maestra: con otra semilla, la llave no prende.
    const desplegador = Keypair.random();
    fila.desplegadorPrincipal = desplegador.publicKey();
    const sorteadora = Keypair.random();
    const m = montar({
      RED: "mainnet",
      LLAVE: "1",
      LLAVE_MAINNET: "1",
      GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
      LLAVE_RP_ID: "tinkazo.app",
      LLAVE_ORIGENES: "https://tinkazo.app",
      CUENTAS_SELLADORAS: SELLADORAS,
      SORTEO_SERVIDOR: "1",
      ALTAS: "1",
      CUENTA_SORTEADORA: sorteadora.publicKey(),
      CLAVE_SORTEADORA: sorteadora.secret(),
      CUENTA_PATROCINADORA: Keypair.random().publicKey(),
      CLAVE_PATROCINADOR: Keypair.random().secret(),
      CUENTA_COBROS: Keypair.random().publicKey(),
      ...claves(),
      CLAVE_DESPLEGADOR: desplegador.secret(),
    });
    expect(await correr(m, pedido("desafio", { anfitrion: "pm.tinkazo.app", origen: "https://tinkazo.app" }))).toMatchObject({ estado: 200 });
    expect(m.espia).not.toHaveBeenCalled();
    expect(await correr(m, pedido("crear", { anfitrion: "pm.tinkazo.app", origen: "https://tinkazo.app" }))).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "llave" } });
    expect(m.espia).toHaveBeenCalledTimes(1);
  });

  it("el objeto vuelve a mirar: con la llave apagada en su configuración no atiende aunque le llegue un pedido", async () => {
    const m = montar({ RED: "testnet" });
    expect(await m.objeto.llave({ ruta: "desafio", pedido: { proposito: "entrar" }, sesion: null, anfitrion: "127.0.0.1", ip: "1.2.3.4" })).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
    const prendida = montar(PRUEBA_LOCAL);
    expect(await prendida.objeto.llave({ ruta: "desafio", pedido: { proposito: "entrar" }, sesion: null, anfitrion: "p.tinkazo.app", ip: "1.2.3.4" })).toEqual({ estado: 404, cuerpo: { motivo: "no-existe" } });
    // Si un desafío llegara al objeto, lo contesta igual que el Worker: firmado con la clave de las sesiones y sin escribir.
    const r = await prendida.objeto.llave({ ruta: "desafio", pedido: { proposito: "perdida" }, sesion: null, anfitrion: "127.0.0.1", ip: "1.2.3.4" });
    expect(r.estado).toBe(200);
    const { desafio, vence } = r.cuerpo as { desafio: string; vence: number };
    expect(await leerDesafio(desafio, "perdida", PRUEBA_LOCAL.SESION_SECRETO)).toEqual({ vence });
    expect(prendida.sql.exec("SELECT COUNT(*) AS n FROM desafios").toArray()).toEqual([{ n: 0 }]);
  });

  it("si el objeto falla, sale 500 interno con CORS y sin el mensaje", async () => {
    const m = montar(PRUEBA_LOCAL);
    m.espia.mockRejectedValueOnce(new Error("algo con datos de alguien"));
    const r = await correr(m, pedido("estado"));
    expect(r).toMatchObject({ estado: 500, cuerpo: { motivo: "interno" } });
    expect(JSON.stringify(r.cuerpo)).not.toContain("datos");
    expect(r.cabeceras["access-control-allow-origin"]).toBe(SITIO);
    expect(problemaDeRespuesta("estado", r.estado, r.cuerpo)).toBeNull();
  });
});

/** Un cuerpo que llega de a pedazos y sin largo declarado, contando cuántos pedazos se leyeron y si se canceló. */
function cuerpoEnPedazos(pedazos: number, tamano: number) {
  const visto = { leidos: 0, cancelado: false };
  const flujo = new ReadableStream<Uint8Array>({
    pull(control) {
      if (visto.leidos >= pedazos) return control.close();
      visto.leidos++;
      control.enqueue(new TextEncoder().encode("a".repeat(tamano)));
    },
    cancel() {
      visto.cancelado = true;
    },
  });
  return { flujo, visto };
}

describe("el cuerpo se lee con tope, venga o no su largo", () => {
  it("un cuerpo sin largo declarado que pasa los 8 KB: 400 cuerpo, se corta apenas se pasa y el resto no se lee", async () => {
    const m = montar(PRUEBA_LOCAL);
    const { flujo, visto } = cuerpoEnPedazos(1000, 1024);
    const req = new Request("http://127.0.0.1:8793/v1/llave/entrar", { method: "POST", headers: { Origin: SITIO, "Content-Type": "application/json", "CF-Connecting-IP": otraIp() }, body: flujo, duplex: "half" } as RequestInit);
    expect(req.headers.get("Content-Length")).toBeNull();
    expect(await correr(m, req)).toMatchObject({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(visto.cancelado).toBe(true);
    expect(visto.leidos).toBeLessThan(20);
    expect(m.espia).not.toHaveBeenCalled();
  });

  it("leerConTope: lo de hasta el tope entra entero; un byte más, no; y lo que no es UTF-8, tampoco", async () => {
    const con = (cuerpo: BodyInit) => new Request("http://x/", { method: "POST", body: cuerpo });
    expect(await leerConTope(con("a".repeat(MAX_CUERPO)))).toBe("a".repeat(MAX_CUERPO));
    expect(await leerConTope(con("a".repeat(MAX_CUERPO + 1)))).toBeNull();
    expect(await leerConTope(con(new Uint8Array([0xff, 0xfe])))).toBeNull();
    expect(await leerConTope(new Request("http://x/", { method: "POST" }))).toBe("");
    const { flujo, visto } = cuerpoEnPedazos(3, 10);
    expect(await leerConTope(new Request("http://x/", { method: "POST", body: flujo, duplex: "half" } as RequestInit))).toBe("a".repeat(30));
    expect(visto.cancelado).toBe(false);
  });
});

describe("el exporte, el estado y el relleno de huellas", () => {
  const ADMIN = "a".repeat(40);
  const conAdmin = (env: Record<string, unknown>, ruta: string, cuerpo?: unknown) =>
    trabajador.fetch(
      new Request(`http://pm.tinkazo.app${ruta}`, { method: cuerpo === undefined ? "GET" : "POST", headers: { Authorization: `Bearer ${ADMIN}`, "Content-Type": "application/json" }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) }),
      env as never,
    );

  it("con la llave apagada y sus tablas vacías, el exporte es el de siempre", async () => {
    const m = montar({ RED: "testnet", ADMIN_TOKEN: ADMIN });
    const cuerpo = (await m.objeto.administrar("exportar")).cuerpo;
    const exporte = cuerpo.tablas as Record<string, unknown>;
    for (const t of ["personas", "cuentas_llave", "regalos_unicos", "sellos_llave", "selladoras", "desafios"]) expect(Object.keys(exporte), t).not.toContain(t);
    expect(Object.keys(cuerpo)).toEqual(["exportado", "tablas"]);
  });

  it("con la llave apagada, una tabla de la llave que no se creó no cambia el exporte ni deja nada en la bitácora", async () => {
    const m = montar({ RED: "testnet", ADMIN_TOKEN: ADMIN }, sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS sellos_llave/));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const cuerpo = (await m.objeto.administrar("exportar")).cuerpo;
      expect(Object.keys(cuerpo)).toEqual(["exportado", "tablas"]);
      for (const t of ["personas", "cuentas_llave", "regalos_unicos", "selladoras"]) expect(Object.keys(cuerpo.tablas as Record<string, unknown>), t).not.toContain(t);
      expect([...error.mock.calls, ...log.mock.calls].flat().join(" ")).not.toMatch(/exportar-llave|exporte-incompleto/);
    } finally {
      error.mockRestore();
      log.mockRestore();
    }
  });

  it("uso sale con titular solo con la llave prendida: apagada, con las columnas de siempre", async () => {
    const usoDe = async (env: Record<string, unknown>) => {
      const m = montar(env);
      m.sql.exec("INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES ('h1', ?, 'seal', '2026-12', 1, 'ok', 5, 5, 2)", Keypair.random().publicKey());
      return ((await m.objeto.administrar("exportar")).cuerpo.tablas as Record<string, Array<Record<string, unknown>>>).uso?.[0] ?? {};
    };
    expect(Object.keys(await usoDe({ RED: "testnet", ADMIN_TOKEN: ADMIN }))).not.toContain("titular");
    expect(await usoDe({ ...PRUEBA_LOCAL, ADMIN_TOKEN: ADMIN })).toMatchObject({ hash: "h1", titular: null });
  });

  it("con la llave prendida, sus tablas van al exporte, sin los desafíos; apagada pero con algo guardado, también", async () => {
    const m = montar({ ...PRUEBA_LOCAL, ADMIN_TOKEN: ADMIN });
    m.sql.exec("INSERT INTO desafios (desafio, proposito, vence, usado) VALUES ('d1', 'entrar', 1, 1)");
    const exporte = (await m.objeto.administrar("exportar")).cuerpo.tablas as Record<string, unknown>;
    for (const t of ["personas", "cuentas_llave", "regalos_unicos", "sellos_llave", "selladoras"]) expect(exporte[t], t).toEqual([]);
    expect(Object.keys(exporte)).not.toContain("desafios");
    const apagada = montar({ RED: "testnet", ADMIN_TOKEN: ADMIN });
    apagada.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES ('c1:x', 'proveedor', 'usr_1', 'gratis:usr_1', 1)");
    expect((await apagada.objeto.administrar("exportar")).cuerpo.tablas).toMatchObject({ regalos_unicos: [{ quien: "usr_1" }], personas: [] });
  });

  it("el relleno solo necesita sus tablas: una de la llave que no usa y no se pudo crear no lo frena; una suya, sí", async () => {
    const base = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app_inventada", POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000", CUPON_SECRETO: "u".repeat(32), ADMIN_TOKEN: ADMIN, CORREO_SECRETO_V1: "c".repeat(40) };
    const otra = montar(base, sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS sellos_llave/));
    const r1 = await conAdmin(otra.env, "/v1/admin/regalos/huellas", { despues: 0, cuantos: 5 });
    expect([r1.status, await r1.json()]).toEqual([200, { vistos: 0, guardados: 0, sinCorreo: 0, pasajeras: 0, repetidas: 0, faltan: 0, siguiente: null }]);
    for (const suya of ["regalos_unicos", "conciliacion", "regalos_pendientes"]) {
      const m = montar(base, sqlQueFallaEn(new RegExp(`CREATE TABLE IF NOT EXISTS ${suya} `)));
      const r = await conAdmin(m.env, "/v1/admin/regalos/huellas", { despues: 0, cuantos: 5 });
      expect([r.status, await r.json()], suya).toEqual([503, { motivo: "apagado", detalle: "tablas-llave" }]);
    }
  });

  it("el estado sigue diciendo en `llave` la llave que firma del portero, con la llave de quien organiza prendida o no", async () => {
    for (const env of [{ RED: "testnet", ADMIN_TOKEN: ADMIN }, { ...PRUEBA_LOCAL, ADMIN_TOKEN: ADMIN }]) {
      const m = montar(env);
      await correr(m, pedido("desafio"));
      // Sin la llave del Worker cargada, null: es lo que la vigilancia lee como un portero que no paga.
      expect((await m.objeto.administrar("estado")).cuerpo.llave).toBeNull();
    }
  });

  it("la ruta de administración del relleno: solo en la red principal, con la clave, y con el secreto del correo aunque la llave esté apagada", async () => {
    const base = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app_inventada", POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000", CUPON_SECRETO: "u".repeat(32), ADMIN_TOKEN: ADMIN };
    const sin = montar(base);
    const r1 = await conAdmin(sin.env, "/v1/admin/regalos/huellas", { despues: 0, cuantos: 5 });
    expect([r1.status, await r1.json()]).toEqual([503, { motivo: "apagado", detalle: "correo-secreto" }]);
    const con = montar({ ...base, CORREO_SECRETO_V1: "c".repeat(40) });
    const r2 = await conAdmin(con.env, "/v1/admin/regalos/huellas", { despues: 0, cuantos: 5 });
    expect([r2.status, await r2.json()]).toEqual([200, { vistos: 0, guardados: 0, sinCorreo: 0, pasajeras: 0, repetidas: 0, faltan: 0, siguiente: null }]);
    const r3 = await conAdmin(con.env, "/v1/admin/regalos/huellas", { despues: 0, cuantos: 50 });
    expect([r3.status, await r3.json()]).toEqual([400, { motivo: "forma" }]);
    // Un secreto del correo igual a la clave de administración no sirve: las huellas no se podrían rehacer.
    const igual = montar({ ...base, CORREO_SECRETO_V1: ADMIN });
    const r4 = await conAdmin(igual.env, "/v1/admin/regalos/huellas", { despues: 0, cuantos: 5 });
    expect(r4.status).toBe(503);
    // Sin la clave, 401; en la red de prueba la ruta no existe.
    const sinClave = await trabajador.fetch(new Request("http://pm.tinkazo.app/v1/admin/regalos/huellas", { method: "POST", body: "{}" }), con.env as never);
    expect(sinClave.status).toBe(401);
    const prueba = montar({ RED: "testnet", ADMIN_TOKEN: ADMIN, CORREO_SECRETO_V1: "c".repeat(40) });
    expect((await conAdmin(prueba.env, "/v1/admin/regalos/huellas", { despues: 0, cuantos: 5 })).status).toBe(404);
  });
});

describe("lo que se atiende hoy con la llave (ruta 14), sin sesión", () => {
  it("cada nodo lo pregunta al objeto como mucho una vez cada diez segundos, y las preguntas a la vez esperan la misma", async () => {
    const m = montar(PRUEBA_LOCAL);
    let ahora = 1_000_000;
    let llamadas = 0;
    const objeto = () => async () => {
      llamadas++;
      return { estado: 200, cuerpo: { cupon: true, venta: false } };
    };
    const preguntar = () => atenderLlave(pedido("comprado"), m.env as never, objeto, () => ahora);
    const juntas = await Promise.all([preguntar(), preguntar(), preguntar()]);
    for (const r of juntas) expect(await r?.json()).toEqual({ cupon: true, venta: false });
    expect(llamadas).toBe(1);
    ahora += VIDA_DE_LO_COMPRADO_MS - 1;
    expect((await preguntar())?.status).toBe(200);
    expect(llamadas).toBe(1);
    ahora += 1;
    expect((await preguntar())?.status).toBe(200);
    expect(llamadas).toBe(2);
  });

  it("una pregunta que lanza no se recuerda: la siguiente vuelve a ir al objeto", async () => {
    const m = montar(PRUEBA_LOCAL);
    let falla = true;
    let llamadas = 0;
    const objeto = () => async () => {
      llamadas++;
      if (falla) throw new Error("caido");
      return { estado: 200, cuerpo: { cupon: false, venta: false } };
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await atenderLlave(pedido("comprado"), m.env as never, objeto))?.status).toBe(500);
    } finally {
      error.mockRestore();
    }
    falla = false;
    expect((await atenderLlave(pedido("comprado"), m.env as never, objeto))?.status).toBe(200);
    expect(llamadas).toBe(2);
  });
});

describe("el freno de los desafíos por dirección", () => {
  /** El tope en caliente de los desafíos, como lo pone la ruta de ajustes. */
  const tope = (m: ReturnType<typeof montar>, n: number) =>
    m.sql.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES ('llave_desafio_hora', ?, 0) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor", String(n));
  /** Deja terminar lo que quedó por detrás (la lectura del tope). */
  const vaciar = () => new Promise<void>((listo) => setTimeout(listo, 0));
  /** Un nodo recién arrancado que ya leyó el tope del objeto: el primer desafío (de otra dirección) dispara la lectura. */
  const calentar = async (m: ReturnType<typeof montar>) => {
    olvidarTopeDeDesafios();
    expect((await correr(m, pedido("desafio", { ip: `198.51.100.${++ipDePrueba % 250}` }))).estado).toBe(200);
    await vaciar();
  };

  it(`por defecto ${DESAFIOS_POR_IP_HORA} por hora; con el ajuste en caliente, el suyo; después, 429 ip con cuándo reintentar`, async () => {
    expect(DESAFIOS_POR_IP_HORA).toBe(2_000);
    const m = montar(PRUEBA_LOCAL);
    tope(m, 5);
    await calentar(m);
    const ip = "200.87.1.1";
    for (let i = 0; i < 5; i++) expect((await correr(m, pedido("desafio", { ip }))).estado, `desafío ${i + 1}`).toBe(200);
    const r = await correr(m, pedido("desafio", { ip }));
    expect(r).toMatchObject({ estado: 429, cuerpo: { motivo: "ip" } });
    expect(problemaDeRespuesta("desafio", r.estado, r.cuerpo)).toBeNull();
    // Otra dirección sigue; y el freno es solo de los desafíos.
    expect((await correr(m, pedido("desafio", { ip: "200.87.2.1" }))).estado).toBe(200);
    expect((await correr(m, pedido("estado", { ip }))).estado).toBe(401);
  });

  it("la lectura del tope que queda por detrás se le pasa al Worker para que termine después de contestar", async () => {
    olvidarTopeDeDesafios();
    const m = montar(PRUEBA_LOCAL);
    const esperadas: Array<Promise<unknown>> = [];
    const r = await atenderLlave(pedido("desafio", { ip: "200.87.8.1" }), m.env as never, () => (p) => m.objeto.llave(p), () => Date.now(), () => m.objeto.topeDeDesafios(), (p) => void esperadas.push(p));
    expect(r?.status).toBe(200);
    expect(esperadas).toHaveLength(1);
    await Promise.all(esperadas);
    olvidarTopeDeDesafios();
  });

  it("un pedido con el cuerpo mal armado no cuenta", async () => {
    const m = montar(PRUEBA_LOCAL);
    tope(m, 2);
    await calentar(m);
    const ip = "200.87.3.1";
    for (let i = 0; i < 10; i++) expect((await correr(m, pedido("desafio", { ip, texto: '{"proposito":"otro"}' }))).estado, `malo ${i + 1}`).toBe(400);
    for (let i = 0; i < 2; i++) expect((await correr(m, pedido("desafio", { ip }))).estado, `bueno ${i + 1}`).toBe(200);
    expect((await correr(m, pedido("desafio", { ip }))).estado).toBe(429);
  });

  it("el tope en caliente nunca hace esperar al desafío: usa el último conocido y lo relee por detrás, una vez por minuto y por nodo", async () => {
    olvidarTopeDeDesafios();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(T0));
    try {
      const m = montar(PRUEBA_LOCAL);
      const lecturas = vi.spyOn(m.objeto, "topeDeDesafios");
      tope(m, 3);
      // Un nodo recién arrancado: muchos desafíos a la vez, todos con el de por defecto, y una sola lectura por detrás.
      const juntos = await Promise.all(["200.87.6.1", "200.87.6.2", "200.87.6.3", "200.87.6.4"].map((ip) => correr(m, pedido("desafio", { ip }))));
      for (const r of juntos) expect(r.estado).toBe(200);
      expect(lecturas).toHaveBeenCalledTimes(1);
      await vaciar();
      const ip = "200.87.4.1";
      for (let i = 0; i < 3; i++) expect((await correr(m, pedido("desafio", { ip }))).estado).toBe(200);
      expect((await correr(m, pedido("desafio", { ip }))).estado).toBe(429);
      // Se sube en caliente: dentro del minuto no se pregunta.
      tope(m, 10);
      expect((await correr(m, pedido("desafio", { ip }))).estado).toBe(429);
      expect(lecturas).toHaveBeenCalledTimes(1);
      // Pasado el minuto: el pedido de ese momento todavía usa el último (3) y dispara la lectura; el que sigue ya usa 10.
      vi.setSystemTime(new Date(T0 + TOPE_DESAFIOS_VIGENCIA_MS));
      expect((await correr(m, pedido("desafio", { ip }))).estado).toBe(429);
      await vaciar();
      expect(lecturas).toHaveBeenCalledTimes(2);
      expect((await correr(m, pedido("desafio", { ip }))).estado).toBe(200);
      // Una lectura que falla también se recuerda su minuto, con el último valor (10): el objeto caído no recibe una por desafío.
      lecturas.mockRejectedValue(new Error("caido"));
      vi.setSystemTime(new Date(T0 + 2 * TOPE_DESAFIOS_VIGENCIA_MS));
      const otra = "200.87.5.1";
      for (let i = 0; i < 10; i++) {
        expect((await correr(m, pedido("desafio", { ip: otra }))).estado).toBe(200);
        await vaciar();
      }
      expect((await correr(m, pedido("desafio", { ip: otra }))).estado).toBe(429);
      expect(lecturas).toHaveBeenCalledTimes(3);
      // Y una lectura que no vuelve nunca no frena a nadie.
      lecturas.mockImplementation(() => new Promise<number>(() => {}));
      vi.setSystemTime(new Date(T0 + 3 * TOPE_DESAFIOS_VIGENCIA_MS));
      const rapido = await Promise.race([correr(m, pedido("desafio", { ip: "200.87.7.1" })), new Promise<null>((listo) => setTimeout(() => listo(null), 2_000))]);
      expect(rapido).toMatchObject({ estado: 200 });
    } finally {
      vi.useRealTimers();
      olvidarTopeDeDesafios();
    }
  });

  const HORA = 3_600_000;
  const T0 = Date.UTC(2026, 11, 8, 12);
  const ip4 = (n: number) => `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;

  it(`el freno recuerda ${FRENO_IP_MAX} grupos como mucho: pasado el tope olvida el que empezó su hora primero`, () => {
    const f = new FrenoPorIp(3);
    expect(f.toca(ip4(1), 1, T0)).toBeNull();
    expect(f.toca(ip4(2), 1, T0 + 1)).toBeNull();
    expect(f.toca(ip4(3), 1, T0 + 2)).toBeNull();
    // Los tres frenados en su segundo pedido.
    expect(f.toca(ip4(2), 1, T0 + 3)).toBe(T0 + 1 + HORA);
    expect(f.recordados).toBe(3);
    // Un cuarto grupo saca al más viejo (el 1); el 2 sigue frenado con su misma hora.
    expect(f.toca(ip4(4), 1, T0 + 4)).toBeNull();
    expect(f.recordados).toBe(3);
    expect(f.toca(ip4(2), 1, T0 + 5)).toBe(T0 + 1 + HORA);
    // El 1, olvidado, empieza de nuevo y saca al 2: cuenta cuándo empezó cada hora, no el último pedido.
    expect(f.toca(ip4(1), 1, T0 + 6)).toBeNull();
    expect(f.recordados).toBe(3);
    expect(f.toca(ip4(3), 1, T0 + 7)).toBe(T0 + 2 + HORA);
    expect(f.toca(ip4(2), 1, T0 + 8)).toBeNull();
  });

  it("con muchas direcciones distintas el freno no pasa de su tope", () => {
    const f = new FrenoPorIp();
    for (let i = 0; i < FRENO_IP_MAX + 2500; i++) f.toca(ip4(i), DESAFIOS_POR_IP_HORA, T0 + i);
    expect(f.recordados).toBe(FRENO_IP_MAX);
  });

  it("una ventana nueva va al final: el grupo que volvió a empezar su hora no es el primero en salir", () => {
    const f = new FrenoPorIp(4);
    f.toca(ip4(1), 1, T0);
    f.toca(ip4(2), 1, T0 + 10);
    f.toca(ip4(9), 5, T0 + HORA - 1);
    // El 1 empieza otra hora (sin barrido en el medio): queda detrás del 2 y del 9.
    expect(f.toca(ip4(1), 1, T0 + HORA)).toBeNull();
    f.toca(ip4(3), 1, T0 + HORA + 1);
    // Con el tope lleno, un grupo nuevo saca al 2, el más viejo ahora; el 1 sigue con su hora nueva.
    f.toca(ip4(4), 1, T0 + HORA + 2);
    expect(f.toca(ip4(1), 1, T0 + HORA + 3)).toBe(T0 + 2 * HORA);
    expect(f.toca(ip4(2), 1, T0 + HORA + 4)).toBeNull();
  });

  it("se barre por tiempo, a lo sumo una vez por minuto: salen las horas vencidas y quedan las vivas", () => {
    const f = new FrenoPorIp();
    for (let i = 0; i < 60; i++) f.toca(ip4(i), 5, T0 + i * 10_000);
    expect(f.recordados).toBe(60);
    // Pasada la hora y 100 s: vencieron las que empezaron en los primeros 100 s (once).
    f.toca(ip4(1000), 5, T0 + HORA + 100_000);
    expect(f.recordados).toBe(60 - 11 + 1);
    // 30 s después vencieron tres más, pero no se barre otra vez hasta que pase el minuto.
    f.toca(ip4(1001), 5, T0 + HORA + 130_000);
    expect(f.recordados).toBe(51);
    f.toca(ip4(1002), 5, T0 + HORA + 160_000);
    expect(f.recordados).toBe(51 - 6 + 1);
  });

  it("el barrido no recorre todo: para en la primera hora que sigue viva", () => {
    const f = new FrenoPorIp();
    f.toca(ip4(1), 5, T0 + 100);
    // Un reloj que volvió atrás deja una hora más corta detrás de una más larga: el barrido no llega a ella.
    f.toca(ip4(2), 5, T0);
    f.toca(ip4(3), 5, T0 + HORA + 50);
    expect(f.recordados).toBe(3);
  });
});

describe("las ayudas de prueba no viajan en el Worker", () => {
  /** Los archivos que alcanza el empaquetador desde `entrada`, siguiendo las importaciones relativas (también las dinámicas). */
  function alcanzados(entrada: string): Set<string> {
    const vistos = new Set<string>();
    const pendientes = [entrada];
    while (pendientes.length > 0) {
      const f = pendientes.pop() as string;
      if (vistos.has(f)) continue;
      vistos.add(f);
      for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) {
        const base = resolve(dirname(f), m[1] as string);
        const real = [base, `${base}.ts`, `${base}.mjs`, `${base}.js`, join(base, "index.ts")].find((c) => existsSync(c) && statSync(c).isFile());
        if (real && /\.(ts|mjs|js)$/.test(real)) pendientes.push(real);
      }
    }
    return vistos;
  }

  it("desde src/index.ts no se llega a ninguna prueba ni a una ayuda de prueba, y wrangler no suma módulos por su nombre", () => {
    const src = dirname(fileURLToPath(new URL(".", import.meta.url)));
    const raiz = resolve(src, "..", "..", "..");
    const nombre = (f: string) => relative(raiz, f).split(sep).join("/");
    /** Una prueba, una ayuda del portero (`*-prueba.ts` en su carpeta) o algo que importa vitest. */
    const deLasPruebas = (f: string): boolean =>
      /\.test\.(ts|mjs|js)$/.test(f) || (nombre(f).startsWith("workers/patrocinio/src/") && /-prueba\.ts$/.test(f)) || /from\s+["']vitest["']/.test(readFileSync(f, "utf8"));
    // La regla reconoce las ayudas del sello, y no confunde la fila de la red de prueba del sitio (código de verdad) con una.
    expect([join(src, "llave", "sellar-prueba.ts"), join(src, "llave", "sellar-montaje-prueba.ts"), join(src, "sqlite-prueba.ts")].map(deLasPruebas)).toEqual([true, true, true]);
    expect(deLasPruebas(join(raiz, "src", "llave", "fila-de-prueba.ts"))).toBe(false);
    const desde = [...alcanzados(join(src, "index.ts"))];
    // El camino llega de verdad al sello con la llave y a lo que comparte con el sitio.
    expect(desde.map(nombre)).toEqual(expect.arrayContaining(["workers/patrocinio/src/llave/sellar.ts", "workers/patrocinio/src/llave/lista-blanca-sello.ts", "src/llave/contrato-portero.ts"]));
    expect(desde.filter(deLasPruebas).map(nombre)).toEqual([]);
    const toml = readFileSync(join(src, "..", "wrangler.toml"), "utf8");
    expect(toml).toMatch(/^main = "src\/index\.ts"$/m);
    expect(toml).not.toMatch(/find_additional_modules|^\s*\[\[rules\]\]|no_bundle/m);
  });
});
