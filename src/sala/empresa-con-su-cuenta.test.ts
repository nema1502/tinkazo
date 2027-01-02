/**
 * Una empresa que entra con su cuenta de Tinkazo: activa su campaña con premio en mano, la cierra con una de sus cuentas, la sigue en otra
 * compu, y el portero trae el sello si la página no llegó a avisar. Con la sala entera y un portero de mentira.
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selloDeLaRed } from "../../workers/sala/src/cadena";
import { listaDeLaSala } from "../../workers/sala/src/campana";
import { textoDelCorreoDeToma } from "../../workers/sala/src/correo";
import { listHash } from "../protocol/canonical";
import { HORA_SIN_EL_PRECIO_DE_ANTES, type MundoDeActivar, PERSONAS_PRENDIDAS, SECRETO_DE_SALA, montarMundoDeActivar } from "./activar-mundo";
import { comprobanteDePrueba } from "./comprobante-de-prueba";
import { firmarParaLaPrueba } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));
const red = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", async (original) => ({ ...(await original<object>()), leerSorteoEnLaRed: async () => red.valor }));

const AHORA = HORA_SIN_EL_PRECIO_DE_ANTES;
const HORA = 3_600_000;
const EVENTO = "cafe-central-ab12";
const contrato = (n: number): string => StrKey.encodeContract(Buffer.alloc(32, n));
const ANA = `v1:${"a".repeat(64)}`;
const BETO = `v1:${"b".repeat(64)}`;
const [DE_ANA, OTRA_DE_ANA, DE_BETO] = [contrato(1), contrato(2), contrato(3)];
const SESION_DE_ANA = "tk1.ana.firma";
const SESION_DE_BETO = "tk1.beto.firma";
const CORREO = "ana@example.org";
const SORTEO = "123456789";
/** Una ronda de drand que sale muy después de la prueba, y una que ya salió. */
const RONDA = 60_000_000;
const RONDA_PASADA = 1_000;

let m: MundoDeActivar;
let correos: { to?: unknown }[];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  red.valor = null;
  await armar();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function armar(extra: Record<string, string> = {}): Promise<void> {
  m = await montarMundoDeActivar(
    { ...PERSONAS_PRENDIDAS, EMPRESA_PROPIA: "1", TUS_CAMPANAS: "1", CORREO_GANADORAS: "1", CORREO_DE: "hola@tinkazo.app", CORREO_TOMA: "1", ...extra },
    { hora: AHORA },
  );
  correos = [];
  m.mundo.env.CORREO = { send: async (c: { to?: unknown }) => (correos.push(c), { messageId: "m0" }) };
  const e = m.portero.empresa;
  e.sesiones.set(SESION_DE_ANA, ANA).set(SESION_DE_BETO, BETO);
  e.personas.set(ANA, { cuentas: [DE_ANA], antes: [], correo: CORREO }).set(BETO, { cuentas: [DE_BETO], antes: [], correo: "beto@example.org" });
  e.piloto.add(ANA).add(BETO);
}

const campana = (cambios: Record<string, unknown> = {}): Record<string, unknown> =>
  m.campana({
    evento: EVENTO,
    identidad: "persona",
    aforo: 250,
    premio_en_mano: { es: "Bs 100", en: "Bs 100" },
    premios: ["0", "0"],
    organizadora: null,
    cierra_ms: AHORA + HORA,
    sorteo_ms: AHORA + 2 * HORA,
    ...cambios,
  });
const activar = (cambios: Record<string, unknown> = {}, mas: Record<string, unknown> = {}): Promise<Response> =>
  m.activar({ texto: JSON.stringify(campana(cambios)), sesion: SESION_DE_ANA, correo: CORREO, ...mas });
const cuerpo = async (r: Response): Promise<Record<string, unknown>> => (await r.json()) as Record<string, unknown>;

interface Sala {
  id: string;
  token: string;
}
async function crear(firmada: unknown): Promise<Sala & { propia?: boolean }> {
  const r = await m.mundo.pedir("/v1/campana", { cuerpo: firmada });
  expect(r.status).toBe(201);
  return (await r.json()) as Sala & { propia?: boolean };
}
const sql = (s: Sala) => ((consulta: string, ...x: never[]) => m.mundo.ejecutar(`sala:${s.id}`, consulta, ...x)) as never;
const fase = (s: Sala, cual: string, mas: Record<string, unknown> = {}): Promise<Response> =>
  m.mundo.pedir(`/v1/sala/${s.id}/campana/fase`, { metodo: "PUT", cuerpo: { fase: cual, ...mas }, cabeceras: { Authorization: `Bearer ${s.token}` } });
const enFase = (s: Sala): unknown => m.mundo.ejecutar(`sala:${s.id}`, "SELECT v FROM sala WHERE k = 'fase'")[0]?.v;
const delPortero = (ruta: string, x: unknown, secreto: string | null = SECRETO_DE_SALA): Promise<Response> =>
  m.mundo.pedir(`/v1/campana/${ruta}`, { cuerpo: x, cabeceras: secreto === null ? {} : { "x-sala-secreto": secreto } });

/** Activada, con su sala abierta, tres personas y la lista cerrada. */
async function cerrada(): Promise<Sala> {
  const r = await activar();
  expect(r.status).toBe(200);
  const s = await crear(await cuerpo(r));
  expect(s.propia).toBe(true);
  expect((await fase(s, "abierta")).status).toBe(204);
  for (let n = 1; n <= 3; n++) m.mundo.ejecutar(`sala:${s.id}`, "INSERT INTO equipos (cuenta, d, estado, v, llave) VALUES (?, 'x', 'aceptado', ?, ?)", `p1:${String(n).repeat(26)}`, n, `l${n}`);
  expect((await fase(s, "cerrada")).status).toBe(204);
  await m.mundo.esperarSegundoPlano();
  return s;
}
const huella = (s: Sala): string => Buffer.from(listHash(listaDeLaSala(sql(s)))).toString("hex");
const enLaRed = (s: Sala, organizador: string, mas: Record<string, unknown> = {}): void => {
  red.valor = { sello: { listHash: huella(s), count: 3, numWinners: 2, sorteado: false, organizador, ronda: RONDA, ...mas }, ganadores: null };
};

describe("activar", () => {
  it("pide el permiso al portero, no mira ningún pago y el texto no dice de quién es", async () => {
    const r = await activar();
    expect(r.status).toBe(200);
    const firmada = await cuerpo(r);
    expect(firmada).toMatchObject({ evento: EVENTO, organizadora: null });
    expect(m.horizon.paginasPedidas).toBe(0);
    expect(m.mundo.proveedor.llamadas).toEqual({});
    expect(m.portero.empresa.permisos.get(EVENTO)).toEqual({ persona: ANA, sorteo: AHORA + 2 * HORA, premios: 2 });
    expect(m.portero.empresa.llamadas.every((l) => l.secreto === SECRETO_DE_SALA)).toBe(true);
    const s = await crear(firmada);
    const publico = await (await m.mundo.pedir(`/v1/sala/${s.id}/campana`)).text();
    const estado = await (await m.mundo.pedir(`/v1/sala/${s.id}/campana/estado`)).text();
    for (const nada of ["v1:", CORREO, DE_ANA]) expect(JSON.stringify(firmada) + publico + estado + JSON.stringify(s)).not.toContain(nada);
  });

  it("con premios en dólares manda al camino de siempre, y un texto que nombra una cuenta no vale", async () => {
    const dolares = { premio_en_mano: undefined, premios: ["500000000"] };
    const r = await activar(dolares);
    expect([r.status, await cuerpo(r)]).toEqual([409, { error: "en-mano", campo: "premio_en_mano" }]);
    const conCuenta = await activar({ organizadora: Keypair.random().publicKey() });
    expect([conCuenta.status, await cuerpo(conCuenta)]).toEqual([400, { error: "forma", campo: "organizadora" }]);
    expect(m.portero.empresa.llamadas).toEqual([]);
  });

  it.each([
    ["una sesión que no conoce", () => undefined, { sesion: "tk1.nadie.firma" }, 401, "sesion"],
    ["quien no puede abrir", () => m.portero.empresa.piloto.clear(), {}, 402, "sin-derecho"],
    ["un evento de otra persona", () => m.portero.empresa.permisos.set(EVENTO, { persona: BETO, sorteo: 1, premios: 1 }), {}, 409, "evento-usado"],
    ["en pausa", () => (m.portero.empresa.modo = "pausa"), {}, 503, "empresa-apagada"],
    ["un portero de antes", () => (m.portero.empresa.modo = "viejo"), {}, 502, "red"],
    ["un portero que no contesta", () => (m.portero.empresa.modo = "calla"), {}, 502, "red"],
  ])("%s no recibe ninguna firma", async (_nombre, preparar, mas, estado, error) => {
    preparar();
    const r = await activar({}, mas);
    const c = await cuerpo(r);
    expect([r.status, c.error]).toEqual([estado, error]);
    expect(c.firma).toBeUndefined();
  });

  it("apagado, una sesión de Tinkazo se rechaza como hoy, sin preguntarle nada al portero", async () => {
    await armar({ EMPRESA_PROPIA: "0" });
    const r = await activar({ organizadora: Keypair.random().publicKey() });
    expect([r.status, (await cuerpo(r)).error]).toEqual([401, "sesion"]);
    expect(m.portero.empresa.llamadas).toEqual([]);
    expect((await delPortero("como-quedo", { evento: EVENTO })).status).toBe(404);
  });

  it("se pasa a otro viernes con el mismo evento mientras no tuvo sala, y después ya no", async () => {
    expect((await activar()).status).toBe(200);
    const semana = 7 * 24 * HORA;
    vi.setSystemTime(AHORA + 5 * 24 * HORA);
    const otroDia = { abre_ms: AHORA + semana, cierra_ms: AHORA + semana + HORA, sorteo_ms: AHORA + semana + 2 * HORA };
    const r = await activar(otroDia);
    expect(r.status).toBe(200);
    expect(m.portero.empresa.permisos.get(EVENTO)?.sorteo).toBe(AHORA + semana + 2 * HORA);
    await crear(await cuerpo(r));
    const tercero = await activar({ abre_ms: AHORA + 2 * semana - 24 * 2 * HORA, cierra_ms: AHORA + semana + 3 * 24 * HORA, sorteo_ms: AHORA + semana + 3 * 24 * HORA + HORA });
    expect([tercero.status, (await cuerpo(tercero)).error]).toEqual([409, "evento-usado"]);
  });
});

describe("cerrar la lista", () => {
  it("vale con una cuenta suya y no con la de otra persona", async () => {
    const s = await cerrada();
    enLaRed(s, DE_BETO);
    const no = await fase(s, "sellada", { sorteo: SORTEO });
    expect([no.status, await cuerpo(no)]).toEqual([409, { error: "organizador-distinto" }]);
    enLaRed(s, DE_ANA);
    expect((await fase(s, "sellada", { sorteo: SORTEO })).status).toBe(204);
    expect(enFase(s)).toBe("sellada");
  });

  it("vale con un aparato preparado después de cerrar: se le pregunta al portero", async () => {
    const s = await cerrada();
    m.portero.empresa.personas.set(ANA, { cuentas: [DE_ANA, OTRA_DE_ANA], antes: [], correo: CORREO });
    enLaRed(s, OTRA_DE_ANA);
    expect((await fase(s, "sellada", { sorteo: SORTEO })).status).toBe(204);
  });

  it("si el portero no contesta justo ahí no lo rechaza: se prueba de nuevo y entra", async () => {
    const s = await cerrada();
    m.portero.empresa.personas.set(ANA, { cuentas: [OTRA_DE_ANA], antes: [], correo: CORREO });
    m.portero.empresa.modo = "calla";
    enLaRed(s, OTRA_DE_ANA);
    const r = await fase(s, "sellada", { sorteo: SORTEO });
    expect([r.status, await cuerpo(r)]).toEqual([502, { error: "red" }]);
    expect(enFase(s)).toBe("cerrada");
    m.portero.empresa.modo = "ok";
    expect((await fase(s, "sellada", { sorteo: SORTEO })).status).toBe(204);
  });

  it("por la página, una ronda que ya salió se rechaza como siempre", async () => {
    const s = await cerrada();
    enLaRed(s, DE_ANA, { ronda: RONDA_PASADA });
    const r = await fase(s, "sellada", { sorteo: SORTEO });
    expect([r.status, await cuerpo(r)]).toEqual([409, { error: "ronda-pasada" }]);
  });
});

describe("el portero trae el sello", () => {
  it("si la página nunca avisó, también con la ronda ya salida, y el segundo que llega recibe ya", async () => {
    const s = await cerrada();
    const pantalla = m.mundo.agregarSocket(s.id, true);
    enLaRed(s, DE_ANA, { ronda: RONDA_PASADA, sorteado: true });
    const r = await delPortero("sello", { evento: EVENTO, sorteo: SORTEO });
    expect([r.status, await cuerpo(r)]).toEqual([200, { que: "sellada" }]);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(enFase(s)).toBe("sellada");
    expect(pantalla.mensajes.map((x) => JSON.parse(x) as unknown)).toContainEqual({ t: "fase", fase: "sellada" });
    expect(await cuerpo(await m.mundo.pedir(`/v1/sala/${s.id}/campana/estado`))).toMatchObject({ fase: "sellada", sorteo: SORTEO });
    expect(await cuerpo(await delPortero("sello", { evento: EVENTO, sorteo: SORTEO }))).toEqual({ que: "ya" });
    expect((await fase(s, "sellada", { sorteo: SORTEO })).status).toBe(204);
    expect(await cuerpo(await delPortero("como-quedo", { evento: EVENTO }))).toEqual({ quedo: "sellado" });
  });

  it("el de otra lista o de otra persona no coincide y no se guarda", async () => {
    const s = await cerrada();
    enLaRed(s, DE_ANA, { listHash: "0".repeat(64) });
    expect(await cuerpo(await delPortero("sello", { evento: EVENTO, sorteo: SORTEO }))).toEqual({ que: "no-coincide" });
    enLaRed(s, DE_BETO);
    expect(await cuerpo(await delPortero("sello", { evento: EVENTO, sorteo: SORTEO }))).toEqual({ que: "no-coincide" });
    expect(enFase(s)).toBe("cerrada");
    expect(await cuerpo(await delPortero("sello", { evento: "otro-evento-cd34", sorteo: SORTEO }))).toEqual({ que: "sin-sala" });
  });

  it("si la red todavía no lo muestra, contesta que lo traiga de nuevo", async () => {
    await cerrada();
    for (const valor of ["red", { sello: null, ganadores: null }]) {
      red.valor = valor;
      expect((await delPortero("sello", { evento: EVENTO, sorteo: SORTEO })).status).toBe(502);
    }
  });

  it("cómo quedó: abierta, cerrada con su huella, sellada también al otro día, y sin sala", async () => {
    expect(await cuerpo(await delPortero("como-quedo", { evento: EVENTO }))).toEqual({ quedo: "sin-sala" });
    const s = await cerrada();
    expect(await cuerpo(await delPortero("como-quedo", { evento: EVENTO }))).toEqual({ quedo: "abierto", lista: huella(s), premios: 2 });
    vi.setSystemTime(AHORA + 91_000);
    await fase(s, "abierta", { cierraMs: AHORA + 2 * HORA });
    expect(await cuerpo(await delPortero("como-quedo", { evento: EVENTO }))).toEqual({ quedo: "abierto" });
    await fase(s, "cerrada");
    enLaRed(s, DE_ANA);
    await delPortero("sello", { evento: EVENTO, sorteo: SORTEO });
    await m.mundo.pedir(`/v1/sala/${s.id}`, { metodo: "DELETE", cabeceras: { Authorization: `Bearer ${s.token}` } });
    vi.setSystemTime(AHORA + 26 * HORA);
    expect(await cuerpo(await delPortero("como-quedo", { evento: EVENTO }))).toEqual({ quedo: "sellado" });
  });

  it("mientras el sello puede estar en camino la lista no se vuelve a abrir, y sin esa pregunta sí", async () => {
    const s = await cerrada();
    const reabrir = async (): Promise<number> => (await fase(s, "abierta", { cierraMs: AHORA + 2 * HORA })).status;
    const sacar = (n: number): Promise<Response> => m.mundo.pedir(`/v1/sala/${s.id}/campana/quitar`, { cuerpo: { n, motivo: "pidio" }, cabeceras: { Authorization: `Bearer ${s.token}` } });
    const van = (): number => m.mundo.ejecutar(`sala:${s.id}`, "SELECT n FROM equipos").length;
    await delPortero("como-quedo", { evento: EVENTO });
    // El motivo es suyo: la pantalla no dice que se cayó internet.
    const no = await fase(s, "abierta", { cierraMs: AHORA + 2 * HORA });
    expect([no.status, await cuerpo(no)]).toEqual([409, { error: "sellandose" }]);
    expect(enFase(s)).toBe("cerrada");
    // Tampoco sale nadie: la sala rechazaría para siempre el sello que ya se pagó con esa persona adentro.
    const { n, cuenta } = m.mundo.ejecutar(`sala:${s.id}`, "SELECT n, cuenta FROM equipos")[0] as { n: number; cuenta: string };
    m.mundo.ejecutar(`sala:${s.id}`, "INSERT INTO personas (persona, cuenta) VALUES ('h1', ?)", cuenta);
    const saca = await sacar(n);
    expect([saca.status, await cuerpo(saca), van()]).toEqual([409, { error: "sellandose" }, 3]);
    vi.setSystemTime(AHORA + 91_000);
    expect([(await sacar(n)).status, van()]).toEqual([204, 2]);
    expect(await reabrir()).toBe(204);
    await fase(s, "cerrada");
    expect(await reabrir()).toBe(204);
  });

  it("si igual se abrió, el sello no se da por perdido: entra al cerrarla otra vez con la misma gente", async () => {
    const s = await cerrada();
    enLaRed(s, DE_ANA, { ronda: RONDA_PASADA });
    await fase(s, "abierta", { cierraMs: AHORA + 2 * HORA });
    expect(await cuerpo(await delPortero("sello", { evento: EVENTO, sorteo: SORTEO }))).toEqual({ que: "abierta" });
    expect(enFase(s)).toBe("abierta");
    await fase(s, "cerrada");
    expect(await cuerpo(await delPortero("sello", { evento: EVENTO, sorteo: SORTEO }))).toEqual({ que: "sellada" });
  });

  it("el panel pregunta si se pagaría cerrar, y solo contesta a quien trae el token de la sala", async () => {
    const s = await cerrada();
    const puede = (token: string): Promise<Response> => m.mundo.pedir(`/v1/sala/${s.id}/campana/puede-cerrar`, { cabeceras: { Authorization: `Bearer ${token}` } });
    expect(await cuerpo(await puede(s.token))).toEqual({ puede: true });
    m.portero.empresa.noPaga = "bolsa";
    expect(await cuerpo(await puede(s.token))).toEqual({ puede: false, razon: "bolsa" });
    expect((await puede("x".repeat(22))).status).toBe(403);
    m.portero.empresa.modo = "calla";
    expect((await puede(s.token)).status).toBe(502);
  });

  it("el comprobante puede preguntar qué empresa la cerró, y solo de las que se cerraron así", async () => {
    const deQuien = (sorteo: string, red2 = "mainnet"): Promise<Response> => m.mundo.pedir(`/v1/campana/de-quien?red=${red2}&sorteo=${sorteo}`);
    const s = await cerrada();
    expect((await deQuien(SORTEO)).status).toBe(404);
    enLaRed(s, DE_ANA);
    await delPortero("sello", { evento: EVENTO, sorteo: SORTEO });
    const r = await deQuien(SORTEO);
    expect([r.status, await cuerpo(r)]).toEqual([200, { empresa: "Casa Andina" }]);
    expect((await deQuien("1")).status).toBe(404);
    expect((await deQuien(SORTEO, "testnet")).status).toBe(404);
    expect((await deQuien("uno")).status).toBe(400);
    vi.setSystemTime(AHORA + 40 * 24 * HORA);
    expect((await deQuien(SORTEO)).status).toBe(404);
  });

  it("pide el secreto, y solo lee lo que tiene forma", async () => {
    for (const ruta of ["como-quedo", "sello"]) {
      expect((await delPortero(ruta, { evento: EVENTO, sorteo: SORTEO }, null)).status).toBe(401);
      expect((await delPortero(ruta, { evento: EVENTO, sorteo: SORTEO }, "x".repeat(40))).status).toBe(401);
      expect((await delPortero(ruta, { evento: "MAL" })).status).toBe(400);
    }
    expect((await delPortero("sello", { evento: EVENTO, sorteo: "x" })).status).toBe(400);
  });
});

describe("desde otra compu", () => {
  const listar = async (sesion: string): Promise<Record<string, unknown>[]> => (await cuerpo(await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion } }))).campanas as Record<string, unknown>[];
  const tomar = (sesion: string): Promise<Response> => m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion, evento: EVENTO } });

  it("la misma persona la ve, la toma y le llega el aviso a su correo comprobado", async () => {
    const s = await crear(await cuerpo(await activar()));
    expect(await listar(SESION_DE_ANA)).toMatchObject([{ evento: EVENTO, estado: "viva" }]);
    const r = await tomar(SESION_DE_ANA);
    expect(r.status).toBe(200);
    expect(await cuerpo(r)).toMatchObject({ estado: "viva", id: s.id });
    await m.mundo.esperarSegundoPlano();
    expect(correos.map((c) => c.to)).toEqual([CORREO]);
    expect((await fase(s, "abierta")).status).toBe(403);
  });

  it("se apagó el aparato que selló: la misma persona la toma ya sellada, y el sorteo sigue siendo el mismo", async () => {
    const s = await cerrada();
    enLaRed(s, DE_ANA);
    expect(await cuerpo(await delPortero("sello", { evento: EVENTO, sorteo: SORTEO }))).toEqual({ que: "sellada" });
    expect((await tomar(SESION_DE_BETO)).status).toBe(404);
    const r = await tomar(SESION_DE_ANA);
    expect(r.status).toBe(200);
    const tomada = (await cuerpo(r)) as { fase: string; id: string; token: string };
    expect(tomada).toMatchObject({ estado: "viva", fase: "sellada", id: s.id });
    const estado = await cuerpo(await m.mundo.pedir(`/v1/sala/${s.id}/campana/estado`, { cabeceras: { Authorization: `Bearer ${tomada.token}` } }));
    expect(estado).toMatchObject({ fase: "sellada", sorteo: SORTEO, tuya: true, total: 3 });
    // El resultado lo publica quien la tiene ahora, y el aparato de antes ya no.
    red.valor = { sello: (red.valor as { sello: object }).sello, ganadores: [0, 2] };
    const publicar = (token: string): Promise<Response> =>
      m.mundo.pedir(`/v1/sala/${s.id}/campana/resultado`, { metodo: "PUT", cuerpo: { sorteo: SORTEO, comprobante: comprobanteDePrueba(SORTEO, { net: "mainnet" }) }, cabeceras: { Authorization: `Bearer ${token}` } });
    expect((await publicar(s.token)).status).toBe(403);
    expect((await publicar(tomada.token)).status).toBe(204);
    expect(enFase(s)).toBe("sorteada");
  });

  it("el aviso va en el idioma en que usa el sitio", async () => {
    for (const idioma of ["en", "es"] as const) {
      await armar();
      await crear(await cuerpo(await activar({}, { idioma })));
      expect((await tomar(SESION_DE_ANA)).status).toBe(200);
      await m.mundo.esperarSegundoPlano();
      expect(correos).toHaveLength(1);
      expect(correos[0]).toMatchObject({ to: CORREO, subject: textoDelCorreoDeToma(idioma, { nombre: "", empresa: "Casa Andina", hora: "" }).asunto });
    }
  });

  it("otra persona ni la ve ni la toma, y una sesión inventada es 401", async () => {
    await crear(await cuerpo(await activar()));
    expect(await listar(SESION_DE_BETO)).toEqual([]);
    expect((await tomar(SESION_DE_BETO)).status).toBe(404);
    expect((await tomar("tk1.nadie.firma")).status).toBe(401);
    expect((await m.mundo.pedir("/v1/mis-campanas", { cuerpo: { sesion: "tk1.nadie.firma" } })).status).toBe(401);
  });

  it("un correo que no es el suyo no se guarda", async () => {
    await crear(await cuerpo(await activar({}, { correo: "otra@example.org" })));
    expect((await tomar(SESION_DE_ANA)).status).toBe(200);
    await m.mundo.esperarSegundoPlano();
    expect(correos).toEqual([]);
  });

  it("con una cuenta de antes unida ve las viejas y las nuevas, y la vieja se sigue con la de antes", async () => {
    const g = Keypair.random().publicKey();
    m.portero.empresa.personas.set(ANA, { cuentas: [DE_ANA], antes: [g], correo: CORREO });
    const vieja = m.campana({ evento: "sorteo-de-antes-1", organizadora: g, cierra_ms: AHORA + HORA, sorteo_ms: AHORA + 2 * HORA });
    await crear(firmarParaLaPrueba(m.mundo.llavePrivada, vieja));
    await crear(await cuerpo(await activar()));
    const lista = await listar(SESION_DE_ANA);
    expect(lista.map((c) => [c.evento, c.deAntes]).sort()).toEqual([[EVENTO, undefined], ["sorteo-de-antes-1", true]]);
    const r = await m.mundo.pedir("/v1/campana/recuperar", { cuerpo: { sesion: SESION_DE_ANA, evento: "sorteo-de-antes-1" } });
    expect([r.status, (await cuerpo(r)).error]).toEqual([409, "de-antes"]);
  });
});

describe("lo de quien gana", () => {
  it("Mis premios y la cuenta del premio contestan a una sesión de Tinkazo lo mismo que sin esto", async () => {
    const contestan = async (): Promise<unknown[]> => {
      const id = "AbCd1234";
      const pedidos = [
        m.mundo.pedir("/v1/mis-premios", { cuerpo: { sesion: SESION_DE_ANA } }),
        m.mundo.pedir(`/v1/sala/${id}/campana/cuenta`, { cuerpo: { sesion: SESION_DE_ANA, llave: "x".repeat(22), cuenta: Keypair.fromRawEd25519Seed(Buffer.alloc(32, 9)).publicKey() } }),
      ];
      const salen: unknown[] = [];
      for (const r of await Promise.all(pedidos)) salen.push([r.status, await r.text()]);
      return salen;
    };
    const con = await contestan();
    expect(m.portero.empresa.llamadas).toEqual([]);
    await armar({ EMPRESA_PROPIA: "0" });
    expect(con).toEqual(await contestan());
  });
});

describe("firmada a mano, sin nombrar a nadie", () => {
  it("es de la persona que la trae con su sesión, y sin sesión queda como siempre", async () => {
    const aMano = (evento: string) => firmarParaLaPrueba(m.mundo.llavePrivada, campana({ evento }));
    expect((await crear({ ...aMano("a-mano-1"), sesion: SESION_DE_ANA })).propia).toBe(true);
    expect(m.portero.empresa.permisos.get("a-mano-1")?.persona).toBe(ANA);
    expect((await crear(aMano("a-mano-2"))).propia).toBeUndefined();
    m.portero.empresa.piloto.clear();
    expect((await crear({ ...aMano("a-mano-3"), sesion: SESION_DE_ANA })).propia).toBeUndefined();
  });
});

describe("quién selló, leído del contrato", () => {
  it("acepta una cuenta de contrato bien escrita", () => {
    const base = { list_hash: new Uint8Array(32), count: 3, num_winners: 2, status: ["Sealed"], round: 30_000_000n };
    expect(selloDeLaRed({ ...base, organizer: DE_ANA }).organizador).toBe(DE_ANA);
    expect(selloDeLaRed({ ...base, organizer: `C${"A".repeat(55)}` }).organizador).toBeNull();
  });
});
