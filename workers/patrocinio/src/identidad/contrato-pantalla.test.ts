/**
 * El servicio y la pantalla de verificar la cuenta, juntos: el cliente del sitio (`src/confirmado/`) le pide al Worker entero, contra el Didit de
 * mentira, y se mira a qué pantalla va cada respuesta. Las pruebas de cada lado usan respuestas escritas a mano: esta cuida que no se separen.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as conexion } from "../../../../api/conexion.mjs";
import { PAGINA_DE_DIDIT, type Respuesta as Leida, type Visto } from "../../../../src/confirmado/estado";
import { type DeEsteAparato, pantallaDe } from "../../../../src/confirmado/pantalla";
import type { ParaAbrir } from "../../../../src/confirmado/pedidos";
import type { Quien } from "../../../../src/confirmado/servicio";
import { emitirSesion } from "../llave/sesion";
import { sqlDePrueba } from "../sqlite-prueba";
import { CLAVE, type DiditDeMentira, FLUJO, SECRETO_DEL_AVISO, diditDeMentira } from "./didit-prueba";
import { MOTIVOS, MOTIVO_DE_RIESGO, type Motivo } from "./motivos";
import { TEXTO_ANTES, TEXTO_DEL_FRENO, TEXTO_EN_PAUSA, TEXTO_NO_VOLVISTE, TEXTO_OTRA_CONEXION, TEXTO_SIN_COMPARAR } from "./textos";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
const { default: trabajador, Patrocinio } = await import("../index");
/** El cliente del sitio, como en una página recién abierta. */
const cliente = async () => ({ ...(await import("../../../../src/confirmado/servicio")), ...(await import("../../../../src/confirmado/pedidos")) });
let pantalla = await cliente();

const SITIO = "http://localhost:4173";
const PORTERO = "https://portero.example.org";
const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const SECRETO_DE_SESION = "s".repeat(32);
const SECRETO_DEL_VALE = "v".repeat(32);
const SORTEADORA = Keypair.random();
const LLAVE = {
  CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  CLAVE_DESPLEGADOR: Keypair.random().secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
  LLAVE: "1", LLAVE_PRUEBA: "1", GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid", LLAVE_RP_ID: "localhost", LLAVE_ORIGENES: SITIO, SESION_SECRETO: SECRETO_DE_SESION, PERSONA_SECRETO_V1: "p".repeat(32), CORREO_SECRETO_V1: "c".repeat(32),
};
const PRENDIDA = { RED: "testnet", ...LLAVE, IDENTIDAD: "1", IDENTIDAD_VALE_SECRETO: SECRETO_DEL_VALE, DIDIT_CLAVE: CLAVE, DIDIT_AVISO_SECRETO: SECRETO_DEL_AVISO, DIDIT_FLUJO: FLUJO };
const CASA = "190.129.1.2";

let didit: DiditDeMentira;
/** Desde dónde pide el navegador: la página, la dirección que ve el servicio y la que ve el sitio. */
const desde = { origen: SITIO, ip: CASA, ipv4: "" };

/** El servicio con sus tablas, y un navegador que le pide como la página: con su origen, y sin poder leer lo que no le dejan. */
function montar(cambio: Record<string, unknown> = {}) {
  const sql = sqlDePrueba();
  let alarma: number | null = null;
  const ctx = {
    storage: {
      sql: { exec: (q: string, ...a: unknown[]) => sql.exec(q, ...a) },
      transactionSync: <R>(fn: () => R): R => sql.transaccion(fn),
      getAlarm: async () => alarma,
      setAlarm: async (ms: number) => void (alarma = ms),
    },
  };
  const env: Record<string, unknown> = { ...PRENDIDA, ...cambio };
  const objeto = new Patrocinio(ctx as never, env as never);
  env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  vi.stubGlobal("fetch", async (u: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(u));
    if (url.host === "verification.didit.me") return didit.atender(url, init);
    if (url.origin === SITIO && url.pathname === "/api/conexion") return conexion(new Request(url, { headers: { "x-forwarded-for": desde.ipv4 } }));
    if (url.origin !== PORTERO) throw new Error(`sin-red-en-la-prueba ${url.host}`);
    const { mode, cache, credentials, referrerPolicy, ...pedido } = init, cabeceras = new Headers(init.headers);
    cabeceras.set("Origin", desde.origen);
    cabeceras.set("CF-Connecting-IP", desde.ip);
    const r = await trabajador.fetch(new Request(`http://127.0.0.1:8794${url.pathname}${url.search}`, { ...pedido, headers: cabeceras }), env as never, { waitUntil: (p: Promise<unknown>) => void p } as never);
    if (mode !== "no-cors" && ![desde.origen, "*"].includes(r.headers.get("Access-Control-Allow-Origin") ?? "")) throw new TypeError("Failed to fetch");
    return r;
  });
  return {
    env,
    async persona(letra = "a"): Promise<Quien> {
      const id = `v1:${letra.repeat(64)}`;
      sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, ?, ?, ?)", id, null, Date.now(), Date.now());
      const { sesion } = await emitirSesion(id, Date.now(), SECRETO_DE_SESION);
      return { persona: id, red: "mainnet", nombre: "Ana Rojas", token: async () => sesion };
    },
    async suena() {
      await objeto.alarm();
    },
  };
}

const ACA: DeEsteAparato = { volvio: true, fiesta: false, compu: false };
const visto = (r: Leida): Visto => {
  if (r.tipo !== "visto") throw new Error(`esperaba el estado, y contestó ${JSON.stringify(r)}`);
  return r.visto;
};
const va = (r: Leida, a: Partial<DeEsteAparato> = {}): string => pantallaDe(visto(r), { ...ACA, ...a });
const PEDIDO: ParaAbrir = { nombre: "Ana María", apellido: "Rojas Quispe", idioma: "es", vuelta: "/", texto: "verificar-2026-12-24" };
const abrir = (q: Quien, mas: Partial<ParaAbrir> = {}): Promise<Leida> => pantalla.abrir(q, { ...PEDIDO, ...mas });
const pasa = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** La persona hace la revisión, desde donde diga, y sale así. */
function termina(estado: string, conexion = desde.ip, ...riesgos: string[]): string {
  const r = didit.ultima();
  r.conexiones = [conexion];
  didit.terminar(r, estado, ...riesgos);
  return r.id;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 24, 15) });
  Object.assign(desde, { origen: SITIO, ip: CASA, ipv4: "" });
  didit = diditDeMentira();
  vi.stubEnv("VITE_PATROCINIO_URL_MAINNET", PORTERO);
  vi.stubEnv("IDENTIDAD_VALE_SECRETO", SECRETO_DEL_VALE);
  vi.stubGlobal("location", new URL(`${SITIO}/`));
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("lo que contesta el servicio, y la pantalla que sale", () => {
  it("de no tener nada a verla lista, elegir cómo se ve su nombre y borrarlo", async () => {
    const m = montar(), ana = await m.persona();
    const nada = await pantalla.estado(ana);
    expect(visto(nada)).toEqual({ estado: "nada", hay: true, abreEl: "2027-01-01", antes: TEXTO_ANTES, frenado: null });
    expect(va(nada)).toBe("que");

    const abierta = await abrir(ana);
    const suya = visto(abierta);
    expect(suya).toMatchObject({ estado: "esperando", vence: Date.now() + HORA });
    expect(new URL((suya.estado === "esperando" && suya.enlace) || "about:blank").host).toBe(PAGINA_DE_DIDIT);
    expect([va(abierta, { volvio: false }), va(abierta), va(abierta, { volvio: false, compu: true })]).toEqual(["mitad", "espera", "compuespera"]);

    const lista = await pantalla.volvio(ana, termina("Approved"));
    expect(visto(lista)).toMatchObject({ estado: "lista", dia: "2026-12-24", nombre: "Ana María Rojas Quispe", corto: "Ana R.", mostrar: null, otra: null });
    expect([va(lista), va(lista, { fiesta: true })]).toEqual(["momento", "mostrar"]);
    for (const como of ["completo", "corto", "nada"] as const) expect(visto(await pantalla.mostrar(ana, como))).toMatchObject({ mostrar: como });
    expect((await abrir(ana)).tipo).toBe("ya-esta");

    const sinNombre = await pantalla.borrar(ana, false);
    expect(visto(sinNombre)).toMatchObject({ estado: "lista", nombre: null, corto: null, mostrar: null });
    // Ya no hay qué mostrar: se vuelve a preguntar cómo está.
    expect((await pantalla.mostrar(ana, "corto")).tipo).toBe("ya-esta");
    // Con su nombre borrado puede empezar otra, y lo de antes sigue siendo suyo.
    expect(visto(await abrir(ana))).toMatchObject({ estado: "lista", nombre: null, otra: { estado: "esperando" } });
    expect(visto(await pantalla.borrar(ana, true))).toMatchObject({ estado: "nada" });
  });

  it("cada motivo del servicio tiene su pantalla, y ninguno cae en el de los que no se conocen", async () => {
    const esperan: Record<Motivo, string> = { menor: "menor", vencido: "vencido", "otro-nombre": "otronombre", cara: "cara", movida: "movida", "otro-documento": "otrodoc", "no-se-leyo": "noseleyo", abandono: "mitad", "no-volviste": "nofue", "otra-conexion": "nofue", "sin-comparar": "nofue" };
    expect(Object.keys(esperan).sort()).toEqual([...MOTIVOS].sort());
    const riesgos = Object.fromEntries(Object.entries(MOTIVO_DE_RIESGO).map(([riesgo, motivo]) => [motivo, riesgo]));
    for (const [motivo, riesgo] of Object.entries(riesgos)) {
      const m = montar(), ana = await m.persona();
      await abrir(ana);
      const r = await pantalla.volvio(ana, termina("Declined", CASA, riesgo));
      expect([motivo, visto(r)]).toEqual([motivo, expect.objectContaining({ estado: "no", motivo })]);
      expect(va(r), motivo).toBe(esperan[motivo as Motivo]);
    }
  });

  it("salió bien y falta un paso: dice cuál, con sus palabras. Si nadie vuelve, también", async () => {
    const m = montar(), ana = await m.persona();
    await abrir(ana);
    const id = termina("Approved", "181.5.5.5"), falta = await pantalla.volvio(ana, id);
    expect(visto(falta)).toMatchObject({ estado: "volver", falta: "conexion", texto: TEXTO_OTRA_CONEXION });
    expect(va(falta)).toBe("volver");
    // Entra desde donde sacó las fotos.
    desde.ip = "181.5.5.5";
    expect(visto(await pantalla.estado(ana))).toMatchObject({ estado: "lista" });

    const beto = await m.persona("b");
    await abrir(beto);
    didit.ultima().conexiones = [];
    didit.terminar(didit.ultima(), "Approved");
    expect(visto(await pantalla.estado(beto))).toMatchObject({ estado: "volver", falta: "comparar", texto: TEXTO_SIN_COMPARAR });
    // Empezar de nuevo desde ahí abre otra.
    expect(visto(await abrir(beto, { deNuevo: true }))).toMatchObject({ estado: "esperando" });

    const nora = await m.persona("d");
    await abrir(nora);
    termina("Approved");
    pasa(HORA);
    await m.suena();
    pasa(2 * DIA);
    await m.suena();
    const no = await pantalla.estado(nora);
    expect(visto(no)).toMatchObject({ estado: "no", motivo: "no-volviste", texto: TEXTO_NO_VOLVISTE });
    expect(va(no)).toBe("nofue");
  });

  it("con el vale del sitio, quien sale por IPv6 queda verificada aunque Didit la haya visto por IPv4. Sin él, no", async () => {
    for (const [ipv4, estado] of [[CASA, "lista"], ["2800:cd0::1", "volver"]] as const) {
      const m = montar(), ana = await m.persona();
      Object.assign(desde, { ip: "2800:cd0:1:2::3", ipv4 });
      await abrir(ana);
      expect(visto(await pantalla.volvio(ana, termina("Approved", CASA))).estado, ipv4).toBe(estado);
    }
  });

  it("la que abrió otra cuenta se dice, y se anula sin sesión", async () => {
    const m = montar(), [ana, beto] = [await m.persona("a"), await m.persona("b")];
    await abrir(ana);
    const id = termina("Approved");
    expect((await pantalla.volvio(beto, id)).tipo).toBe("otra-cuenta");
    expect((await pantalla.anular("mainnet", id)).tipo).toBe("anulada");
    expect(visto(await pantalla.estado(ana)).estado).toBe("nada");
  });
});

describe("cuando no se puede", () => {
  it("los topes llegan con su texto, antes de pedirle nada y también al abrir", async () => {
    const m = montar(), ana = await m.persona();
    for (let i = 0; i < 3; i++) {
      await abrir(ana);
      await pantalla.volvio(ana, termina("Declined", CASA, "LOW_FACE_MATCH_SIMILARITY"));
    }
    const freno = await abrir(ana);
    expect(freno).toMatchObject({ tipo: "freno", que: "mes", enlace: null, texto: { es: expect.stringContaining("1 de enero") } });
    expect(visto(await pantalla.estado(ana)).frenado).toMatchObject({ que: "mes", texto: { en: expect.stringContaining("January 1") } });

    // Los de un día, a quien la dejó vencer sin empezar.
    const beto = await m.persona("b");
    for (let i = 0; i < 2; i++) {
      await abrir(beto);
      didit.terminar(didit.ultima(), "Expired");
      await pantalla.volvio(beto, didit.ultima().id);
    }
    const hoy = await pantalla.estado(beto);
    expect(visto(hoy).frenado).toEqual({ que: "persona", texto: TEXTO_DEL_FRENO.persona });
    expect(va(hoy)).toBe("hoy");
  });

  it("sin lugares da la fecha, y con las aperturas en pausa no promete ninguna", async () => {
    const lleno = montar({ IDENTIDAD_TOPE_MES: "1" }), [ana, beto] = [await lleno.persona("a"), await lleno.persona("b")];
    const suya = visto(await abrir(ana));
    // Ya está en eso: su lugar no se le da a otra.
    didit.terminar(didit.ultima(), "In Progress");
    expect(await abrir(beto)).toEqual({ tipo: "lleno", abreEl: "2027-01-01", enlace: null });
    expect(va(await pantalla.estado(beto))).toBe("lleno");
    // Quien ya tenía una la sigue teniendo, con su enlace.
    expect(await abrir(ana, { nombre: "Anahí" })).toMatchObject({ enlace: suya.estado === "esperando" ? suya.enlace : "" });

    const pausa = montar({ IDENTIDAD_TOPE_MES: "0" }), nora = await pausa.persona();
    expect(await abrir(nora)).toEqual({ tipo: "freno", que: "pausado", texto: TEXTO_EN_PAUSA, enlace: null });
    expect(visto(await pantalla.estado(nora))).toMatchObject({ hay: false, abreEl: null });
  });

  it("el nombre que no sirve dice qué campo y por qué", async () => {
    const m = montar(), ana = await m.persona();
    for (const [apellido, que] of [["", "falta"], ["a".repeat(60), "largo"], ["ana@example.org", "correo"], ["Rojas 3", "simbolos"]] as const) expect(await abrir(ana, { apellido })).toEqual({ tipo: "nombre", campo: "apellido", que });
    expect(didit.pedidos).toEqual([]);
  });

  it("si Didit no dice cómo salió la que venció, se puede dar otra, y la pantalla la pide", async () => {
    const m = montar(), ana = await m.persona();
    await abrir(ana);
    pasa(HORA + MIN);
    didit.fallas.set("leer", 503);
    expect(await abrir(ana)).toEqual({ tipo: "fallo", puedeDeNuevo: true });
    expect(visto(await abrir(ana, { deNuevo: true }))).toMatchObject({ estado: "esperando", enlace: expect.any(String) });
    // Si lo que no contesta es abrir, no se promete nada.
    didit.fallas.set("abrir", 503);
    expect(await abrir(await m.persona("b"))).toEqual({ tipo: "fallo" });
  });

  it("sin una sesión que sirva pide entrar, y desde un origen que no atiende o con todo apagado se comporta como si no estuviera", async () => {
    const m = montar(), ana = await m.persona();
    expect((await pantalla.estado({ ...ana, token: async () => `tk1.${"x".repeat(20)}.${"y".repeat(20)}` })).tipo).toBe("sesion");
    // Una vista previa, contra la red principal: 403 origen. El sitio publicado, con la misma sesión inventada, sí es atendido.
    montar({ RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app_x", POLLAR_SECRETO: "sec_mainnet_prueba_inventada_0000000000", CUPON_SECRETO: "c".repeat(32) });
    desde.origen = "https://tinkazo-una-rama.vercel.app";
    for (const r of [await pantalla.estado(ana), await abrir(ana), await pantalla.volvio(ana, "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9"), await pantalla.borrar(ana, true), await pantalla.mostrar(ana, "nada")]) expect(r.tipo).toBe("apagado");
    desde.origen = "https://tinkazo.app";
    expect((await pantalla.estado(ana)).tipo).toBe("sesion");
    desde.origen = SITIO;
    montar({ IDENTIDAD: "0" });
    vi.resetModules();
    pantalla = await cliente();
    expect((await pantalla.estado(ana)).tipo).toBe("apagado");
  });
});
