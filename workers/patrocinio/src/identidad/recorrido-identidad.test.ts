/**
 * Mostrar que uno es quien dice, de punta a punta: el Worker y el objeto enteros (con su SQL de verdad y su alarma), contra un Didit de mentira
 * y un proveedor de cuentas de mentira. Nada sale a la red.
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emitirSesion } from "../llave/sesion";
import { sqlDePrueba } from "../sqlite-prueba";
import { TOPES, enCursoPorConexion, topeDelDia } from "./config-identidad";
import { CLAVE, DATOS_AJENOS, type DiditDeMentira, FLUJO, SECRETO_DEL_AVISO, diditDeMentira } from "./didit-prueba";
import { olvidarNombres } from "./index-identidad";
import { TEXTO_ANTES, TEXTO_OTRA_CONEXION, TEXTO_OTRA_VEZ, TEXTO_OTRO_LUGAR, TEXTO_SIN_COMPARAR, TEXTO_SIN_SESION } from "./textos";
import { firmarVale } from "./vale-ipv4";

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
const T = Date.UTC(2026, 11, 24, 15, 0, 0);
const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const SECRETO_DE_SESION = "s".repeat(32);
const SORTEADORA = Keypair.random();
const LLAVE = {
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid",
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  SESION_SECRETO: SECRETO_DE_SESION,
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: Keypair.random().secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
};
const ADMIN = "o".repeat(40);
const SECRETO_DEL_VALE = "v".repeat(32);
/** Una conexión que no es la de la persona que abrió: la de su celular, o la de otra. */
const OTRO_LADO = "190.5.5.5";
const PRENDIDA = { IDENTIDAD: "1", IDENTIDAD_VALE_SECRETO: SECRETO_DEL_VALE, DIDIT_CLAVE: CLAVE, DIDIT_AVISO_SECRETO: SECRETO_DEL_AVISO, DIDIT_FLUJO: FLUJO, ADMIN_TOKEN: ADMIN };
const PRUEBA = { RED: "testnet", ...LLAVE, ...PRENDIDA };
/** La red principal, con el proveedor de cuentas y sin la llave. */
const PRINCIPAL = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app_x", POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000", CUPON_SECRETO: "c".repeat(32), ...PRENDIDA };

let didit: DiditDeMentira;
/** Las sesiones que el proveedor de mentira da por buenas: del token al usuario. */
const delProveedor = new Map<string, string>();
/** Y la cuenta que el proveedor dice que es suya, si la dice. */
const billeteras = new Map<string, string>();
const lineas: string[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
  didit = diditDeMentira();
  delProveedor.clear();
  billeteras.clear();
  lineas.length = 0;
  olvidarNombres();
  vi.spyOn(console, "log").mockImplementation((l) => void lineas.push(String(l)));
  vi.spyOn(console, "error").mockImplementation((l) => void lineas.push(String(l)));
  vi.stubGlobal("fetch", async (u: string | URL, init?: RequestInit) => {
    const url = new URL(String(u));
    if (url.host === "verification.didit.me") return didit.atender(url, init);
    if (url.host === "server.api.pollar.xyz" && url.pathname === "/v3/tokens/verify") {
      const usuario = delProveedor.get((JSON.parse(String(init?.body)) as { token: string }).token);
      if (!usuario) return new Response(JSON.stringify({ code: "SDK_AUTH_INVALID" }), { status: 401 });
      return new Response(JSON.stringify({ success: true, code: "SERVER_TOKEN_VERIFIED", content: { userId: usuario, ...(billeteras.has(usuario) ? { wallet: { address: billeteras.get(usuario) } } : {}), applicationId: "app_x", network: "mainnet", expiresAt: new Date(Date.now() + DIA).toISOString(), authProvider: "google" } }), { status: 200 });
    }
    throw new Error(`sin-red-en-la-prueba ${url.host}`);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

let ip = 0;
const otraIp = () => `181.${Math.floor(++ip / 250)}.${ip % 250}.7`;

function montar(env: Record<string, unknown> = PRUEBA, sql = sqlDePrueba(), alarmaDeAntes: number | null = null) {
  let alarma = alarmaDeAntes;
  const ctx = {
    storage: {
      sql: { exec: (q: string, ...a: unknown[]) => sql.exec(q, ...a) },
      transactionSync: <R>(fn: () => R): R => sql.transaccion(fn),
      getAlarm: async () => alarma,
      setAlarm: async (ms: number) => void (alarma = ms),
    },
  };
  const e: Record<string, unknown> = { ...env };
  const objeto = new Patrocinio(ctx as never, e as never);
  e.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  /** Cada persona, siempre desde la misma conexión, salvo que la prueba diga otra. */
  const casas = new Map<string, string>();
  const casaDe = (token: string | null): string => {
    if (token === null) return otraIp();
    const suya = casas.get(token) ?? otraIp();
    casas.set(token, suya);
    return suya;
  };
  const anfitrion = env.RED === "mainnet" ? "https://pm.tinkazo.app" : "http://127.0.0.1:8794";
  const origen = env.RED === "mainnet" ? "https://tinkazo.app" : SITIO;

  async function mandar(ruta: string, init: RequestInit = {}) {
    const pendientes: Array<Promise<unknown>> = [];
    const r = await trabajador.fetch(new Request(`${anfitrion}${ruta}`, init), e as never, { waitUntil: (p: Promise<unknown>) => void pendientes.push(p) } as never);
    const texto = await r.text();
    return { estado: r.status, cabeceras: r.headers, texto, cuerpo: (texto ? JSON.parse(texto) : null) as Record<string, any>, despues: () => Promise.all(pendientes) };
  }
  const pedir = (metodo: string, ruta: string, token: string | null, cuerpo?: unknown, o: { ip?: string } = {}) =>
    mandar(ruta, { method: metodo, headers: { Origin: origen, "CF-Connecting-IP": o.ip ?? casaDe(token), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) });

  return {
    sql,
    env: e,
    objeto,
    mandar,
    pedir,
    alarma: () => alarma,
    /** La alarma suena, como en Cloudflare: se gasta y corre. */
    async suena() {
      alarma = null;
      await objeto.alarm();
    },
    /** Una persona de la llave que ya entró, con su sesión. */
    async persona(letra = "a", huella: string | null = null) {
      const id = `v1:${letra.repeat(64)}`;
      sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, ?, ?, ?)", id, huella, Date.now(), Date.now());
      return { id, token: (await emitirSesion(id, Date.now(), SECRETO_DE_SESION)).sesion };
    },
    /** Una cuenta de la llave, activa, de esa persona. */
    deLlave: (cuenta: string, persona: string) =>
      void sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES (?, ?, ?, 'pub', 'localhost', 'activa', 1, 1)", `cr-${cuenta}`, cuenta, persona),
    /** Y la hace desde ahí mismo. */
    async abrir(token: string | null, mas: Record<string, unknown> = {}, o: { ip?: string } = {}) {
      const ip = o.ip ?? casaDe(token);
      const res = await pedir("POST", "/v1/identidad/abrir", token, { nombre: "Ana María", apellido: "Rojas Quispe", idioma: "es", vuelta: "/?cuenta=GABC", texto: "verificar-2026-12-24", ...mas }, { ip });
      const enlace = String(res.cuerpo.enlace ?? res.cuerpo.otra?.enlace ?? "");
      for (const x of didit.revisiones.values()) if (enlace.endsWith(x.id.slice(-6))) x.conexiones ??= [ip];
      return res;
    },
    estado: (token: string, o: { ip?: string } = {}) => pedir("GET", "/v1/identidad", token, undefined, o),
    /** La persona vuelve de Didit al sitio, con el número de la revisión que él suma a la dirección. */
    volvio: (token: string | null, revision: unknown, o: { ip?: string; vale?: unknown } = {}) => pedir("POST", "/v1/identidad/vuelta", token, { revision, vale: o.vale }, o),
    anular: (revision: unknown) => pedir("POST", "/v1/identidad/anular", null, { revision }),
    mostrar: (token: string, como: unknown) => pedir("POST", "/v1/identidad/mostrar", token, { como }),
    borrar: (token: string, todo = false) => pedir("DELETE", `/v1/identidad${todo ? "?todo=1" : ""}`, token),
    async de(cuenta: string) {
      olvidarNombres();
      return pedir("GET", `/v1/identidad/de?cuenta=${cuenta}`, null);
    },
    /** Quien opera saca el nombre de una cuenta o de una persona. */
    olvidar: (de: string, clave = ADMIN) => mandar(`/v1/admin/identidad?${de}`, { method: "DELETE", headers: { Authorization: `Bearer ${clave}` } }),
    async cantidades() {
      return (await mandar("/v1/admin/identidad", { headers: { Authorization: `Bearer ${ADMIN}` } })).cuerpo;
    },
    async avisar(r: { id: string }, a: Parameters<DiditDeMentira["aviso"]>[1] = {}) {
      const { cuerpo, cabeceras } = await didit.aviso(r, a);
      const res = await mandar("/v1/identidad/aviso", { method: "POST", headers: { ...cabeceras, "Content-Type": "application/json", "CF-Connecting-IP": "18.203.201.92" }, body: cuerpo });
      await res.despues();
      return res;
    },
    /** Todo lo guardado en las tablas de la identidad, como texto. */
    guardado() {
      const tablas = sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'identidad_%'").toArray();
      return JSON.stringify(tablas.map((t) => sql.exec(`SELECT * FROM ${String(t.name)}`).toArray()));
    },
    /** En qué quedó cada intento, sin que nadie llegue al sitio a preguntar. */
    intentos: () => sql.exec("SELECT estado, motivo FROM identidad_intentos ORDER BY creado").toArray(),
    pendientes: () => (sql.exec("SELECT COUNT(*) AS n FROM identidad_borrados").toArray()[0] as { n: number }).n,
  };
}
type Montaje = ReturnType<typeof montar>;

const pasa = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** Que Didit ya no tenga nada: ni la revisión ni la ficha, y ningún borrado pendiente. */
const todoBorrado = (m: Montaje) =>
  vi.waitFor(() => {
    expect([didit.revisiones.size, didit.fichas.size, m.pendientes()]).toEqual([0, 0, 0]);
  });

async function confirmada(m: Montaje, token: string, mas: Record<string, unknown> = {}) {
  expect((await m.abrir(token, mas)).estado).toBe(200);
  const { id } = didit.ultima();
  didit.terminar(didit.ultima(), "Approved");
  pasa(MIN);
  const r = await m.volvio(token, id);
  expect(r.cuerpo.estado).toBe("lista");
  await todoBorrado(m);
  return { ...r, revision: id };
}

describe("apagado, nada cambia", () => {
  const rutas: Array<[string, string]> = [
    ["GET", "/v1/identidad"],
    ["DELETE", "/v1/identidad"],
    ["POST", "/v1/identidad/abrir"],
    ["POST", "/v1/identidad/vuelta"],
    ["POST", "/v1/identidad/anular"],
    ["POST", "/v1/identidad/mostrar"],
    ["POST", "/v1/identidad/aviso"],
    ["GET", "/v1/identidad/de?cuenta=x"],
    ["OPTIONS", "/v1/identidad"],
    ["GET", "/v1/admin/identidad"],
    ["DELETE", `/v1/admin/identidad?cuenta=${Keypair.random().publicKey()}`],
    ["DELETE", "/v1/admin/identidad"],
  ];
  it.each([
    ["sin la variable", { IDENTIDAD: undefined }],
    ["con otro valor", { IDENTIDAD: "true" }],
    ["sin la clave", { DIDIT_CLAVE: undefined }],
    ["sin el secreto del aviso", { DIDIT_AVISO_SECRETO: undefined }],
    ["sin el flujo", { DIDIT_FLUJO: undefined }],
  ])("%s, contesta igual que una ruta que no existe y no crea sus tablas", async (_que, cambio) => {
    for (const red of [PRUEBA, PRINCIPAL]) {
      const m = montar({ ...red, ...cambio });
      for (const [metodo, ruta] of rutas) {
        const falsa = ruta.replace("identidad", "identidat");
        const pedir = (r: string) => m.mandar(r, { method: metodo, headers: { Origin: SITIO, Authorization: `Bearer ${ADMIN}` } });
        const [una, otra] = [await pedir(ruta), await pedir(falsa)];
        expect([una.estado, una.texto, [...una.cabeceras]], `${metodo} ${ruta}`).toEqual([otra.estado, otra.texto, [...otra.cabeceras]]);
      }
      await m.suena();
      expect(m.guardado()).toBe("[]");
    }
    expect(didit.pedidos).toEqual([]);
  });
  it("con el tope escrito como número tampoco rompe un pedido ajeno", async () => {
    for (const red of [PRUEBA, PRINCIPAL]) {
      const m = montar({ ...red, IDENTIDAD: "0", IDENTIDAD_TOPE_MES: 30 });
      expect((await m.mandar("/v1/patrocinio/exportar", { headers: { Authorization: `Bearer ${ADMIN}` } })).estado).toBe(200);
      expect((await m.pedir("GET", "/v1/identidad", null)).estado).toBe(404);
      await m.suena();
    }
    expect(lineas.join()).not.toContain("error-interno");
  });
  it("si se apaga con algo abierto, las rutas se van pero lo abierto se cierra y se borra igual", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), "Approved");
    m.env.IDENTIDAD = "0";
    expect((await m.estado(ana.token)).estado).toBe(404);
    pasa(HORA);
    await m.suena();
    await todoBorrado(m);
  });
});

describe("con unas pocas personas antes de abrirla", () => {
  it("la ve solo quien está en la lista, por su cuenta o por cómo la llama el servicio, y a las demás les contesta como apagada", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_SOLO: "" });
    const [ana, beto, cuenta] = [await m.persona("a"), await m.persona("b"), StrKey.encodeContract(Buffer.alloc(32, 9))];
    m.deLlave(cuenta, ana.id);
    expect((await m.estado(beto.token)).estado).toBe(200);
    for (const solo of [cuenta, ana.id, ` ${Keypair.random().publicKey()} , ${cuenta},`]) {
      m.env.IDENTIDAD_SOLO = solo;
      expect((await m.estado(ana.token)).cuerpo.estado, solo).toBe("nada");
      for (const r of [await m.estado(beto.token), await m.abrir(beto.token), await m.volvio(beto.token, undefined), await m.mostrar(beto.token, "corto"), await m.borrar(beto.token)]) expect([r.estado, r.cuerpo], solo).toEqual([404, { motivo: "no-existe" }]);
    }
    expect(didit.pedidos).toEqual([]);
    // El nombre que Ana elige mostrar lo ve cualquiera.
    await confirmada(m, ana.token);
    await m.mostrar(ana.token, "completo");
    expect((await m.de(cuenta)).cuerpo.nombre).toBe("Ana María Rojas Quispe");
  });

  it("quien ya tiene su nombre y queda afuera de la lista lo sigue viendo, lo oculta y lo borra, y no puede abrir otra", async () => {
    const m = montar();
    const [ana, cuenta] = [await m.persona("a"), StrKey.encodeContract(Buffer.alloc(32, 9))];
    m.deLlave(cuenta, ana.id);
    await confirmada(m, ana.token);
    await m.mostrar(ana.token, "completo");
    m.env.IDENTIDAD_SOLO = Keypair.random().publicKey();
    olvidarNombres();
    expect((await m.de(cuenta)).cuerpo.nombre).toBe("Ana María Rojas Quispe");
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("lista");
    expect((await m.mostrar(ana.token, "nada")).estado).toBe(200);
    olvidarNombres();
    expect((await m.de(cuenta)).cuerpo.nombre).toBeNull();
    expect((await m.borrar(ana.token)).estado).toBe(200);
    expect((await m.abrir(ana.token)).estado).toBe(404);
    // Sin nada guardado ya no le toca, como a cualquiera.
    await m.borrar(ana.token, true);
    expect((await m.estado(ana.token)).estado).toBe(404);
  });

  it("algo mal escrito no se la abre a nadie", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_SOLO: "hola" });
    const ana = await m.persona();
    expect((await m.estado(ana.token)).estado).toBe(404);
    m.env.IDENTIDAD_SOLO = " , ";
    expect((await m.estado(ana.token)).estado).toBe(404);
  });
});

describe("la alarma, con algo a medias", () => {
  it("sin el secreto del aviso cierra lo abierto y borra lo pendiente igual", async () => {
    const m = montar();
    const [ana, beto] = [await m.persona("a"), await m.persona("b")];
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), "Approved");
    await m.abrir(beto.token);
    didit.fallas.set("borrar", 503);
    await m.borrar(beto.token, true);
    await vi.waitFor(() => expect(lineas.join()).toContain('"donde":"borrar"'));
    didit.fallas.clear();
    Object.assign(m.env, { IDENTIDAD: "0", DIDIT_AVISO_SECRETO: "" });
    pasa(HORA);
    await m.suena();
    await todoBorrado(m);
    expect(lineas.join()).not.toContain("error-interno");
    // Y al prenderlo de nuevo, la persona termina.
    Object.assign(m.env, { IDENTIDAD: "1", DIDIT_AVISO_SECRETO: SECRETO_DEL_AVISO });
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("lista");
  });

  it("apagado y sin la clave, el nombre de una abierta igual se olvida en unos días", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    Object.assign(m.env, { IDENTIDAD: "0", DIDIT_CLAVE: "" });
    expect(m.guardado()).toContain("Rojas");
    let vueltas = 0;
    while (m.guardado().includes("Rojas")) {
      await vi.waitFor(() => expect(m.alarma()).not.toBeNull());
      vi.setSystemTime(m.alarma() as number);
      await m.suena();
      expect(++vueltas).toBeLessThan(10);
    }
    expect(Date.now()).toBeLessThanOrEqual(T + 6 * DIA);
    // Lo que hay que borrar en Didit queda anotado para cuando haya clave.
    expect(m.pendientes()).toBe(1);
  });

  it("al arrancar no pisa una alarma vencida que todavía no sonó: puede ser la de un sello", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const vencida = Date.now() - 5_000;
    const otro = montar(PRUEBA, m.sql, vencida);
    expect((await otro.mandar("/v1/patrocinio/exportar", { headers: { Authorization: `Bearer ${ADMIN}` } })).estado).toBe(200);
    expect(otro.alarma()).toBe(vencida);
    // Sin ninguna puesta, sí la pide.
    const tercero = montar(PRUEBA, m.sql);
    await tercero.mandar("/v1/patrocinio/exportar", { headers: { Authorization: `Bearer ${ADMIN}` } });
    expect(tercero.alarma()).not.toBeNull();
  });
});

describe("sale bien", () => {
  it("abre con lo justo: ni la cuenta, ni el correo, ni nada que ate la revisión a la persona", async () => {
    const m = montar();
    const ana = await m.persona();
    const r = await m.abrir(ana.token);
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "esperando", vence: T + HORA, lugares: { hay: true, abreEl: "2027-01-01" } } });
    expect(new URL(r.cuerpo.enlace).host).toBe("verify.didit.me");
    const [p] = didit.pedidos;
    expect(p?.claveBien).toBe(true);
    expect(p?.cuerpo).toEqual({ workflow_id: FLUJO, vendor_data: expect.stringMatching(/^[0-9a-f]{32}$/), callback: `${SITIO}/`, callback_method: "both", language: "es", session_expiration_time: 3600, expected_details: { first_name: "Ana María", last_name: "Rojas Quispe" } });
    expect(JSON.stringify(p?.cuerpo)).not.toContain("a".repeat(10));
  });

  it("la persona vuelve, elige cómo se ve y sale en el comprobante de su cuenta", async () => {
    const m = montar();
    const ana = await m.persona();
    const cuenta = StrKey.encodeContract(Buffer.alloc(32, 7));
    m.deLlave(cuenta, ana.id);
    const r = await confirmada(m, ana.token);
    expect(r.cuerpo).toEqual({ estado: "lista", dia: "2026-12-24", nombre: "Ana María Rojas Quispe", corto: "Ana R.", mostrar: null, lugares: { hay: true, abreEl: "2027-01-01" } });
    // Hasta que no elige, no se ve.
    expect((await m.de(cuenta)).cuerpo).toEqual({ nombre: null, desde: null });
    expect((await m.mostrar(ana.token, "completo")).cuerpo.mostrar).toBe("completo");
    // Con el nombre va desde qué día está verificada. Sin él, tampoco se dice el día: contaría que se verificó.
    expect((await m.de(cuenta)).cuerpo).toEqual({ nombre: "Ana María Rojas Quispe", desde: "2026-12-24" });
    await m.mostrar(ana.token, "corto");
    expect((await m.de(cuenta)).cuerpo).toEqual({ nombre: "Ana R.", desde: "2026-12-24" });
    await m.mostrar(ana.token, "nada");
    expect((await m.de(cuenta)).cuerpo).toEqual({ nombre: null, desde: null });
    expect((await m.mostrar(ana.token, "todo")).estado).toBe(400);
  });

  it("nada de lo que trae Didit queda en una tabla, en el registro ni en una respuesta", async () => {
    const m = montar();
    const ana = await m.persona();
    const desde = { ip: "200.87.1.2" };
    const abierta = await m.abrir(ana.token, {}, desde);
    didit.terminar(didit.ultima(), "Approved");
    const { id } = didit.ultima();
    const aviso = await m.avisar(didit.ultima());
    const esperando = m.guardado();
    const estado = await m.volvio(ana.token, id, desde);
    const exporte = await m.mandar("/v1/patrocinio/exportar", { headers: { Authorization: `Bearer ${ADMIN}` } });
    expect(estado.cuerpo.estado).toBe("lista");
    expect(exporte.estado).toBe(200);
    // También con uno que sale mal y con un error que trae un dato.
    const beto = await m.persona("b");
    await m.abrir(beto.token);
    didit.terminar(didit.ultima(), "Declined", "ALGO_NUEVO");
    pasa(MIN);
    didit.fallas.set("borrar", 500);
    const malo = await m.estado(beto.token);
    await vi.waitFor(() => expect(lineas.join()).toContain('"donde":"borrar"'));
    const todo = [esperando, m.guardado(), lineas.join("\n"), abierta.texto, aviso.texto, estado.texto, exporte.texto, malo.texto, JSON.stringify(await m.cantidades())].join("\n");
    for (const d of DATOS_AJENOS) expect(todo, d).not.toContain(d);
    // Y el nombre no va ni al registro ni al exporte.
    for (const lugar of [lineas.join("\n"), exporte.texto]) expect(lugar).not.toMatch(/Rojas|Ana Mar/);
    // Terminado, el intento no guarda ni el nombre, ni el enlace, ni el número de Didit, ni la huella de ninguna conexión.
    const vacio = { nombre: null, apellido: null, enlace: null, sesion: null, propias: null, redes: null };
    expect(m.sql.exec("SELECT nombre, apellido, enlace, sesion, propias, redes FROM identidad_intentos").toArray()).toEqual([vacio, vacio]);
    expect(lineas.join()).toContain('"riesgo":"ALGO_NUEVO"');
  });

  it("apenas hay resultado, a Didit se le ordena borrar la revisión entera y también la ficha", async () => {
    const m = montar();
    await confirmada(m, (await m.persona()).token);
    const [abrir] = didit.pedidos;
    const borrar = didit.pedidos.find((p) => p.que === "borrar");
    const ficha = didit.pedidos.find((p) => p.que === "ficha");
    expect(borrar?.cuerpo).toMatchObject({ deletion_instruction: "privacy_erasure" });
    expect(ficha?.cuerpo).toEqual({ vendor_data_list: [abrir?.cuerpo.vendor_data] });
  });
});

describe("no sale", () => {
  it.each([
    ["menor", "Declined", "MINIMUM_AGE_NOT_MET"],
    ["otro-nombre", "Declined", "FULL_NAME_MISMATCH_WITH_PROVIDED"],
    ["vencido", "Declined", "DOCUMENT_EXPIRED"],
    ["cara", "Declined", "LOW_FACE_MATCH_SIMILARITY"],
    ["no-se-leyo", "Declined", "COULD_NOT_RECOGNIZE_DOCUMENT"],
    ["no-se-leyo", "In Review", "MINIMUM_AGE_NOT_MET"],
    ["abandono", "Abandoned", ""],
  ])("%s (%s): se le dice, se borra y puede probar de nuevo", async (motivo, estado, riesgo) => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), estado, ...(riesgo ? [riesgo] : []));
    pasa(MIN);
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo });
    await todoBorrado(m);
    expect((await m.cantidades()).no).toEqual({ [motivo]: 1 });
    expect((await m.abrir(ana.token)).cuerpo).toMatchObject({ estado: "esperando" });
  });

  it("quien dice que no al permiso para las fotos la dejó ella: no lee un motivo falso ni gasta un lugar", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
    const ana = await m.persona();
    await m.abrir(ana.token);
    Object.assign(didit.ultima(), { estado: "Declined", rechazo: true, pasosHechos: false });
    pasa(MIN);
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "abandono", lugares: { hay: true } });
    await todoBorrado(m);
    // Si ya había mostrado el documento, el lugar sí se gastó. Y si lo rechazado fue el documento, ese es el motivo.
    for (const [riesgos, motivo] of [[[], "abandono"], [["DOCUMENT_EXPIRED"], "vencido"]] as const) {
      const otro = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
      const beto = await otro.persona("b");
      await otro.abrir(beto.token);
      Object.assign(didit.ultima(), { rechazo: true, porPaso: { liveness_checks: null, face_matches: null } });
      didit.terminar(didit.ultima(), "Declined", ...riesgos);
      pasa(MIN);
      expect((await otro.estado(beto.token)).cuerpo).toMatchObject({ estado: "no", motivo, lugares: { hay: false } });
    }
  });

  it("aprobada en la parte de Didit que no es la de esta red, con otro flujo o de otro intento, no confirma a nadie", async () => {
    for (const cambio of [{ ambiente: "live" }, { flujo: "99999999-2222-4333-8444-555555555555" }, { vendor: "de-otro" }]) {
      const m = montar();
      const ana = await m.persona();
      await m.abrir(ana.token);
      const r = didit.ultima();
      didit.fichas.add("de-otro");
      Object.assign(r, cambio);
      didit.terminar(r, "Approved");
      pasa(MIN);
      expect((await m.estado(ana.token)).cuerpo, JSON.stringify(cambio)).toMatchObject({ estado: "no", motivo: "no-se-leyo" });
      expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
    }
  });

  it("aprobada, con un paso rechazado, en duda o sin hacer, no confirma a nadie", async () => {
    for (const porPaso of [{ face_matches: null }, { liveness_checks: "Declined" }, { id_verifications: "In Review" }]) {
      const m = montar();
      const ana = await m.persona();
      await m.abrir(ana.token);
      Object.assign(didit.ultima(), { porPaso });
      didit.terminar(didit.ultima(), "Approved");
      pasa(MIN);
      expect((await m.estado(ana.token)).cuerpo, JSON.stringify(porPaso)).toMatchObject({ estado: "no", motivo: "no-se-leyo" });
    }
  });

  it("a los 30 días el motivo queda sin su persona, y la cuenta sigue", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), "Declined", "MINIMUM_AGE_NOT_MET");
    pasa(MIN);
    await m.estado(ana.token);
    await todoBorrado(m);
    expect(m.guardado()).toContain(ana.id);
    pasa(30 * DIA + MIN);
    await m.suena();
    expect(m.guardado()).not.toContain(ana.id);
    expect(m.sql.exec("SELECT motivo FROM identidad_intentos").toArray()).toEqual([{ motivo: "menor" }]);
  });

  it.each([
    ["Declined", ["MINIMUM_AGE_NOT_MET"], null],
    ["Declined", ["DOCUMENT_EXPIRED"], null],
    ["Abandoned", [], "abandono"],
  ] as const)("al borrar todo, junto a la huella no queda por qué no salió: %s %s", async (estado, riesgos, queda) => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), estado, ...riesgos);
    pasa(MIN);
    await m.estado(ana.token);
    await todoBorrado(m);
    await m.olvidar(`persona=${ana.id}&todo=1`);
    expect(m.guardado()).not.toContain(ana.id);
    // La huella sigue contando el intento, y el motivo solo queda si lo cuenta un freno.
    expect(m.sql.exec("SELECT motivo, huella IS NOT NULL AS cuenta FROM identidad_intentos").toArray()).toEqual([{ motivo: queda, cuenta: 1 }]);
    expect((await m.cantidades()).no).toEqual({ [queda ?? "borrado"]: 1 });
  });
});

describe("el aviso de Didit", () => {
  it("llega antes de que la persona vuelva: cierra solo, y repetido no hace nada", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const r = didit.ultima();
    didit.terminar(r, "Approved");
    expect((await m.avisar(r)).estado).toBe(200);
    await todoBorrado(m);
    const guardado = m.guardado();
    const pedidos = didit.pedidos.length;
    expect((await m.avisar(r)).estado).toBe(200);
    expect((await m.avisar(r, { estado: "Declined" })).estado).toBe(200);
    expect([m.guardado(), didit.pedidos.length]).toEqual([guardado, pedidos]);
    // Salió bien, y todavía no es de nadie: falta que la persona llegue.
    expect(m.intentos()).toEqual([{ estado: "volver", motivo: null }]);
    expect((await m.volvio(ana.token, r.id)).cuerpo).toMatchObject({ estado: "lista" });
  });

  it("no se cree lo que dice el cuerpo: vale lo que contesta Didit", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const r = didit.ultima();
    r.estado = "In Progress";
    expect((await m.avisar(r, { estado: "Approved" })).estado).toBe(200);
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("esperando");
    didit.terminar(r, "Declined", "DOCUMENT_EXPIRED");
    await m.avisar(r, { estado: "Approved" });
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "vencido" });
  });

  it("con la firma mal, viejo o enorme, no toca nada ni le pregunta a nadie", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const r = didit.ultima();
    didit.terminar(r, "Approved");
    const pedidos = didit.pedidos.length;
    expect(await m.avisar(r, { secreto: "otro-secreto-cualquiera-0000" })).toMatchObject({ estado: 401, cuerpo: { motivo: "firma" } });
    expect(await m.avisar(r, { horaS: T / 1000 - 600 })).toMatchObject({ estado: 401, cuerpo: { motivo: "hora" } });
    expect((await m.mandar("/v1/identidad/aviso", { method: "POST", body: "x".repeat(1024 * 1024 + 1) })).estado).toBe(413);
    expect(didit.pedidos.length).toBe(pedidos);
  });

  it("de una revisión que no es nuestra contesta que sí y no hace nada", async () => {
    const m = montar();
    expect((await m.avisar({ id: "aaaaaaaa-0000-4000-8000-000000000999" })).estado).toBe(200);
    expect(didit.pedidos).toEqual([]);
  });

  it("si leer falla en ese momento, la alarma lo hace después", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const r = didit.ultima();
    didit.terminar(r, "Approved");
    didit.fallas.set("leer", "corte");
    expect((await m.avisar(r)).estado).toBe(200);
    didit.fallas.clear();
    pasa(11 * MIN);
    await m.suena();
    await todoBorrado(m);
    expect(m.intentos()).toEqual([{ estado: "volver", motivo: null }]);
  });

  it("si nunca llega y la persona no vuelve, la alarma lo lee igual", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const { id } = didit.ultima();
    didit.terminar(didit.ultima(), "Approved");
    await vi.waitFor(() => expect(m.alarma()).not.toBeNull());
    vi.setSystemTime(T + 11 * MIN);
    await m.suena();
    await todoBorrado(m);
    // Vuelve al otro día: el día es el de la revisión.
    vi.setSystemTime(T + 20 * HORA);
    expect((await m.volvio(ana.token, id)).cuerpo.estado).toBe("lista");
    expect(m.sql.exec("SELECT persona, dia FROM identidad_personas").toArray()).toEqual([{ persona: ana.id, dia: "2026-12-24" }]);
  });
});

describe("la que nunca terminó", () => {
  it("se cierra al vencer su enlace y devuelve el lugar, y la alarma nunca queda sin pedir mientras tanto", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
    const ana = await m.persona();
    await m.abrir(ana.token);
    Object.assign(didit.ultima(), { estado: "In Progress", pasosHechos: false });
    let vueltas = 0;
    while (m.sql.exec("SELECT 1 AS n FROM identidad_intentos WHERE estado = 'abierta'").toArray().length > 0) {
      await vi.waitFor(() => expect(m.alarma()).not.toBeNull());
      expect(m.alarma() as number).toBeGreaterThan(Date.now());
      vi.setSystemTime(m.alarma() as number);
      await m.suena();
      expect(++vueltas).toBeLessThan(40);
    }
    expect(Date.now()).toBeLessThanOrEqual(T + 2 * HORA + MIN);
    await todoBorrado(m);
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "abandono", lugares: { hay: true } });
  });

  it("si ya había hecho algún paso, su lugar queda gastado: abandonar no estira el tope del mes", async () => {
    for (const estado of ["Abandoned", "In Progress"]) {
      const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
      const ana = await m.persona();
      await m.abrir(ana.token);
      Object.assign(didit.ultima(), { estado, pasosHechos: true });
      pasa(3 * HORA);
      await m.suena();
      expect((await m.estado(ana.token)).cuerpo, estado).toMatchObject({ estado: "no", motivo: "abandono", lugares: { hay: false } });
    }
  });

  it("quien deja vencer dos sin empezarlas no aparta otro lugar hasta el día siguiente", async () => {
    const m = montar();
    const ana = await m.persona();
    for (let i = 0; i < TOPES.sinEmpezarDia; i++) {
      expect((await m.abrir(ana.token)).estado).toBe(200);
      didit.ultima().estado = "Expired";
      pasa(HORA + 2 * MIN);
      await m.suena();
      await todoBorrado(m);
      expect((await m.cantidades()).lugares.ocupados).toBe(0);
    }
    expect((await m.abrir(ana.token)).cuerpo).toMatchObject({ motivo: "freno", que: "persona" });
    pasa(DIA);
    expect((await m.abrir(ana.token)).estado).toBe(200);
  });

  it("con Didit caído todo ese tiempo, tampoco espera para siempre", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.fallas.set("leer", 503);
    pasa(2 * DIA);
    await m.suena();
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("esperando");
    pasa(3 * DIA);
    await m.suena();
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "abandono" });
  });
});

describe("Didit caído", () => {
  it("al abrir: se le dice, no le gasta un intento ni un lugar, y lo que pudo quedar allá se borra", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
    const ana = await m.persona();
    for (const falla of ["corte", 503, 400, "perdida", 429] as const) {
      didit.fallas.set("abrir", falla);
      expect(await m.abrir(ana.token), String(falla)).toMatchObject({ estado: 502, cuerpo: { motivo: "sin-respuesta" } });
      pasa(11 * MIN);
      await m.suena();
      await todoBorrado(m);
    }
    expect((await m.cantidades()).lugares).toMatchObject({ ocupados: 0, quedan: 1 });
    didit.fallas.clear();
    expect((await m.abrir(ana.token)).estado).toBe(200);
  });

  it("si Didit termina de abrirla después de que se la dio por perdida, también se borra", async () => {
    const m = montar();
    const ana = await m.persona();
    didit.fallas.set("abrir", "corte");
    await m.abrir(ana.token);
    didit.fallas.clear();
    pasa(MIN);
    await m.suena();
    expect(m.pendientes()).toBe(1);
    didit.nacer((didit.pedidos[0] as { cuerpo: Record<string, unknown> }).cuerpo);
    pasa(10 * MIN);
    await m.suena();
    await todoBorrado(m);
  });

  it("al abrir otra: la que tenía sigue ahí hasta que nazca la nueva", async () => {
    const m = montar();
    const ana = await m.persona();
    const antes = await m.abrir(ana.token);
    didit.fallas.set("abrir", 503);
    expect((await m.abrir(ana.token, { apellido: "Rojas Mamani" })).estado).toBe(502);
    expect((await m.estado(ana.token)).cuerpo.enlace).toBe(antes.cuerpo.enlace);
    expect([...didit.revisiones.values()].map((x) => x.apellido)).toEqual(["Rojas Quispe"]);
  });

  it("sin poder leer cómo va la de antes no se la reemplaza: podría haber salido bien", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const { id } = didit.ultima();
    didit.terminar(didit.ultima(), "Approved");
    didit.fallas.set("leer", 503);
    pasa(3 * HORA);
    expect((await m.abrir(ana.token)).estado).toBe(502);
    expect((await m.abrir(ana.token, { apellido: "Rojas Mamani" })).estado).toBe(502);
    expect([didit.revisiones.size, m.pendientes(), didit.pedidos.filter((p) => p.que === "abrir").length]).toEqual([1, 0, 1]);
    didit.fallas.clear();
    expect((await m.volvio(ana.token, id)).cuerpo.estado).toBe("lista");
  });

  it("al leer: la persona sigue esperando con su mismo enlace", async () => {
    const m = montar();
    const ana = await m.persona();
    const { cuerpo } = await m.abrir(ana.token);
    didit.fallas.set("leer", "corte");
    pasa(MIN);
    expect((await m.estado(ana.token)).cuerpo).toEqual(cuerpo);
    expect((await m.abrir(ana.token)).cuerpo).toEqual(cuerpo);
  });

  it("al mirar, con Didit lento: contesta enseguida con lo guardado, y el resultado entra igual cuando llega", async () => {
    const m = montar();
    const ana = await m.persona();
    const { cuerpo } = await m.abrir(ana.token);
    const r = didit.ultima();
    didit.terminar(r, "Declined", "DOCUMENT_EXPIRED");
    pasa(MIN);
    const soltar = didit.frenar("leer");
    const empieza = performance.now();
    expect((await m.estado(ana.token)).cuerpo).toEqual(cuerpo);
    expect(performance.now() - empieza).toBeLessThan(6_000);
    soltar();
    await todoBorrado(m);
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "vencido" });
  });

  it("al borrar: queda pendiente a la vista y se insiste hasta que conteste que ya no está", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), "Approved");
    didit.fallas.set("borrar", 503);
    pasa(MIN);
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("lista");
    await vi.waitFor(() => expect(lineas.join()).toContain('"donde":"borrar"'));
    for (let i = 0; i < 6; i++) {
      pasa(7 * HORA);
      await m.suena();
    }
    expect(await m.cantidades()).toMatchObject({ borradosPendientes: 1, borradoMasViejoHoras: 42 });
    expect(m.alarma() as number).toBeLessThanOrEqual(Date.now() + 6 * HORA);
    // La revisión ya se borró, y falla la ficha: sigue pendiente.
    didit.fallas.clear();
    didit.fallas.set("ficha", 500);
    pasa(7 * HORA);
    await m.suena();
    expect([didit.revisiones.size, didit.fichas.size, m.pendientes()]).toEqual([0, 1, 1]);
    didit.fallas.clear();
    pasa(7 * HORA);
    await m.suena();
    await todoBorrado(m);
    expect(await m.cantidades()).toMatchObject({ borradosPendientes: 0, borradoMasViejoHoras: null });
  });

  it("si el objeto se reinicia en pleno alta, lo que quedó a medias se cierra y se borra", async () => {
    const m = montar();
    const ana = await m.persona();
    const soltar = didit.frenar("abrir");
    const primera = m.abrir(ana.token);
    await vi.waitFor(() => expect(didit.pedidos).toHaveLength(1));
    // Otro objeto sobre la misma base: no sabe nada del alta que esperaba el anterior.
    const otro = montar(PRUEBA, m.sql);
    // Todavía no hay adónde ir: no se le dice que espere sin un enlace.
    expect((await otro.estado(ana.token)).cuerpo.estado).toBe("nada");
    pasa(3 * MIN);
    await otro.suena();
    expect((await otro.estado(ana.token)).cuerpo.estado).toBe("nada");
    soltar();
    await primera;
    await todoBorrado(m);
  });
});

describe("dos a la vez", () => {
  it("dos pestañas de la misma persona abren una sola", async () => {
    const m = montar();
    const ana = await m.persona();
    const [a, b] = await Promise.all([m.abrir(ana.token), m.abrir(ana.token)]);
    expect(a.cuerpo).toEqual(b.cuerpo);
    expect(a.cuerpo.estado).toBe("esperando");
    expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(1);
    expect((await m.abrir(ana.token)).cuerpo.enlace).toBe(a.cuerpo.enlace);
    expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(1);
  });

  it("el segundo toque, con el primero todavía esperando a Didit, espera y va a la misma", async () => {
    const m = montar();
    const ana = await m.persona();
    const llamadas = vi.spyOn(m.objeto, "mostrarQuienEs");
    const soltar = didit.frenar("abrir");
    const toques = [m.abrir(ana.token)];
    await vi.waitFor(() => expect(didit.pedidos).toHaveLength(1));
    toques.push(m.abrir(ana.token));
    await vi.waitFor(() => expect(llamadas).toHaveBeenCalledTimes(2));
    // Un rato para que el segundo haga lo que haría si no esperara.
    await new Promise((listo) => setTimeout(listo, 100));
    soltar();
    const [a, b] = await Promise.all(toques);
    expect(b?.cuerpo).toEqual(a?.cuerpo);
    expect(b?.cuerpo.estado).toBe("esperando");
    expect(didit.pedidos.map((p) => p.que).filter((q) => q !== "leer")).toEqual(["abrir"]);
  });

  it("si borra todo mientras se lee que salió bien, manda lo que pidió la persona", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const r = didit.ultima();
    didit.terminar(r, "Approved");
    const soltar = didit.frenar("leer");
    const aviso = m.avisar(r);
    await vi.waitFor(() => expect(didit.pedidos.at(-1)?.que).toBe("leer"));
    await m.borrar(ana.token, true);
    soltar();
    await aviso;
    await todoBorrado(m);
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("nada");
    expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
  });

  it("si corrige su nombre, la de antes se cierra, su lugar vuelve y se abre otra", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
    const ana = await m.persona();
    const antes = await m.abrir(ana.token);
    const r = await m.abrir(ana.token, { apellido: "Rojas Mamani" });
    expect(r.cuerpo.estado).toBe("esperando");
    expect(r.cuerpo.enlace).not.toBe(antes.cuerpo.enlace);
    await vi.waitFor(() => expect([...didit.revisiones.values()].map((x) => x.apellido)).toEqual(["Rojas Mamani"]));
    expect((await m.cantidades()).lugares.ocupados).toBe(1);
  });

  it("si mientras tanto había empezado la de antes, su lugar queda gastado: se la mira de nuevo antes de borrarla", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const primera = didit.ultima();
    const soltar = didit.frenar("abrir");
    const nueva = m.abrir(ana.token, { apellido: "Rojas Mamani" });
    await vi.waitFor(() => expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(2));
    primera.estado = "In Progress";
    soltar();
    expect((await nueva).cuerpo.estado).toBe("esperando");
    await vi.waitFor(() => expect(didit.revisiones.size).toBe(1));
    expect((await m.cantidades()).lugares.ocupados).toBe(2);
  });

  it("si la de antes termina ocupando el último lugar mientras nace la nueva, la nueva se cierra: el tope del mes no se pasa", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
    const ana = await m.persona();
    await m.abrir(ana.token);
    const primera = didit.ultima();
    const soltar = didit.frenar("abrir");
    const nueva = m.abrir(ana.token, { apellido: "Rojas Mamani" });
    await vi.waitFor(() => expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(2));
    didit.terminar(primera, "Declined", "DOCUMENT_EXPIRED");
    await m.avisar(primera);
    soltar();
    expect((await nueva).cuerpo).toMatchObject({ estado: "no", motivo: "vencido" });
    await todoBorrado(m);
    expect((await m.cantidades()).lugares.ocupados).toBe(1);
  });

  it("si corrige su nombre y no se puede abrir otra, la que tenía no se toca", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
    const ana = await m.persona();
    const antes = await m.abrir(ana.token);
    didit.ultima().estado = "In Progress";
    const r = await m.abrir(ana.token, { apellido: "Rojas Mamani" });
    expect(r).toMatchObject({ estado: 503, cuerpo: { motivo: "sin-lugares", abierta: { enlace: antes.cuerpo.enlace, vence: T + HORA } } });
    expect([didit.revisiones.size, m.pendientes()]).toEqual([1, 0]);
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "esperando", enlace: antes.cuerpo.enlace });
  });

  it("si la está haciendo y al enlace le queda poco, no se le saca", async () => {
    const m = montar();
    const ana = await m.persona();
    const antes = await m.abrir(ana.token);
    didit.ultima().estado = "In Progress";
    pasa(55 * MIN);
    expect((await m.abrir(ana.token)).cuerpo.enlace).toBe(antes.cuerpo.enlace);
    expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(1);
  });

  it("si ya venció, no se le da el enlace muerto: abrir da otro en el mismo toque", async () => {
    const m = montar();
    const ana = await m.persona();
    const antes = await m.abrir(ana.token);
    didit.ultima().estado = "In Progress";
    pasa(HORA + MIN);
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "esperando", enlace: null });
    const otra = await m.abrir(ana.token);
    expect(otra.cuerpo).toMatchObject({ estado: "esperando", enlace: expect.any(String) });
    expect(otra.cuerpo.enlace).not.toBe(antes.cuerpo.enlace);
  });

  it("si al tocar abrir Didit dice que la de antes venció o ya no la tiene, da la nueva en ese mismo toque", async () => {
    for (const como of ["Expired", "Abandoned", "no está"]) {
      const m = montar();
      const ana = await m.persona();
      const antes = await m.abrir(ana.token);
      const r = didit.ultima();
      if (como === "no está") didit.revisiones.delete(r.id);
      else r.estado = como;
      pasa(HORA + MIN);
      const otra = await m.abrir(ana.token);
      expect(otra.cuerpo, como).toMatchObject({ estado: "esperando", enlace: expect.any(String) });
      expect(otra.cuerpo.enlace).not.toBe(antes.cuerpo.enlace);
    }
  });

  it("si ya venció y hoy no puede abrir otra, el estado se lo dice antes de pedirle el nombre", async () => {
    const m = montar();
    const ana = await m.persona();
    for (let i = 0; i < TOPES.personaDia; i++) {
      await m.abrir(ana.token);
      if (i === TOPES.personaDia - 1) break;
      didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
      pasa(MIN);
      await m.estado(ana.token);
      await todoBorrado(m);
    }
    didit.ultima().estado = "In Progress";
    expect((await m.estado(ana.token)).cuerpo).not.toHaveProperty("frenado");
    pasa(HORA + MIN);
    const mira = (await m.estado(ana.token)).cuerpo;
    // Con esta van tres del mes: mañana tampoco podría.
    expect(mira).toMatchObject({ estado: "esperando", enlace: null, frenado: { que: "mes" } });
    const { motivo: _motivo, ...freno } = (await m.abrir(ana.token)).cuerpo;
    expect(mira.frenado).toEqual(freno);
  });

  it("si venció sin empezar y era el último lugar, el estado no le pone un freno: abrir le da otra", async () => {
    for (const hizo of [false, true]) {
      didit = diditDeMentira();
      const m = montar();
      const ana = await m.persona();
      // Dos del mes ya gastadas otro día: la abierta es la tercera.
      for (let i = 0; i < TOPES.personaMes - 1; i++) {
        await m.abrir(ana.token);
        didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
        pasa(MIN);
        await m.estado(ana.token);
        await todoBorrado(m);
      }
      pasa(DIA);
      await m.abrir(ana.token);
      Object.assign(didit.ultima(), { estado: "In Progress", pasosHechos: hizo });
      pasa(HORA + MIN);
      const mira = (await m.estado(ana.token)).cuerpo;
      expect(mira.estado).toBe("esperando");
      if (hizo) expect(mira.frenado).toMatchObject({ que: "mes" });
      else expect(mira).not.toHaveProperty("frenado");
      expect((await m.abrir(ana.token)).estado, String(hizo)).toBe(hizo ? 429 : 200);
    }
  });

  it("si venció sin empezar y ocupa el último lugar de todos, se le dice que hay: abrir le da otra", async () => {
    for (const hizo of [false, true]) {
      didit = diditDeMentira();
      const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
      const ana = await m.persona();
      const beto = await m.persona("b");
      await m.abrir(ana.token);
      Object.assign(didit.ultima(), { estado: "In Progress", pasosHechos: hizo });
      pasa(HORA + MIN);
      for (const r of [await m.estado(ana.token), await m.volvio(ana.token, undefined)]) expect(r.cuerpo, String(hizo)).toMatchObject({ estado: "esperando", enlace: null, lugares: { hay: !hizo } });
      // Para los demás sigue tomado.
      expect((await m.estado(beto.token)).cuerpo.lugares.hay).toBe(false);
      expect((await m.abrir(ana.token)).estado).toBe(hizo ? 503 : 200);
    }
  });

  it("si ya venció y Didit no dice cómo va, la persona igual puede pedir otra, y se le avisa", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.fallas.set("leer", 503);
    // Con el enlace todavía bueno, no: podría haber salido bien.
    expect(await m.abrir(ana.token, { apellido: "Rojas Mamani", deNuevo: true })).toMatchObject({ estado: 502, cuerpo: { motivo: "sin-respuesta" } });
    expect((await m.abrir(ana.token, { apellido: "Rojas Mamani" })).cuerpo).toEqual({ motivo: "sin-respuesta" });
    pasa(HORA + MIN);
    expect(await m.abrir(ana.token)).toMatchObject({ estado: 502, cuerpo: { motivo: "sin-respuesta", puedeDeNuevo: true } });
    expect((await m.abrir(ana.token, { deNuevo: true })).cuerpo).toMatchObject({ estado: "esperando", enlace: expect.any(String) });
  });

  it("si Didit no dice cómo va la que venció y otra no se le puede dar, no se le ofrece: cuando contesta, su lugar vuelve", async () => {
    for (const freno of ["los suyos del mes", "los del mes entre todos"]) {
      didit = diditDeMentira();
      const deTodos = freno === "los del mes entre todos";
      const m = montar(deTodos ? { ...PRUEBA, IDENTIDAD_TOPE_MES: "1" } : PRUEBA);
      const ana = await m.persona();
      for (let i = 0; !deTodos && i < TOPES.personaMes - 1; i++) {
        await m.abrir(ana.token);
        didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
        pasa(MIN);
        await m.estado(ana.token);
        await todoBorrado(m);
      }
      pasa(DIA);
      await m.abrir(ana.token);
      didit.fallas.set("leer", 503);
      pasa(HORA + MIN);
      expect(await m.abrir(ana.token), freno).toMatchObject({ estado: 502, cuerpo: { motivo: "sin-respuesta" } });
      expect((await m.abrir(ana.token)).cuerpo, freno).not.toHaveProperty("puedeDeNuevo");
      // Y si la pide igual, se le dice por qué no.
      expect([429, 503], freno).toContain((await m.abrir(ana.token, { deNuevo: true })).estado);
      didit.fallas.clear();
      expect((await m.abrir(ana.token)).cuerpo, freno).toMatchObject({ estado: "esperando", enlace: expect.any(String) });
    }
  });

  it("si la de antes sale bien mientras Didit abre la nueva, vale la que salió bien", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const primera = didit.ultima();
    const soltar = didit.frenar("abrir");
    const nueva = m.abrir(ana.token, { apellido: "Rojas Mamani" });
    await vi.waitFor(() => expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(2));
    didit.terminar(primera, "Approved");
    await m.avisar(primera);
    soltar();
    expect((await nueva).cuerpo.estado).toBe("lista");
    await todoBorrado(m);
    expect((await m.volvio(ana.token, primera.id)).cuerpo.nombre).toBe("Ana María Rojas Quispe");
    expect((await m.cantidades()).lugares.ocupados).toBe(1);
  });

  it("si al abrir de nuevo resulta que ya había terminado, se le dice cómo salió y no se abre otra", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
    expect((await m.abrir(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "vencido" });
    expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(1);
  });

  it("muchos a la vez nunca pasan el tope del mes, y a quien no entra se le dice cuándo se abre", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "3" });
    const gente = await Promise.all([..."abcdef0123"].map((l) => m.persona(l)));
    const r = await Promise.all(gente.map((g) => m.abrir(g.token)));
    expect(r.map((x) => x.estado).sort()).toEqual([200, 200, 200, ...Array<number>(7).fill(503)]);
    expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(3);
    const lleno = r.find((x) => x.estado === 503);
    expect(lleno?.cuerpo).toMatchObject({ motivo: "sin-lugares", abreEl: "2027-01-01", abre: Date.UTC(2027, 0, 1, 4), texto: { es: expect.stringContaining("1 de enero"), en: expect.stringContaining("January 1") } });
    expect((await m.estado((gente[9] as { token: string }).token)).cuerpo.lugares).toEqual({ hay: false, abreEl: "2027-01-01" });
  });
});

describe("los frenos", () => {
  it("el mes es el de Bolivia: lo terminado no pasa al que sigue, y lo abierto sí ocupa", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "2" });
    vi.setSystemTime(Date.UTC(2026, 11, 31, 20));
    const [ana, beto, nora] = [await m.persona("a"), await m.persona("b"), await m.persona("c")];
    await confirmada(m, ana.token);
    await m.abrir(beto.token);
    // Las 03:59 UTC del 1 de enero todavía es diciembre en Bolivia.
    vi.setSystemTime(Date.UTC(2027, 0, 1, 3, 59));
    expect((await m.abrir(nora.token)).estado).toBe(503);
    vi.setSystemTime(Date.UTC(2027, 0, 1, 4, 0));
    expect((await m.cantidades()).lugares).toMatchObject({ ocupados: 1, quedan: 1 });
    expect((await m.abrir(nora.token)).estado).toBe(200);
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("lista");
  });

  it("por persona y por día, también si borra todo en el medio", async () => {
    const m = montar();
    const ana = await m.persona();
    for (let i = 0; i < TOPES.personaDia; i++) {
      expect((await m.abrir(ana.token)).estado).toBe(200);
      await m.borrar(ana.token, true);
      await todoBorrado(m);
    }
    const freno = { que: "persona", reintentarEn: Date.UTC(2026, 11, 25, 4), texto: { es: expect.any(String), en: expect.any(String) } };
    expect((await m.estado(ana.token)).cuerpo.frenado).toEqual(freno);
    expect(await m.abrir(ana.token)).toMatchObject({ estado: 429, cuerpo: { motivo: "freno", ...freno } });
    pasa(DIA);
    expect((await m.abrir(ana.token)).estado).toBe(200);
  });

  it("no se le promete mañana a quien mañana tampoco va a poder", async () => {
    // Tres que no salieron el mismo día gastan también las del mes.
    const m = montar();
    const ana = await m.persona();
    for (let i = 0; i < TOPES.personaDia; i++) {
      expect((await m.abrir(ana.token)).estado).toBe(200);
      didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
      await m.avisar(didit.ultima());
      await todoBorrado(m);
    }
    const freno = { que: "mes", reintentarEn: Date.UTC(2027, 0, 1, 4), texto: { es: expect.stringContaining("1 de enero"), en: expect.stringContaining("January 1") } };
    expect((await m.estado(ana.token)).cuerpo.frenado).toEqual(freno);
    expect(await m.abrir(ana.token)).toMatchObject({ estado: 429, cuerpo: { motivo: "freno", ...freno } });
    // Ni a quien gastó los del día con el mes ya lleno para todos.
    const lleno = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "1" });
    const nora = await lleno.persona();
    for (let i = 0; i < TOPES.personaDia; i++) {
      expect((await lleno.abrir(nora.token)).estado).toBe(200);
      await lleno.borrar(nora.token);
      await todoBorrado(lleno);
    }
    expect((await lleno.abrir((await lleno.persona("b")).token)).estado).toBe(200);
    const mira = (await lleno.estado(nora.token)).cuerpo;
    expect(mira.lugares).toEqual({ hay: false, abreEl: "2027-01-01" });
    expect(mira).not.toHaveProperty("frenado");
    expect(await lleno.abrir(nora.token)).toMatchObject({ estado: 503, cuerpo: { motivo: "sin-lugares", abreEl: "2027-01-01" } });
  });

  describe("quien une sus dos entradas no empieza de cero", () => {
    const unir = (m: Montaje, usuario: string, persona: string) =>
      void m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, ?, 'correo', 1)", usuario, persona, Keypair.random().publicKey());

    it("ni en los lugares del mes, ni en los del día, ni en las que dejó vencer", async () => {
      const casos: Array<[string, number, (m: Montaje, token: string) => Promise<unknown>]> = [
        ["mes", TOPES.personaMes, async (m) => {
          didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
          await m.avisar(didit.ultima());
        }],
        ["persona", TOPES.personaDia, (m, token) => m.borrar(token)],
        ["persona", TOPES.sinEmpezarDia, async (m) => {
          pasa(3 * HORA);
          await m.suena();
        }],
      ];
      for (const [que, veces, gasta] of casos) {
        didit = diditDeMentira();
        vi.setSystemTime(T);
        const m = montar();
        const ana = await m.persona();
        for (let i = 0; i < veces; i++) {
          expect((await m.abrir(ana.token)).estado).toBe(200);
          await gasta(m, ana.token);
          await todoBorrado(m);
        }
        const antes = (await m.estado(ana.token)).cuerpo.frenado;
        expect(antes, `${que} ${veces}`).toMatchObject({ que });
        unir(m, "usuario-ana", ana.id);
        expect((await m.estado(ana.token)).cuerpo.frenado, `${que} ${veces}`).toEqual(antes);
        expect(await m.abrir(ana.token), `${que} ${veces}`).toMatchObject({ estado: 429, cuerpo: { motivo: "freno", que } });
      }
    });

    it("se suma lo que gastó con cada una, y entra por la que entra", async () => {
      didit = diditDeMentira({ ambiente: "live" });
      const m = montar(PRINCIPAL);
      const [una, otra] = ["t".repeat(40), "u".repeat(40)];
      delProveedor.set(una, "usuario-1").set(otra, "usuario-2");
      for (const token of [una, una, otra]) {
        expect((await m.abrir(token)).estado).toBe(200);
        didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
        await m.avisar(didit.ultima());
        await todoBorrado(m);
      }
      for (const token of [una, otra]) expect((await m.estado(token)).cuerpo).not.toHaveProperty("frenado");
      const { id } = await m.persona();
      for (const u of ["usuario-1", "usuario-2"]) unir(m, u, id);
      for (const token of [una, otra]) {
        expect((await m.estado(token)).cuerpo.frenado).toMatchObject({ que: "mes" });
        expect((await m.abrir(token)).cuerpo).toMatchObject({ motivo: "freno", que: "mes" });
      }
    });

    it("y si la conexión ya no le había coincidido, se le sigue diciendo que pruebe con otra", async () => {
      const m = montar();
      const ana = await m.persona();
      const una = async () => {
        await m.abrir(ana.token);
        const r = didit.ultima();
        r.conexiones = [OTRO_LADO];
        didit.terminar(r, "Approved");
        return (await m.volvio(ana.token, r.id)).cuerpo;
      };
      expect(await una()).toMatchObject({ estado: "volver", texto: TEXTO_OTRA_CONEXION });
      pasa(DIA + MIN);
      await m.suena();
      unir(m, "usuario-ana", ana.id);
      expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", texto: TEXTO_OTRO_LUGAR });
      expect(await una()).toMatchObject({ estado: "volver", texto: TEXTO_OTRA_VEZ });
      pasa(DIA + MIN);
      await m.suena();
      expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", texto: TEXTO_SIN_COMPARAR });
    });
  });

  it("por persona y por mes: los lugares que gastó no vuelven aunque borre todo ni aunque pase el día", async () => {
    const m = montar();
    const ana = await m.persona();
    for (let i = 0; i < TOPES.personaMes; i++) {
      expect((await m.abrir(ana.token)).estado).toBe(200);
      didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
      pasa(MIN);
      await m.estado(ana.token);
      await todoBorrado(m);
      await m.borrar(ana.token, true);
      pasa(DIA);
    }
    expect(await m.abrir(ana.token)).toMatchObject({ estado: 429, cuerpo: { motivo: "freno", que: "mes", reintentarEn: Date.UTC(2027, 0, 1, 4), texto: { es: expect.stringContaining("1 de enero"), en: expect.stringContaining("January 1") } } });
    // Las de los demás siguen.
    expect((await m.abrir((await m.persona("b")).token)).estado).toBe(200);
    vi.setSystemTime(Date.UTC(2027, 0, 1, 4));
    expect((await m.abrir(ana.token)).estado).toBe(200);
  });

  it("confirmarse, borrar todo y volver a confirmarse, dos veces por mes y no más", async () => {
    const m = montar();
    const ana = await m.persona();
    for (let i = 0; i < TOPES.bienMes; i++) {
      await confirmada(m, ana.token);
      await m.borrar(ana.token, true);
    }
    expect((await m.abrir(ana.token)).cuerpo).toMatchObject({ motivo: "freno", que: "mes" });
  });

  it("con las aperturas en pausa no se promete ninguna fecha", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "0" });
    const ana = await m.persona();
    const r = await m.abrir(ana.token);
    expect(r).toMatchObject({ estado: 503, cuerpo: { motivo: "pausado", texto: { es: expect.any(String), en: expect.any(String) } } });
    expect(r.texto).not.toMatch(/enero|January|abre/);
    expect((await m.estado(ana.token)).cuerpo.lugares).toEqual({ hay: false, abreEl: null });
    expect(didit.pedidos).toEqual([]);
    // Tampoco a quien ya había gastado sus intentos del mes.
    const antes = montar();
    const beto = await antes.persona("b");
    for (let i = 0; i < TOPES.personaMes; i++) {
      await antes.abrir(beto.token);
      didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
      await antes.avisar(didit.ultima());
    }
    antes.env.IDENTIDAD_TOPE_MES = "0";
    const mira = (await antes.estado(beto.token)).cuerpo;
    expect(mira.lugares).toEqual({ hay: false, abreEl: null });
    expect(mira).not.toHaveProperty("frenado");
  });

  it("las huellas de la persona y de la conexión se van solas al cambiar el día y el mes, también apagado y sin la clave", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
    pasa(MIN);
    await m.estado(ana.token);
    await todoBorrado(m);
    Object.assign(m.env, { IDENTIDAD: "0", DIDIT_CLAVE: "" });
    const frenos = () => m.sql.exec("SELECT * FROM identidad_frenos").toArray().length;
    const huellas = () => m.sql.exec("SELECT huella FROM identidad_intentos WHERE huella IS NOT NULL").toArray().length;
    expect([frenos(), huellas()]).toEqual([2, 1]);
    await m.suena();
    for (const [hora, quedan] of [[Date.UTC(2026, 11, 25, 4), [0, 1]], [Date.UTC(2027, 0, 1, 4), [0, 0]]] as const) {
      await vi.waitFor(() => expect(m.alarma()).toBe(hora));
      vi.setSystemTime(hora);
      await m.suena();
      expect([frenos(), huellas()]).toEqual(quedan);
    }
  });

  it("en la red principal se vuelve solo al sitio publicado: una vista previa la puede publicar cualquiera", async () => {
    didit = diditDeMentira({ ambiente: "live" });
    const m = montar(PRINCIPAL);
    const token = "t".repeat(40);
    delProveedor.set(token, "usuario-ana");
    const desde = (origen: string) => m.mandar("/v1/identidad/abrir", { method: "POST", headers: { Origin: origen, "CF-Connecting-IP": otraIp(), Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ nombre: "Ana", apellido: "Rojas", idioma: "es", vuelta: "/", texto: "verificar-2026-12-24" }) });
    for (const o of ["https://tinkazo-otra.vercel.app", "https://tinkazo.vercel.app", "http://localhost:4173"]) expect((await desde(o)).cuerpo, o).toEqual({ motivo: "origen" });
    expect(didit.pedidos).toEqual([]);
    expect((await desde("https://www.tinkazo.app")).estado).toBe(200);
  });

  it("en la red principal una página ajena no anota la conexión de quien la visita como si fuera de otra cuenta", async () => {
    didit = diditDeMentira({ ambiente: "live" });
    const m = montar(PRINCIPAL);
    const token = "t".repeat(40);
    delProveedor.set(token, "usuario-ana");
    await m.abrir(token, { nombre: "Beto", apellido: "Condori" });
    const r = didit.ultima();
    // La hizo Beto, desde su casa.
    r.conexiones = [OTRO_LADO];
    didit.terminar(r, "Approved");
    await m.avisar(r);
    await todoBorrado(m);
    const guardado = m.guardado();
    // Y después abrió una página de Ana, que pide con la sesión de ella desde el navegador de él.
    for (const origen of ["https://tinkazo-otra.vercel.app", "https://tinkazo.vercel.app", "http://localhost:4173"])
      for (const [metodo, ruta, cuerpo] of [["GET", "", null], ["POST", "/vuelta", {}], ["POST", "/vuelta", { revision: r.id }], ["POST", "/anular", { revision: r.id }], ["POST", "/mostrar", { como: "completo" }], ["DELETE", "", null]] as const) {
        const res = await m.mandar(`/v1/identidad${ruta}`, { method: metodo, headers: { Origin: origen, "CF-Connecting-IP": OTRO_LADO, Authorization: `Bearer ${token}` }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
        expect([res.estado, res.cuerpo], `${origen} ${metodo} ${ruta}`).toEqual([403, { motivo: "origen" }]);
      }
    expect(m.guardado()).toBe(guardado);
    expect((await m.estado(token)).cuerpo).toMatchObject({ estado: "volver", falta: "conexion" });
    expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
  });

  it("por conexión y por hora", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "200" });
    const letras = [..."0123456789abcdef"];
    const gente = await Promise.all(letras.map((l) => m.persona(l)));
    const token = (i: number) => (gente[i] as { token: string }).token;
    for (let i = 0; i < TOPES.conexionDia; i++) expect((await m.abrir(token(i), {}, { ip: "190.1.1.1" })).estado).toBe(200);
    expect((await m.abrir(token(12), {}, { ip: "190.1.1.1" })).cuerpo).toMatchObject({ motivo: "freno", que: "conexion" });
    for (let i = TOPES.conexionDia; i < TOPES.totalHora; i++) expect((await m.abrir(token(i))).estado).toBe(200);
    expect((await m.abrir(token(15))).cuerpo).toMatchObject({ motivo: "freno", que: "hora", reintentarEn: T + HORA });
    pasa(HORA + 1);
    expect((await m.abrir(token(15))).estado).toBe(200);
    // Ninguna dirección queda guardada.
    expect(m.guardado()).not.toContain("190.1.1.1");
  });

  it("por día entre todos: nadie gasta el mes entero en una tarde", async () => {
    const m = montar();
    const cuantas = topeDelDia(30);
    expect(cuantas).toBeLessThan(TOPES.conexionDia);
    const gente = await Promise.all([..."0123456789abcdef"].map((l) => m.persona(l)));
    const token = (i: number) => (gente[i] as { token: string }).token;
    for (let i = 0; i < cuantas; i++) expect((await m.abrir(token(i))).estado).toBe(200);
    const freno = { que: "dia", reintentarEn: Date.UTC(2026, 11, 25, 4), texto: { es: expect.any(String), en: expect.any(String) } };
    expect(await m.abrir(token(cuantas))).toMatchObject({ estado: 429, cuerpo: { motivo: "freno", ...freno } });
    expect((await m.estado(token(cuantas))).cuerpo.frenado).toEqual(freno);
    // Corregir el nombre de la que ya tenía no pide otro lugar.
    expect((await m.abrir(token(0), { apellido: "Rojas Mamani" })).cuerpo.estado).toBe("esperando");
    pasa(DIA);
    expect((await m.abrir(token(cuantas))).estado).toBe(200);
  });

  it("las que se dejan vencer sin empezar no les cierran el día a los demás", async () => {
    const m = montar();
    const gente = await Promise.all([..."0123456789"].map((l) => m.persona(l)));
    const token = (i: number) => (gente[i] as { token: string }).token;
    for (let i = 0; i < topeDelDia(30); i++) {
      expect((await m.abrir(token(i))).estado).toBe(200);
      didit.ultima().estado = "Expired";
    }
    expect((await m.abrir(token(9))).cuerpo).toMatchObject({ que: "dia" });
    pasa(HORA + 2 * MIN);
    for (let i = 0; i < 3; i++) {
      await m.suena();
      pasa(MIN);
    }
    await todoBorrado(m);
    expect((await m.cantidades()).no).toEqual({ abandono: topeDelDia(30) });
    expect((await m.estado(token(9))).cuerpo).not.toHaveProperty("frenado");
    expect((await m.abrir(token(9))).estado).toBe(200);
  });

  it("desde una sola conexión no se apartan todas las de un día: con la mitad en curso, espera ella y no los demás", async () => {
    const m = montar();
    const sala = { ip: "190.1.1.1" };
    const gente = await Promise.all([..."0123456789"].map((l) => m.persona(l)));
    const token = (i: number) => (gente[i] as { token: string }).token;
    const caben = enCursoPorConexion(30);
    for (let i = 0; i < caben; i++) {
      expect((await m.abrir(token(i), {}, sala)).estado).toBe(200);
      pasa(MIN);
    }
    // Se le dice cuándo vence la primera.
    const freno = { que: "hora", reintentarEn: T + HORA, texto: { es: expect.any(String), en: expect.any(String) } };
    expect((await m.estado(token(caben), sala)).cuerpo.frenado).toEqual(freno);
    expect(await m.abrir(token(caben), {}, sala)).toMatchObject({ estado: 429, cuerpo: { motivo: "freno", ...freno } });
    // Desde otro lado sí, y quien ya tenía la suya la puede corregir.
    expect((await m.abrir(token(caben + 1))).estado).toBe(200);
    expect((await m.abrir(token(0), { apellido: "Rojas Mamani" }, sala)).cuerpo.estado).toBe("esperando");
    // Cuando uno termina, entra el siguiente.
    didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
    await m.avisar(didit.ultima());
    expect((await m.abrir(token(caben), {}, sala)).estado).toBe(200);
  });

  it("quien llega por IPv6 con el vale de su IPv4 cuenta en la conexión de su casa, y no en otra", async () => {
    const m = montar();
    const casa = "190.1.1.1";
    const gente = await Promise.all([..."0123456789"].map((l) => m.persona(l)));
    const token = (i: number) => (gente[i] as { token: string }).token;
    const caben = enCursoPorConexion(30);
    for (let i = 0; i < caben; i++) expect((await m.abrir(token(i), {}, { ip: casa })).estado).toBe(200);
    const porIpv6 = { ip: "2800:cd0:1:2::a" };
    expect((await m.abrir(token(caben), { vale: await firmarVale(casa, Date.now(), SECRETO_DEL_VALE) }, porIpv6)).cuerpo).toMatchObject({ motivo: "freno", que: "hora" });
    // Con el de otra casa, sí.
    expect((await m.abrir(token(caben), { vale: await firmarVale(OTRO_LADO, Date.now(), SECRETO_DEL_VALE) }, porIpv6)).estado).toBe(200);
  });

  it("el tope de la conexión y el de la hora también los dice el estado, antes de pedirle el nombre", async () => {
    const m = montar({ ...PRUEBA, IDENTIDAD_TOPE_MES: "200" });
    const gente = await Promise.all([..."0123456789abcdef"].map((l) => m.persona(l)));
    const token = (i: number) => (gente[i] as { token: string }).token;
    const sala = { ip: "190.1.1.1" };
    for (let i = 0; i < TOPES.conexionDia; i++) await m.abrir(token(i), {}, sala);
    expect((await m.estado(token(15), sala)).cuerpo.frenado).toMatchObject({ que: "conexion" });
    expect((await m.estado(token(15))).cuerpo).not.toHaveProperty("frenado");
    for (let i = TOPES.conexionDia; i < TOPES.totalHora; i++) await m.abrir(token(i));
    expect((await m.estado(token(15))).cuerpo.frenado).toMatchObject({ que: "hora", reintentarEn: T + HORA });
  });

  it("abrir y borrar sin empezarla no les gasta la hora a los demás", async () => {
    const m = montar();
    for (const l of "0123456789abcdef") {
      const { token } = await m.persona(l);
      expect((await m.abrir(token)).estado, l).toBe(200);
      await m.borrar(token, true);
      await todoBorrado(m);
    }
  });

  it("a quien hoy o este mes ya no puede, se lo dice el estado, antes de pedirle el nombre", async () => {
    const m = montar();
    const ana = await m.persona();
    expect((await m.estado(ana.token)).cuerpo).not.toHaveProperty("frenado");
    for (let i = 0; i < TOPES.personaDia; i++) {
      await m.abrir(ana.token);
      expect((await m.estado(ana.token)).cuerpo).not.toHaveProperty("frenado");
      didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
      pasa(MIN);
      await m.estado(ana.token);
      await todoBorrado(m);
    }
    const dice = (await m.estado(ana.token)).cuerpo.frenado;
    const { motivo: _motivo, ...freno } = (await m.abrir(ana.token)).cuerpo;
    expect(dice).toEqual(freno);
    expect(dice).toMatchObject({ que: "mes", texto: { es: expect.any(String), en: expect.any(String) } });
    pasa(DIA);
    expect((await m.estado(ana.token)).cuerpo.frenado).toMatchObject({ que: "mes", reintentarEn: Date.UTC(2027, 0, 1, 4) });
    // A los demás, no.
    expect((await m.estado((await m.persona("b")).token)).cuerpo).not.toHaveProperty("frenado");
  });

  it("lo mal escrito se contesta antes de abrir nada", async () => {
    const m = montar();
    const { token } = await m.persona();
    expect((await m.abrir(token, { apellido: "" })).cuerpo).toEqual({ motivo: "nombre", campo: "apellido", que: "falta" });
    expect((await m.abrir(token, { nombre: "ana@example.org" })).cuerpo).toEqual({ motivo: "nombre", campo: "nombre", que: "correo" });
    expect((await m.abrir(token, { vuelta: "https://example.org/" })).cuerpo).toEqual({ motivo: "forma", campo: "vuelta" });
    expect((await m.abrir(token, { idioma: "fr" })).cuerpo).toEqual({ motivo: "forma", campo: "idioma" });
    // Lo que aceptó tiene que ser una versión que exista: es la constancia de qué decía.
    for (const texto of [undefined, 3, "", "verificar-2026-12-25", "constructor"]) expect((await m.abrir(token, { texto })).cuerpo, String(texto)).toEqual({ motivo: "forma", campo: "texto" });
    expect(didit.pedidos).toEqual([]);
  });
});

describe("borrar", () => {
  it("el nombre se va de todos lados, y queda solo que salió bien y el día", async () => {
    const m = montar();
    const ana = await m.persona();
    const cuenta = StrKey.encodeContract(Buffer.alloc(32, 8));
    m.deLlave(cuenta, ana.id);
    await confirmada(m, ana.token);
    await m.mostrar(ana.token, "completo");
    expect((await m.de(cuenta)).cuerpo.nombre).toBe("Ana María Rojas Quispe");
    expect((await m.borrar(ana.token)).cuerpo).toMatchObject({ estado: "lista", dia: "2026-12-24", nombre: null, corto: null, mostrar: null });
    expect((await m.de(cuenta)).cuerpo).toEqual({ nombre: null, desde: null });
    expect(m.guardado()).not.toMatch(/Rojas/);
    expect(m.sql.exec("SELECT dia, nombre, apellido, mostrar, texto, aceptado FROM identidad_personas").toArray()).toEqual([{ dia: "2026-12-24", nombre: null, apellido: null, mostrar: null, texto: null, aceptado: null }]);
    expect((await m.mostrar(ana.token, "completo")).estado).toBe(409);
    // Puede volver a mostrarse, y mientras tanto lo de antes sigue valiendo.
    expect((await m.abrir(ana.token)).cuerpo).toMatchObject({ estado: "lista", nombre: null, otra: { estado: "esperando", enlace: expect.any(String) } });
  });

  it("todo: vuelve a cero", async () => {
    const m = montar();
    const ana = await m.persona();
    await confirmada(m, ana.token);
    expect((await m.abrir(ana.token)).cuerpo).toEqual({ motivo: "ya-esta" });
    expect((await m.borrar(ana.token, true)).cuerpo).toMatchObject({ estado: "nada" });
    expect(m.guardado()).not.toContain(ana.id);
    expect(m.guardado()).not.toContain("Rojas");
  });

  it("con una abierta que no había empezado: se cierra, Didit la borra, el lugar vuelve y un aviso tardío no la revive", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const r = didit.ultima();
    expect((await m.borrar(ana.token, true)).cuerpo.estado).toBe("nada");
    await todoBorrado(m);
    expect((await m.cantidades()).lugares.ocupados).toBe(0);
    await m.avisar(r);
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("nada");
    // Una que ya había empezado no devuelve el suyo.
    await m.abrir(ana.token);
    didit.ultima().estado = "In Progress";
    await m.borrar(ana.token, true);
    await todoBorrado(m);
    expect((await m.cantidades()).lugares.ocupados).toBe(1);
  });

  it("con Didit sin contestar en ese momento, el lugar de una que no había empezado vuelve igual", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.fallas.set("leer", 503);
    await m.borrar(ana.token, true);
    await vi.waitFor(() => expect(lineas.join()).toContain('"codigo":"mirar-503"'));
    expect(didit.revisiones.size).toBe(1);
    didit.fallas.clear();
    pasa(2 * MIN);
    await m.suena();
    await todoBorrado(m);
    expect((await m.cantidades()).lugares.ocupados).toBe(0);
  });

  it("si leer no anda nunca, se borra igual después de unas veces", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    didit.fallas.set("leer", 503);
    await m.borrar(ana.token, true);
    for (let i = 0; i < 6; i++) {
      pasa(7 * HORA);
      await m.suena();
    }
    expect(didit.revisiones.size).toBe(0);
  });

  it("mientras se mira la de antes para abrir otra: no se abre, y su nombre no vuelve a salir", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const soltar = didit.frenar("leer");
    const abriendo = m.abrir(ana.token, { apellido: "Rojas Mamani" });
    await vi.waitFor(() => expect(didit.pedidos.at(-1)?.que).toBe("leer"));
    // Y otro toque que estaba esperando a ese.
    const espera = m.abrir(ana.token);
    const { pidiendo } = (m.objeto as unknown as { identidad: { servicio: { pidiendo: Set<unknown> } } }).identidad.servicio;
    await vi.waitFor(() => expect(pidiendo.size).toBe(2));
    await m.borrar(ana.token, true);
    soltar();
    expect([(await abriendo).cuerpo.estado, (await espera).cuerpo.estado]).toEqual(["nada", "nada"]);
    await todoBorrado(m);
    expect(didit.pedidos.filter((p) => p.que === "abrir")).toHaveLength(1);
    expect(m.guardado()).not.toContain("Rojas");
    // Después de borrar, puede volver a pedirla.
    expect((await m.abrir(ana.token)).cuerpo.estado).toBe("esperando");
  });

  it("mientras Didit la está abriendo: no queda nada de ningún lado", async () => {
    const m = montar();
    const ana = await m.persona();
    const soltar = didit.frenar("abrir");
    const abriendo = m.abrir(ana.token);
    await vi.waitFor(() => expect(didit.pedidos).toHaveLength(1));
    await m.borrar(ana.token, true);
    soltar();
    expect((await abriendo).cuerpo.estado).toBe("nada");
    await todoBorrado(m);
    expect((await m.cantidades()).lugares.ocupados).toBe(0);
  });
});

describe("volver de Didit", () => {
  it("si el documento lo mostró otra persona, su nombre no queda en la cuenta que abrió la revisión, y ella la anula", async () => {
    const m = montar();
    const [ana, beto] = [await m.persona("a"), await m.persona("b")];
    const cuenta = StrKey.encodeContract(Buffer.alloc(32, 12));
    m.deLlave(cuenta, ana.id);
    await m.abrir(ana.token, { nombre: "Beto", apellido: "Condori" });
    const { id } = didit.ultima();
    didit.terminar(didit.ultima(), "Approved");
    didit.ultima().conexiones?.push(OTRO_LADO);
    pasa(MIN);
    // Ana mira, y sabe que falta algo. Ni el nombre ni nada confirmado.
    const mira = await m.estado(ana.token);
    expect(mira.cuerpo).toEqual({ estado: "volver", vence: T + MIN + DIA, falta: "conexion", texto: TEXTO_OTRA_CONEXION, lugares: expect.any(Object) });
    expect((await m.mostrar(ana.token, "completo")).estado).toBe(409);
    expect((await m.de(cuenta)).cuerpo.nombre).toBeNull();
    // Didit lleva de vuelta a Beto, con su propia sesión o sin ninguna.
    expect(await m.volvio(beto.token, id)).toMatchObject({ estado: 409, cuerpo: { motivo: "otra-cuenta", texto: { es: expect.any(String), en: expect.any(String) } } });
    expect(await m.volvio(null, id)).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion", texto: TEXTO_SIN_SESION } });
    expect((await m.anular(id)).cuerpo).toEqual({ anulada: true });
    expect(m.guardado()).not.toMatch(/Beto|Condori/);
    expect((await m.volvio(ana.token, id)).cuerpo.estado).toBe("nada");
    // Lo que gastó, gastado está.
    expect((await m.cantidades()).lugares.ocupados).toBe(1);
  });

  it("quien abrió la revisión sabe su número, y presentarlo no le da el nombre de otra persona: ni antes, ni después", async () => {
    for (const cuando of ["antes", "después"]) {
      const m = montar();
      const ana = await m.persona();
      const cuenta = StrKey.encodeContract(Buffer.alloc(32, 13));
      m.deLlave(cuenta, ana.id);
      await m.abrir(ana.token, { nombre: "Beto", apellido: "Condori" });
      const r = didit.ultima();
      if (cuando === "antes") expect((await m.volvio(ana.token, r.id)).cuerpo.estado).toBe("esperando");
      // Beto abre el enlace que le mandaron y muestra su documento, desde su casa.
      r.conexiones = [...(r.conexiones ?? []), OTRO_LADO];
      didit.terminar(r, "Approved");
      await m.avisar(r);
      const vuelve = await m.volvio(ana.token, r.id);
      expect(vuelve.cuerpo, cuando).toMatchObject({ estado: "volver", falta: "conexion", texto: { es: expect.any(String), en: expect.any(String) } });
      expect((await m.mostrar(ana.token, "completo")).estado).toBe(409);
      expect((await m.de(cuenta)).cuerpo.nombre).toBeNull();
      expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
      expect(lineas.join()).toContain('"resultado":"otra-conexion"');
      // Probar desde muchas conexiones a ver si alguna es la de Beto tampoco sirve.
      for (let i = 0; i < TOPES.conexiones; i++) await m.volvio(ana.token, r.id, { ip: otraIp() });
      expect((await m.volvio(ana.token, r.id, { ip: OTRO_LADO })).cuerpo.estado).toBe("volver");
    }
  });

  it("empieza en la compu y sigue en el celular con sus datos: queda confirmada al volver desde el celular", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token, {}, { ip: "2800:cd0:1:2::a" });
    const r = didit.ultima();
    // Otra dirección de la misma casa, y los datos del celular.
    r.conexiones = ["2800:CD0:1:2:ffff::b", "181.115.7.7"];
    didit.terminar(r, "Approved");
    await m.avisar(r);
    expect((await m.volvio(ana.token, r.id, { ip: "2800:cd0:1:2::a" })).cuerpo).toMatchObject({ estado: "volver", falta: "conexion" });
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "volver", falta: "conexion" });
    expect((await m.volvio(ana.token, r.id, { ip: "181.115.7.7" })).cuerpo).toMatchObject({ estado: "lista", nombre: "Ana María Rojas Quispe" });
  });

  it.each([
    ["sin ninguna conexión anotada", [], "sin-conexion"],
    ["con una que no se sabe", ["", "190.7.7.7"], "sin-conexion"],
    ["con una de otra clase, que no se puede comparar", ["2800:cd0::1"], "otra-clase"],
  ])("%s no se confirma a nadie, y el registro dice por qué", async (_que, conexiones, resultado) => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token, {}, { ip: "190.7.7.7" });
    const r = didit.ultima();
    r.conexiones = conexiones;
    didit.terminar(r, "Approved");
    expect((await m.volvio(ana.token, r.id, { ip: "190.7.7.7" })).cuerpo).toMatchObject({ estado: "volver", falta: "comparar", texto: TEXTO_SIN_COMPARAR });
    expect(lineas.join()).toContain(`"resultado":"${resultado}"`);
  });

  describe("cerca de quién se hizo", () => {
    const V6 = "2800:cd0:1:2::a";
    const V4 = "181.115.7.7";
    const vale = () => firmarVale(V4, Date.now(), SECRETO_DEL_VALE);

    it.each([
      ["al abrir", true, false],
      ["al volver", false, true],
    ])("en una casa con IPv6, con Didit anotando la IPv4, queda confirmada con el vale que trae %s", async (_que, alAbrir, alVolver) => {
      const m = montar();
      const ana = await m.persona();
      await m.abrir(ana.token, alAbrir ? { vale: await vale() } : {}, { ip: V6 });
      const r = didit.ultima();
      r.conexiones = [V4];
      didit.terminar(r, "Approved");
      await m.avisar(r);
      expect((await m.volvio(ana.token, r.id, { ip: V6, ...(alVolver ? { vale: await vale() } : {}) })).cuerpo).toMatchObject({ estado: "lista", nombre: "Ana María Rojas Quispe" });
      expect(m.guardado()).not.toContain(V4);
    });

    it("un vale vencido, de otro secreto o inventado no suma nada, y no se le promete que volver lo arregla ni le cuenta como intento", async () => {
      const m = montar();
      const ana = await m.persona();
      const viejo = await vale();
      pasa(6 * MIN);
      for (const malo of [viejo, await firmarVale(V4, Date.now(), "x".repeat(32)), `${Date.now() + MIN}_${V4}_${"0".repeat(64)}`]) {
        expect((await m.abrir(ana.token, { vale: malo, deNuevo: true }, { ip: V6 })).cuerpo.estado).toBe("esperando");
        const r = didit.ultima();
        r.conexiones = [V4];
        didit.terminar(r, "Approved");
        await m.avisar(r);
        await todoBorrado(m);
        expect((await m.volvio(ana.token, r.id, { ip: V6, vale: malo })).cuerpo).toMatchObject({ estado: "volver", falta: "comparar", texto: TEXTO_SIN_COMPARAR });
        pasa(DIA + MIN);
        await m.suena();
        expect((await m.estado(ana.token, { ip: V6 })).cuerpo).toMatchObject({ estado: "no", motivo: "sin-comparar", texto: TEXTO_SIN_COMPARAR });
      }
      // Tres veces, y la única que cuenta es la que pasa de las perdonadas.
      expect((await m.estado(ana.token, { ip: V6 })).cuerpo).not.toHaveProperty("frenado");
    });

    it("si quien mostró el documento frenó lo que anota el aparato, alcanza con el permiso para ver que no fue la persona", async () => {
      for (const [permiso, falta] of [[OTRO_LADO, "conexion"], [null, "comparar"]] as const) {
        const m = montar();
        const ana = await m.persona();
        await m.abrir(ana.token, { nombre: "Beto", apellido: "Condori" });
        const r = didit.ultima();
        // Ana lo abrió primero, así que la única anotada es la suya.
        expect(r.conexiones).toHaveLength(1);
        r.permiso = permiso;
        didit.terminar(r, "Approved");
        await m.avisar(r);
        expect((await m.volvio(ana.token, r.id)).cuerpo).toMatchObject({ estado: "volver", falta });
        expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
      }
    });

    it("si aceptó el permiso quien mandó el enlace, la última conexión que miró Didit alcanza para ver que las fotos fueron de otra", async () => {
      const m = montar();
      const ana = await m.persona();
      await m.abrir(ana.token, { nombre: "Beto", apellido: "Condori" });
      const r = didit.ultima();
      Object.assign(r, { permiso: r.conexiones?.[0], detectada: OTRO_LADO });
      didit.terminar(r, "Approved");
      await m.avisar(r);
      expect((await m.volvio(ana.token, r.id)).cuerpo).toMatchObject({ estado: "volver", falta: "conexion" });
      expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
    });

    it("si quien mandó el enlace aceptó el permiso antes del documento, no se confirma aunque la otra persona no deje ningún rastro", async () => {
      for (const pasoDelPermiso of ["ID_VERIFICATION", null]) {
        const m = montar();
        const ana = await m.persona();
        await m.abrir(ana.token, { nombre: "Beto", apellido: "Condori" });
        const r = didit.ultima();
        // Todo lo anotado es de Ana: Beto lo hizo con un bloqueador.
        Object.assign(r, { permiso: r.conexiones?.[0], detectada: r.conexiones?.[0], pasoDelPermiso });
        didit.terminar(r, "Approved");
        await m.avisar(r);
        expect((await m.volvio(ana.token, r.id)).cuerpo).toMatchObject({ estado: "volver", falta: "comparar" });
        expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
        expect(lineas.some((l) => l.includes('"resultado":"sin-conexion"'))).toBe(true);
      }
    });

    it("si Didit no dice la última conexión que miró, no se confirma: pudo ser la de quien sacó las fotos", async () => {
      const m = montar();
      const ana = await m.persona();
      await m.abrir(ana.token, { nombre: "Beto", apellido: "Condori" });
      const r = didit.ultima();
      // Ana mostró el documento de Beto y aceptó el permiso ya en el paso de la selfie. Él la sacó sin dejar rastro.
      Object.assign(r, { permiso: r.conexiones?.[0], detectada: null });
      didit.terminar(r, "Approved");
      await m.avisar(r);
      expect((await m.volvio(ana.token, r.id)).cuerpo).toMatchObject({ estado: "volver", falta: "comparar" });
      expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
    });

    it("con una conexión que cambia sola de dirección no queda en un círculo: desde la segunda se le dice también que pruebe con otra", async () => {
      const m = montar();
      const ana = await m.persona();
      const unaMas = async () => {
        expect((await m.abrir(ana.token, { deNuevo: true })).cuerpo.estado).toBe("esperando");
        const r = didit.ultima();
        // Lo hizo en el mismo aparato, y la operadora la sacó por otra dirección.
        r.conexiones = [otraIp()];
        didit.terminar(r, "Approved");
        await m.avisar(r);
        await todoBorrado(m);
        return (await m.volvio(ana.token, r.id)).cuerpo;
      };
      expect(await unaMas()).toMatchObject({ estado: "volver", falta: "conexion", texto: TEXTO_OTRA_CONEXION });
      pasa(DIA + MIN);
      await m.suena();
      expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "otra-conexion", texto: TEXTO_OTRO_LUGAR });
      // Volver todavía puede arreglarlo, si esta vez las fotos fueron en otro aparato.
      expect(await unaMas()).toMatchObject({ estado: "volver", falta: "conexion", texto: TEXTO_OTRA_VEZ });
      pasa(DIA + MIN);
      await m.suena();
      expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "otra-conexion", texto: TEXTO_SIN_COMPARAR });
      // Y ninguna de las dos le contó entre sus intentos.
      expect((await m.estado(ana.token)).cuerpo).not.toHaveProperty("frenado");
    });

    it("si cerró la página de Didit antes de volver, le alcanza con entrar a Tinkazo, con o sin el aviso", async () => {
      for (const llega of ["mira", "vuelve sin el número"]) {
        const m = montar();
        const ana = await m.persona();
        await m.abrir(ana.token);
        didit.terminar(didit.ultima(), "Approved");
        await m.avisar(didit.ultima());
        await todoBorrado(m);
        pasa(5 * HORA);
        const r = llega === "mira" ? await m.estado(ana.token) : await m.volvio(ana.token, undefined);
        expect(r.cuerpo, llega).toMatchObject({ estado: "lista", nombre: "Ana María Rojas Quispe" });
      }
    });

    it("y si las fotos fueron en el celular, entrar ahí también alcanza, sin gastar vueltas por mirar desde la compu", async () => {
      const m = montar();
      const ana = await m.persona();
      await m.abrir(ana.token);
      const r = didit.ultima();
      r.conexiones = [...(r.conexiones ?? []), OTRO_LADO];
      didit.terminar(r, "Approved");
      await m.avisar(r);
      for (let i = 0; i < 2 * TOPES.conexiones; i++) expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "volver", falta: "conexion" });
      // Mirar muchas veces desde el mismo lugar se anota una sola vez.
      expect(lineas.filter((l) => l.includes('"resultado":"otra-conexion"'))).toHaveLength(1);
      expect((await m.estado(ana.token, { ip: OTRO_LADO })).cuerpo.estado).toBe("lista");
    });

    it("si vuelven los dos aparatos antes del resultado, en cualquier orden, queda confirmada", async () => {
      for (const primero of ["celular", "compu"]) {
        const m = montar();
        const ana = await m.persona();
        await m.abrir(ana.token, {}, { ip: V4 });
        const r = didit.ultima();
        r.conexiones = [V4, OTRO_LADO];
        r.estado = "In Progress";
        // La compu ya no sale por donde abrió.
        const vueltas = [OTRO_LADO, "181.115.9.9"];
        for (const ip of primero === "celular" ? vueltas : vueltas.reverse()) expect((await m.volvio(ana.token, r.id, { ip })).cuerpo.estado).toBe("esperando");
        didit.terminar(r, "Approved");
        await m.avisar(r);
        expect(m.intentos(), primero).toEqual([{ estado: "bien", motivo: null }]);
      }
    });
  });

  it("antes de empezar se le dice que haga todo en un aparato, y ya no cuando terminó", async () => {
    const m = montar();
    const ana = await m.persona();
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "nada", antes: TEXTO_ANTES });
    expect((await m.abrir(ana.token)).cuerpo).toMatchObject({ estado: "esperando", antes: TEXTO_ANTES });
    didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
    pasa(MIN);
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", antes: TEXTO_ANTES });
    expect((await confirmada(m, ana.token)).cuerpo).not.toHaveProperty("antes");
    // Borró su nombre: puede empezar otra vez.
    expect((await m.borrar(ana.token)).cuerpo).toMatchObject({ estado: "lista", antes: TEXTO_ANTES });
  });

  it("anular la segunda no se lleva lo que la persona ya tenía de la primera", async () => {
    const m = montar();
    const ana = await m.persona();
    await confirmada(m, ana.token);
    await m.borrar(ana.token);
    pasa(DIA);
    const { revision, cuerpo } = await confirmada(m, ana.token);
    expect(cuerpo.dia).toBe("2026-12-25");
    expect((await m.anular(revision)).cuerpo).toEqual({ anulada: true });
    expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "lista", dia: "2026-12-24", nombre: null, mostrar: null });
    expect(m.guardado()).not.toContain("Rojas");
    expect((await m.anular(revision)).cuerpo).toEqual({ anulada: false });
  });

  it("también se anula mientras se hace, y después de confirmada", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const { id } = didit.ultima();
    didit.ultima().estado = "In Progress";
    expect((await m.anular(id)).cuerpo).toEqual({ anulada: true });
    await todoBorrado(m);
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("nada");
    const { revision } = await confirmada(m, ana.token);
    expect(m.guardado()).not.toContain(revision);
    expect((await m.anular(revision)).cuerpo).toEqual({ anulada: true });
    expect((await m.estado(ana.token)).cuerpo.estado).toBe("nada");
    expect((await m.anular(revision)).cuerpo).toEqual({ anulada: false });
  });

  it("si vuelve antes de que se sepa el resultado, queda confirmada apenas se sabe, y volver dos veces es lo mismo", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    const r = didit.ultima();
    r.estado = "In Progress";
    expect((await m.volvio(ana.token, r.id.toUpperCase())).cuerpo.estado).toBe("esperando");
    didit.terminar(r, "Approved");
    await m.avisar(r);
    const lista = await m.estado(ana.token);
    expect(lista.cuerpo).toMatchObject({ estado: "lista", nombre: "Ana María Rojas Quispe" });
    expect((await m.volvio(ana.token, r.id)).cuerpo).toEqual(lista.cuerpo);
  });

  it("si no vuelve en un día, el nombre se va. Y si no puede volver, empieza otra", async () => {
    const m = montar();
    const ana = await m.persona();
    for (const vuelta of [1, 2]) {
      await m.abrir(ana.token);
      didit.terminar(didit.ultima(), "Approved");
      didit.ultima().conexiones = [OTRO_LADO];
      pasa(MIN);
      await m.avisar(didit.ultima());
      await todoBorrado(m);
      if (vuelta === 1) {
        pasa(DIA);
        await m.suena();
        expect((await m.estado(ana.token)).cuerpo).toMatchObject({ estado: "no", motivo: "no-volviste", texto: { es: expect.any(String), en: expect.any(String) } });
        expect(m.guardado()).not.toContain("Rojas");
      }
    }
    const beto = await m.persona("b");
    await m.abrir(beto.token);
    didit.terminar(didit.ultima(), "Approved");
    didit.ultima().conexiones = [OTRO_LADO];
    pasa(MIN);
    await m.estado(beto.token);
    expect((await m.abrir(beto.token, { deNuevo: true })).cuerpo).toMatchObject({ estado: "esperando", enlace: expect.any(String) });
    expect((await m.cantidades())).toMatchObject({ abiertas: 1, porVolver: 1 });
  });

  it("a quien se le pide empezar de nuevo, lo puede hacer: la que espera no le cuenta como otra vez que salió bien ni como intento", async () => {
    // Ya se había confirmado una vez este mes, y borró su nombre.
    const m = montar();
    const ana = await m.persona();
    await confirmada(m, ana.token);
    await m.borrar(ana.token);
    const sinCoincidir = async () => {
      expect((await m.abrir(ana.token)).cuerpo.otra?.estado ?? "esperando").toBe("esperando");
      didit.ultima().conexiones = [OTRO_LADO];
      didit.terminar(didit.ultima(), "Approved");
      await m.avisar(didit.ultima());
      await todoBorrado(m);
      expect((await m.estado(ana.token)).cuerpo).not.toHaveProperty("frenado");
    };
    await sinCoincidir();
    expect((await m.abrir(ana.token, { deNuevo: true })).cuerpo.otra).toMatchObject({ estado: "esperando", enlace: expect.any(String) });
    // Y con dos intentos gastados.
    const beto = await m.persona("b");
    for (let i = 0; i < TOPES.personaMes - 1; i++) {
      await m.abrir(beto.token);
      didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
      await m.avisar(didit.ultima());
    }
    pasa(DIA);
    await m.abrir(beto.token);
    didit.ultima().conexiones = [OTRO_LADO];
    didit.terminar(didit.ultima(), "Approved");
    await m.avisar(didit.ultima());
    expect((await m.estado(beto.token)).cuerpo).toMatchObject({ estado: "volver" });
    expect((await m.abrir(beto.token, { deNuevo: true })).cuerpo).toMatchObject({ estado: "esperando" });
  });

  it("las que salieron bien y no pudo terminar no le gastan sus intentos del mes, hasta dos", async () => {
    const m = montar();
    const ana = await m.persona();
    const sinVolver = async (cierra: () => Promise<unknown>) => {
      expect((await m.abrir(ana.token, { deNuevo: true })).cuerpo.estado).toBe("esperando");
      didit.terminar(didit.ultima(), "Approved");
      didit.ultima().conexiones = [OTRO_LADO];
      pasa(MIN);
      await m.estado(ana.token);
      await todoBorrado(m);
      await cierra();
    };
    // Una vence sin que vuelva, y otra la deja ella para empezar de nuevo.
    await sinVolver(async () => {
      pasa(DIA);
      await m.suena();
    });
    await sinVolver(async () => undefined);
    const mal = async () => {
      expect((await m.abrir(ana.token, { deNuevo: true })).cuerpo.estado).toBe("esperando");
      didit.terminar(didit.ultima(), "Declined", "DOCUMENT_EXPIRED");
      pasa(MIN);
      await m.estado(ana.token);
      await todoBorrado(m);
      pasa(DIA);
      await m.suena();
    };
    for (let i = 0; i < TOPES.personaMes; i++) await mal();
    expect((await m.abrir(ana.token)).cuerpo).toMatchObject({ motivo: "freno", que: "mes" });
    // Los lugares de todos sí se gastaron.
    expect((await m.cantidades()).lugares.ocupados).toBe(5);
  });

  it("un número mal escrito es 400, y uno que no existe no dice nada", async () => {
    const m = montar();
    const ana = await m.persona();
    expect((await m.anular(undefined)).cuerpo).toEqual({ motivo: "forma", campo: "revision" });
    for (const x of [3, "", "../otra", "a".repeat(36)]) {
      expect((await m.volvio(ana.token, x)).cuerpo, String(x)).toEqual({ motivo: "forma", campo: "revision" });
      expect((await m.anular(x)).cuerpo, String(x)).toEqual({ motivo: "forma", campo: "revision" });
    }
    const nadie = "aaaaaaaa-0000-4000-8000-000000000999";
    expect((await m.volvio(ana.token, nadie)).cuerpo.estado).toBe("nada");
    expect((await m.anular(nadie)).cuerpo).toEqual({ anulada: false });
    expect(didit.pedidos).toEqual([]);
  });
});

describe("quién es", () => {
  it("sin sesión, con una inventada, cortada o de otro, no", async () => {
    const m = montar();
    const ana = await m.persona();
    for (const t of [null, "cualquier-cosa-que-no-es-una-sesion", `tk1.${"e".repeat(20)}.${"m".repeat(43)}`]) expect((await m.estado(t as string)).estado, String(t)).toBe(401);
    m.sql.exec("UPDATE personas SET sesion_desde = ? WHERE persona = ?", Date.now() + 1, ana.id);
    expect(await m.estado(ana.token)).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    expect((await m.mandar("/v1/identidad", { headers: { Origin: "https://example.org", Authorization: `Bearer ${ana.token}` } })).estado).toBe(403);
  });

  it("con la sesión del proveedor, en la red principal y solo con revisiones de verdad", async () => {
    didit = diditDeMentira({ ambiente: "live" });
    const m = montar(PRINCIPAL);
    const token = "t".repeat(40);
    expect((await m.estado(token)).estado).toBe(401);
    // El proveedor recuerda un minuto lo que contestó.
    pasa(2 * MIN);
    delProveedor.set(token, "usuario-ana");
    const G = Keypair.random().publicKey();
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, cuenta, estado, creada, actualizada) VALUES ('usuario-ana', 'admin', 'x', ?, 'lista', 1, 1)", G);
    await confirmada(m, token);
    await m.mostrar(token, "corto");
    expect((await m.de(G)).cuerpo).toEqual({ nombre: "Ana R.", desde: "2026-12-24" });
    // Un usuario del proveedor que se llama como una persona de la llave no entra por ella.
    delProveedor.set("u".repeat(40), `v1:${"a".repeat(64)}`);
    expect((await m.estado("u".repeat(40))).estado).toBe(502);
  });

  it("a quien le dieron el alta por su cuenta antes de entrar, su nombre sale igual en lo que sella", async () => {
    didit = diditDeMentira({ ambiente: "live" });
    const m = montar(PRINCIPAL);
    const token = "t".repeat(40), G = Keypair.random().publicKey();
    delProveedor.set(token, "usuario-ana");
    billeteras.set("usuario-ana", G);
    // Ganó un premio, o la admitieron a mano: el alta es de la cuenta y no la nombra a ella.
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, cuenta, estado, creada, actualizada) VALUES (?, 'admin', 'x', ?, 'lista', 1, 1)", `cuenta:${G}`, G);
    await confirmada(m, token);
    expect((await m.de(G)).cuerpo.nombre).toBeNull();
    await m.mostrar(token, "corto");
    olvidarNombres();
    expect((await m.de(G)).cuerpo.nombre).toBe("Ana R.");
    // Si otra persona nombra esa cuenta, no se elige a ciegas.
    m.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, creado, vence) VALUES ('usuario-beto', ?, 'x', 'x', 1, 1, 2)", G);
    olvidarNombres();
    expect((await m.de(G)).cuerpo.nombre).toBeNull();
    m.sql.exec("DELETE FROM derechos");
    // Al borrar el nombre no queda de quién era la cuenta.
    await m.borrar(token);
    expect(m.sql.exec("SELECT * FROM identidad_cuentas").toArray()).toEqual([]);
  });

  it("quien tiene las dos entradas unidas es una sola persona", async () => {
    const m = montar();
    const ana = await m.persona();
    await confirmada(m, ana.token);
    await m.mostrar(ana.token, "completo");
    const G = Keypair.random().publicKey();
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, cuenta, estado, creada, actualizada) VALUES ('usuario-ana', 'admin', 'x', ?, 'lista', 1, 1)", G);
    expect((await m.de(G)).cuerpo.nombre).toBeNull();
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('usuario-ana', ?, ?, 'correo', 1)", ana.id, G);
    expect((await m.de(G)).cuerpo.nombre).toBe("Ana María Rojas Quispe");
    await m.borrar(ana.token);
    expect((await m.de(G)).cuerpo.nombre).toBeNull();
  });

  it("por el correo, solo si el proveedor comprobó que es suyo: escribir el de otra persona no da su nombre", async () => {
    const m = montar();
    const huella = `c1:${"d".repeat(64)}`;
    const ana = await m.persona("a", huella);
    await confirmada(m, ana.token);
    await m.mostrar(ana.token, "completo");
    const G = Keypair.random().publicKey();
    m.sql.exec("INSERT INTO altas (usuario, motivo, ref, cuenta, estado, creada, actualizada) VALUES ('usuario-x', 'admin', 'x', ?, 'lista', 1, 1)", G);
    m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, 'usuario-x', ?, 1)", huella, G);
    expect((await m.de(G)).cuerpo.nombre).toBeNull();
    m.sql.exec("INSERT INTO correo_probado (usuario, probado, creado) VALUES ('usuario-x', 1, 1)");
    expect((await m.de(G)).cuerpo.nombre).toBe("Ana María Rojas Quispe");
    // Unido a otra persona, manda la unión.
    const beto = await m.persona("b");
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('usuario-x', ?, ?, 'a-mano', 1)", beto.id, G);
    expect((await m.de(G)).cuerpo.nombre).toBeNull();
  });
});

describe("el nombre para el comprobante", () => {
  it("contesta igual y con el mismo piso de tiempo para quien no tiene, quien no lo muestra y una cuenta que no existe", async () => {
    const m = montar();
    const ana = await m.persona();
    const cuenta = StrKey.encodeContract(Buffer.alloc(32, 9));
    const sinNombre = StrKey.encodeContract(Buffer.alloc(32, 10));
    m.deLlave(cuenta, ana.id);
    m.deLlave(sinNombre, (await m.persona("b")).id);
    await confirmada(m, ana.token);
    await m.mostrar(ana.token, "nada");
    const vistas = [];
    for (const c of [cuenta, sinNombre, Keypair.random().publicKey()]) {
      const empieza = performance.now();
      const r = await m.de(c);
      expect(performance.now() - empieza).toBeGreaterThan(190);
      vistas.push([r.estado, r.texto, [...r.cabeceras]]);
    }
    expect(vistas[1]).toEqual(vistas[0]);
    expect(vistas[2]).toEqual(vistas[0]);
    expect(vistas[0]?.[1]).toBe('{"nombre":null,"desde":null}');
  });

  it("de una persona bloqueada, o de una cuenta que nombran dos personas distintas, no sale ninguno", async () => {
    const m = montar();
    const [ana, beto] = [await m.persona("a"), await m.persona("b")];
    const cuenta = StrKey.encodeContract(Buffer.alloc(32, 11));
    m.deLlave(cuenta, ana.id);
    await confirmada(m, ana.token);
    await m.mostrar(ana.token, "completo");
    m.sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, creado, vence) VALUES (?, ?, 'x', 'x', 1, 1, 2)", beto.id, cuenta);
    expect((await m.de(cuenta)).cuerpo.nombre).toBeNull();
    m.sql.exec("DELETE FROM derechos");
    expect((await m.de(cuenta)).cuerpo.nombre).not.toBeNull();
    m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", ana.id);
    expect((await m.de(cuenta)).cuerpo.nombre).toBeNull();
  });

  it("lo recuerda un minuto por nodo, con freno por conexión, y una cuenta mal escrita es 400", async () => {
    const m = montar();
    const cuenta = Keypair.random().publicKey();
    const veces = vi.spyOn(m.objeto, "mostrarQuienEs");
    await m.pedir("GET", `/v1/identidad/de?cuenta=${cuenta}`, null);
    await m.pedir("GET", `/v1/identidad/de?cuenta=${cuenta}`, null);
    expect(veces).toHaveBeenCalledTimes(1);
    pasa(MIN + 1);
    await m.pedir("GET", `/v1/identidad/de?cuenta=${cuenta}`, null);
    expect(veces).toHaveBeenCalledTimes(2);
    expect((await m.pedir("GET", "/v1/identidad/de?cuenta=hola", null)).estado).toBe(400);
    const seguido = await Promise.all(Array.from({ length: 3001 }, () => m.pedir("GET", "/v1/identidad/de?cuenta=x", null, undefined, { ip: "190.2.2.2" })));
    expect(seguido.filter((r) => r.estado === 429)).toHaveLength(1);
  });
});

describe("para quien opera", () => {
  it("solo cantidades, y solo con la clave de administración", async () => {
    const m = montar();
    const [ana, beto] = [await m.persona("a"), await m.persona("b")];
    await confirmada(m, ana.token);
    await m.abrir(beto.token);
    expect(await m.cantidades()).toEqual({ abiertas: 1, porVolver: 0, bien: 1, no: {}, borradosPendientes: 0, borradoMasViejoHoras: null, lugares: { tope: 30, ocupados: 2, quedan: 28, abreEl: "2027-01-01" } });
    expect((await m.mandar("/v1/admin/identidad", { headers: { Authorization: "Bearer otra" } })).estado).toBe(401);
    expect((await m.mandar("/v1/admin/identidad", { method: "POST", headers: { Authorization: `Bearer ${ADMIN}` } })).estado).toBe(405);
  });
  it("saca el nombre de quien no puede hacerlo sola: bloqueada, sin su sesión o con todo apagado", async () => {
    for (const como of ["bloqueada", "apagado", "apagado y sin la clave de Didit"]) {
      const m = montar();
      const ana = await m.persona();
      const cuenta = StrKey.encodeContract(Buffer.alloc(32, 21));
      m.deLlave(cuenta, ana.id);
      await confirmada(m, ana.token);
      await m.mostrar(ana.token, "completo");
      if (como === "bloqueada") m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", ana.id);
      else Object.assign(m.env, { IDENTIDAD: "0", ...(como === "apagado" ? {} : { DIDIT_CLAVE: "" }) });
      expect((await m.borrar(ana.token)).estado, como).toBe(como === "bloqueada" ? 401 : 404);
      expect(m.guardado()).toContain("Rojas");
      expect(await m.olvidar(`cuenta=${cuenta}`), como).toMatchObject({ estado: 200, cuerpo: { habia: true } });
      expect(m.guardado()).not.toContain("Rojas");
      // Queda que salió bien y el día, y con `todo`, nada.
      expect(m.sql.exec("SELECT dia, nombre FROM identidad_personas").toArray()).toEqual([{ dia: "2026-12-24", nombre: null }]);
      expect((await m.olvidar(`persona=${ana.id}&todo=1`)).cuerpo).toEqual({ habia: true });
      expect(m.sql.exec("SELECT * FROM identidad_personas").toArray()).toEqual([]);
      expect((await m.olvidar(`persona=${ana.id}`)).cuerpo).toEqual({ habia: false });
    }
  });

  it("también cierra lo que esa persona tenía abierto, y sin la clave de Didit el borrado queda anotado", async () => {
    const m = montar();
    const ana = await m.persona();
    await m.abrir(ana.token);
    Object.assign(m.env, { IDENTIDAD: "0", DIDIT_CLAVE: "" });
    const pedidos = didit.pedidos.length;
    expect((await m.olvidar(`persona=${ana.id}`)).cuerpo).toEqual({ habia: true });
    expect(m.guardado()).not.toContain("Rojas");
    expect([m.pendientes(), didit.pedidos.length]).toEqual([1, pedidos]);
    m.env.DIDIT_CLAVE = CLAVE;
    pasa(MIN);
    await m.suena();
    await todoBorrado(m);
  });

  it("solo con su clave, y con una cuenta o una persona bien escrita", async () => {
    const m = montar();
    const G = Keypair.random().publicKey();
    expect((await m.olvidar(`cuenta=${G}`, "otra")).estado).toBe(401);
    expect(await m.olvidar(`cuenta=${G}`)).toMatchObject({ estado: 404, cuerpo: { motivo: "sin-persona" } });
    for (const mal of ["", "cuenta=hola", "persona=", `cuenta=${G}&persona=x`]) expect((await m.olvidar(mal)).estado, mal).toBe(400);
    // Apagado, sin la clave es una ruta que no existe.
    m.env.IDENTIDAD = "0";
    expect([(await m.olvidar(`cuenta=${G}`, "otra")).estado, (await m.cantidades()).motivo]).toEqual([404, (await m.mandar("/v1/admin/identidat")).cuerpo.motivo]);
  });

  it("el sitio puede pedir borrar: DELETE está entre los métodos que se aceptan desde otra dirección", async () => {
    const r = await montar().mandar("/v1/identidad", { method: "OPTIONS", headers: { Origin: SITIO } });
    expect([r.estado, r.cabeceras.get("Access-Control-Allow-Methods"), r.cabeceras.get("Access-Control-Allow-Origin")]).toEqual([204, "GET, POST, DELETE, OPTIONS", SITIO]);
  });
});
