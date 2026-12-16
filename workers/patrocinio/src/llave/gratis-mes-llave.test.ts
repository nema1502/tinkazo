/**
 * Los sorteos gratis de cada mes con la llave de quien organiza (`GRATIS_MES=1`): quien empezó con la llave los renueva con la
 * llave, quien empezó con el proveedor los sigue renovando por el suyo, y nunca los dos en el mismo mes. El mes es el mismo del
 * proveedor (el de Bolivia, con sus últimas 24 horas), el tope es uno solo entre los dos caminos, y cada renovación vence con su
 * mes. Las rutas se llaman en el objeto (`atenderLlaveEnElObjeto`) con la configuración de la red principal y el reloj de la
 * prueba, sin red.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { type RespuestaEstado, type RutaLlave, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { Altas, refDelMes } from "../altas";
import { type OpcionesDelMontaje, T0, montarAltas, tokenDe } from "../altas-prueba";
import { DIA_MS } from "../config";
import { Cupos } from "../cupos";
import { sqlDePrueba } from "../sqlite-prueba";
import { CAMINO_DEL_CORREO, vueltaDelConciliador } from "./conciliacion";
import { estadoDeLaLlave } from "./estado-llave";
import { diaUtc } from "./freno-de-grupo";
import { type PedidoLlave, atenderLlaveEnElObjeto } from "./index-llave";
import { Personas, huellaDeCorreo, personaDe } from "./personas";
import { regaloParaElSello } from "./regalo-del-mes";
import { emitirSesion } from "./sesion";
import { crearTablasDeLlave } from "./tablas-llave";

const DICIEMBRE = Date.parse("2026-12-01T04:00:00.000Z");
const ENERO = Date.parse("2027-01-01T04:00:00.000Z");
const FEBRERO = Date.parse("2027-02-01T04:00:00.000Z");
/** Cuando el servicio cambia de noviembre a diciembre y de diciembre a enero: 24 horas antes del fin del mes. */
const CAMBIO_A_DICIEMBRE = DICIEMBRE - DIA_MS + 1;
const CAMBIO_A_ENERO = ENERO - DIA_MS + 1;
const CLAVES = { sesion: "s".repeat(32), persona: "p".repeat(32), correo: "c".repeat(40) };
const MENSUAL = { GRATIS_MES: "1", BIENVENIDA_SORTEOS: "5" };
const IP = "10.1.1.1";

const huellaDe = (correo: string) => huellaDeCorreo(correo, CLAVES.correo);

/** El portero de la red principal con la llave prendida: las altas del proveedor y las rutas de la llave, en la misma base. */
function montar(env: Record<string, string> = MENSUAL, opciones: OpcionesDelMontaje = {}) {
  const m = montarAltas(env, { huellaDeCorreo: huellaDe, ...opciones });
  const tablas = crearTablasDeLlave(m.sql);
  const cfg = { ...m.cfg, llave: { ...m.cfg.llave, activa: true } };
  const anotado: Array<[string, Record<string, string | number> | undefined]> = [];
  const contexto = { sql: m.sql, tablas, cfg, reloj: m.hora, cupos: m.cupos, claves: CLAVES, registrar: (e: string, d?: Record<string, string | number>) => void anotado.push([e, d]) };
  const personas = new Personas(m.sql, m.cupos);
  const llamar = async (ruta: RutaLlave, sesion: string, ip = IP) => {
    const pedido = { ruta, pedido: ruta === "regalo" ? {} : null, sesion, anfitrion: "pm.tinkazo.app", ip } as PedidoLlave;
    const r = await atenderLlaveEnElObjeto(pedido, contexto);
    expect(problemaDeRespuesta(ruta, r.estado, r.cuerpo), `${ruta} ${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };
  /** Una persona que entra con su cuenta de Google y este correo; `sesion` da una sesión nueva (otro aparato, otro día). */
  const entra = async (sub: string, correo: string) => {
    const persona = await personaDe(`google:${sub}`, CLAVES.persona);
    personas.entrar({ persona, huella: await huellaDe(correo) }, m.hora());
    return { persona, sesion: async () => (await emitirSesion(persona, m.hora(), CLAVES.sesion)).sesion };
  };
  const pedir = async (p: { sesion: () => Promise<string> }, ip = IP) => llamar("regalo", await p.sesion(), ip);
  const estado = async (p: { sesion: () => Promise<string> }, ip = IP) => (await llamar("estado", await p.sesion(), ip)).cuerpo as unknown as RespuestaEstado;
  /** Una persona del proveedor con su billetera en la sesión y su ficha con este correo. */
  const delProveedor = (usuario: string, correo: string | null) => {
    const cuenta = Keypair.random().publicKey();
    m.pm.sesiones.set(tokenDe(usuario), { usuario, wallet: { publicKey: cuenta } });
    m.pm.billeteras.set(usuario, cuenta);
    m.pm.fichas.set(usuario, { email: correo });
    return { usuario, token: tokenDe(usuario), cuenta };
  };
  const irA = (ms: number) => void m.mover(ms - m.hora());
  const derechosDe = (usuario: string) =>
    m.sql
      .exec("SELECT ref, sorteos, vence, pagador, cuenta FROM derechos WHERE usuario = ? ORDER BY id", usuario)
      .toArray()
      .map((f) => ({ ref: String(f.ref), sorteos: Number(f.sorteos), vence: Number(f.vence), pagador: f.pagador, cuenta: f.cuenta }));
  return { m, cfg, personas, contexto, anotado, llamar, entra, pedir, estado, delProveedor, irA, derechosDe };
}

describe("los gratis de cada mes con la llave", () => {
  it("el primero vale 60 días; en diciembre, otros 5 que valen hasta el último instante del mes; y en enero, otros", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    expect(await e.estado(ana)).toMatchObject({ regalo: { estado: "disponible" }, gratisMes: { mes: "2026-11", faltaMs: CAMBIO_A_DICIEMBRE - 1 - T0 } });
    expect((await e.estado(ana)).regalo).not.toHaveProperty("renovacion");
    expect(await e.pedir(ana)).toEqual({ estado: 200, cuerpo: { dado: true, sorteos: 5, vence: T0 + 60 * DIA_MS } });
    expect((await e.estado(ana)).regalo).toEqual({ estado: "dado" });
    e.irA(DICIEMBRE);
    expect(await e.estado(ana)).toMatchObject({ regalo: { estado: "disponible", renovacion: true }, gratisMes: { mes: "2026-12" } });
    expect(await e.pedir(ana)).toEqual({ estado: 200, cuerpo: { dado: true, sorteos: 5, vence: ENERO - 1 } });
    expect(await e.estado(ana)).toMatchObject({ regalo: { estado: "dado" }, sorteos: { quedan: 10, venceProximo: ENERO - 1 } });
    expect(e.derechosDe(ana.persona)).toEqual([
      { ref: `llave-gratis:${ana.persona}`, sorteos: 5, vence: T0 + 60 * DIA_MS, pagador: "portero", cuenta: null },
      { ref: `mes:2026-12:${ana.persona}`, sorteos: 5, vence: ENERO - 1, pagador: "portero", cuenta: null },
    ]);
    expect(e.anotado.filter(([ev]) => ev === "llave-regalo").map(([, d]) => d?.resultado)).toEqual(["dado", "renovado"]);
    // Los de diciembre no pasan a enero, y en enero se piden otros.
    e.irA(ENERO);
    expect((await e.estado(ana)).sorteos.quedan).toBe(5);
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true, vence: FEBRERO - 1 } });
  });

  it("el mismo mes dos veces, o dos pedidos a la vez desde dos aparatos: uno solo", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.irA(DICIEMBRE + DIA_MS);
    const dos = await Promise.all([e.pedir(ana, "10.1.1.1"), e.pedir(ana, "10.2.2.2"), e.pedir(ana, "10.3.3.3")]);
    expect(dos.filter((r) => r.cuerpo.dado === true)).toHaveLength(1);
    expect(dos.filter((r) => r.cuerpo.motivo === "ya")).toHaveLength(2);
    expect(await e.pedir(ana)).toEqual({ estado: 200, cuerpo: { dado: false, motivo: "ya" } });
    expect(e.derechosDe(ana.persona)).toHaveLength(2);
  });

  it("el borde del mes lo dice el reloj del servicio: el último instante de diciembre, y el siguiente ya es enero", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.irA(DICIEMBRE);
    await e.pedir(ana);
    e.irA(CAMBIO_A_ENERO - 1);
    expect(await e.estado(ana)).toMatchObject({ regalo: { estado: "dado" }, gratisMes: { mes: "2026-12", faltaMs: 0 } });
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
    e.irA(CAMBIO_A_ENERO);
    expect(await e.estado(ana)).toMatchObject({ regalo: { estado: "disponible", renovacion: true }, gratisMes: { mes: "2027-01" } });
    // Pedido el último día de diciembre, es el de enero y vence con enero: nunca dura minutos.
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true, vence: FEBRERO - 1 } });
    e.irA(ENERO);
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
  });

  it("el primero y una renovación nunca son del mismo mes: quien lo recibe en diciembre renueva en enero", async () => {
    const e = montar();
    e.irA(DICIEMBRE);
    const ana = await e.entra("1", "ana@example.org");
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
    e.irA(CAMBIO_A_ENERO - 1);
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
    // Beto recibe el primero en las últimas 24 horas de diciembre: cuenta como el de enero, y renueva en febrero.
    e.irA(CAMBIO_A_ENERO);
    const beto = await e.entra("2", "beto@example.org");
    expect(await e.pedir(beto)).toMatchObject({ cuerpo: { dado: true, vence: CAMBIO_A_ENERO + 60 * DIA_MS } });
    e.irA(ENERO + DIA_MS);
    expect(await e.pedir(beto)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true, vence: FEBRERO - 1 } });
    e.irA(FEBRERO);
    expect(await e.pedir(beto)).toMatchObject({ cuerpo: { dado: true } });
  });

  it("con el gratis por mes apagado, todo como siempre: una sola vez y el estado sin nada nuevo", async () => {
    const e = montar({ GRATIS_MES: "0", BIENVENIDA_SORTEOS: "5" });
    const ana = await e.entra("1", "ana@example.org");
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
    e.irA(ENERO + DIA_MS);
    expect(await e.pedir(ana)).toEqual({ estado: 200, cuerpo: { dado: false, motivo: "ya" } });
    const cuerpo = await e.estado(ana);
    expect(cuerpo.regalo).toEqual({ estado: "dado" });
    expect(Object.keys(cuerpo).sort()).toEqual(["cupoMes", "llaves", "regalo", "sorteos", "topes"]);
  });

  it("son de la persona y no del aparato: con su llave marcada perdida y sin ninguna activa los pide igual, una vez por mes", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.m.sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES ('a', 'CA', ?, 'b', 'tinkazo.app', 'perdida', 1, ?, ?)",
      ana.persona,
      T0,
      T0,
    );
    e.irA(DICIEMBRE);
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
    // Prepara otro aparato: el mes ya está pedido.
    e.m.sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES ('c', 'CB', ?, 'd', 'tinkazo.app', 'alterada', 1, ?, ?)", ana.persona, T0, T0);
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
    // Una persona bloqueada no pide nada.
    e.irA(ENERO);
    const sesion = await ana.sesion();
    e.m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", ana.persona);
    expect((await e.llamar("regalo", sesion)).estado).toBe(401);
  });

  it("los del mes se gastan antes que uno que vence después, y uno devuelto después del cambio de mes vale un día más", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.irA(DICIEMBRE);
    // Uno que vence mucho después, dado antes que los del mes.
    e.m.cupos.otorgar({ usuario: ana.persona, cuenta: null, origen: "paquete", ref: "orden:1", sorteos: 3, dias: 365, pagador: "portero" }, e.m.hora());
    await e.pedir(ana);
    e.irA(ENERO - 60_000);
    const lim = { maxSellos: 20, maxSorteos: 40, topeGeneral: 1e12, reservaSorteo: 1_000_000, porSorteos: true };
    const r = e.m.cupos.reservar({ hash: "a1".repeat(32), cuenta: "CA", metodo: "seal", estimado: 1_000, vence: e.m.hora() + 60_000, titular: ana.persona, ganadores: 1 }, e.m.hora(), lim);
    expect(r).toMatchObject({ ok: true });
    const usados = () => Object.fromEntries(e.m.sql.exec("SELECT ref, usados FROM derechos WHERE usuario = ?", ana.persona).toArray().map((f) => [String(f.ref).split(":")[0], Number(f.usados)]));
    expect(usados()).toEqual({ "llave-gratis": 0, orden: 0, mes: 1 });
    // La red lo rechaza ya en enero: el sorteo no vuelve a uno vencido.
    e.irA(ENERO + 60_000);
    e.m.cupos.devolver("a1".repeat(32), e.m.hora());
    const devuelto = e.derechosDe(ana.persona).find((d) => d.ref.startsWith("devuelto:"));
    expect(devuelto).toMatchObject({ sorteos: 1, vence: ENERO + 60_000 + DIA_MS, pagador: "portero", cuenta: null });
    // Y no cuenta como la renovación de enero.
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
  });
});

describe("un solo camino por persona", () => {
  it("quien empezó con el proveedor no los recibe por la llave ningún mes, y por el suyo los renueva como siempre", async () => {
    const e = montar();
    const usr = e.delProveedor("usr_ana", "ana.perez@gmail.com");
    expect((await e.m.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "dado" });
    const ana = await e.entra("1", "anaperez@gmail.com");
    for (const ms of [T0, DICIEMBRE, ENERO]) {
      e.irA(ms);
      expect((await e.estado(ana)).regalo, String(ms)).toEqual({ estado: "otro-camino" });
      expect(await e.pedir(ana), String(ms)).toMatchObject({ cuerpo: { dado: false, motivo: "otro-camino" } });
      const r = (await e.m.gratis(usr.token)).cuerpo;
      expect(r, String(ms)).toMatchObject({ regalo: ms === T0 ? "ya" : "dado" });
      expect(await e.pedir(ana), String(ms)).toMatchObject({ cuerpo: { dado: false, motivo: "otro-camino" } });
    }
  });

  it("quien empezó con la llave no los recibe por el proveedor ningún mes", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    const usr = e.delProveedor("usr_ana", "ana@example.org");
    for (const ms of [T0, DICIEMBRE, ENERO]) {
      e.irA(ms);
      expect((await e.m.gratis(usr.token)).cuerpo, String(ms)).toMatchObject({ regalo: "lleno", sorteosSumados: 0 });
    }
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
    expect((await e.m.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "lleno" });
  });

  /**
   * Ana empezó con la llave y el proveedor le dio uno de más cuando no se le podía leer la ficha (el caso raro y anotado):
   * conciliado, su fila es la repetida.
   */
  async function conUnoDeMas() {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    const usr = e.delProveedor("usr_ana", "ana@example.org");
    e.irA(DICIEMBRE + DIA_MS);
    e.m.pm.usersCaido = true;
    expect((await e.m.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "dado" });
    e.m.pm.usersCaido = false;
    /** El conciliador de fondo, cuando la ficha ya se puede leer. */
    const conciliar = async () => {
      e.m.mover(30_000);
      const pollar = e.m.pollar as NonNullable<typeof e.m.pollar>;
      expect(await vueltaDelConciliador({ sql: e.m.sql, ficha: (u) => pollar.fichaDelRegalo(u, "conciliar-huella"), huellaDe, turno: e.m.turno, reloj: e.m.hora })).toBeNull();
      expect(e.m.sql.exec("SELECT camino FROM regalos_unicos WHERE ref = 'gratis:usr_ana'").toArray()).toEqual([{ camino: "proveedor-repetido" }]);
    };
    return { e, ana, usr, conciliar };
  }

  it("con uno de más del proveedor, ese mes la llave dice ya y después renueva solo la llave: nunca los dos en el mismo mes", async () => {
    const { e, ana, usr, conciliar } = await conUnoDeMas();
    // Sin conciliar, la llave no renueva a nadie.
    expect((await e.estado(ana)).regalo).toEqual({ estado: "cerrado", renovacion: true });
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: false, motivo: "cerrado" } });
    await conciliar();
    expect((await e.estado(ana)).regalo).toEqual({ estado: "dado" });
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
    e.irA(ENERO);
    // El proveedor ya no se los renueva ni se los ofrece, pida quien pida primero.
    expect((await e.m.estado(usr.token)).cuerpo).toMatchObject({ bienvenida: { estado: "llena", renovacion: true } });
    expect((await e.m.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "lleno", sorteosSumados: 0 });
    expect(e.m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "otro-camino" }]);
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
    expect((await e.m.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "lleno" });
  });

  it("si el proveedor renovó antes de conciliar, la llave no suma otro ese mes", async () => {
    const { e, ana, usr, conciliar } = await conUnoDeMas();
    e.irA(CAMBIO_A_ENERO);
    expect((await e.m.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "dado" });
    await conciliar();
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
  });

  it("con la llave apagada, el proveedor renueva como siempre también a quien tiene su fila repetida", async () => {
    const { e, usr, conciliar } = await conUnoDeMas();
    await conciliar();
    const sinLlave = montarAltas(MENSUAL, { sql: e.m.sql });
    sinLlave.pm.sesiones.set(usr.token, { usuario: usr.usuario, wallet: { publicKey: usr.cuenta } });
    sinLlave.pm.billeteras.set(usr.usuario, usr.cuenta);
    sinLlave.mover(ENERO - T0);
    expect((await sinLlave.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "dado" });
  });

  it("una cuenta borrada y vuelta a crear no los recibe otra vez: ni la misma persona ni otra cuenta de Google con el mismo correo", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.irA(DICIEMBRE);
    await e.pedir(ana);
    e.m.sql.exec("DELETE FROM personas");
    const misma = await e.entra("1", "ana@example.org");
    expect(misma.persona).toBe(ana.persona);
    expect(await e.pedir(misma)).toMatchObject({ cuerpo: { dado: false, motivo: "ya" } });
    const otra = await e.entra("2", "ana@example.org");
    for (const ms of [DICIEMBRE, ENERO]) {
      e.irA(ms);
      expect(await e.pedir(otra)).toMatchObject({ cuerpo: { dado: false, motivo: "otro-camino" } });
    }
  });

  it("quien cambia el correo de su cuenta de Google sigue con un solo camino: el correo nuevo queda tomado al renovar", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.irA(DICIEMBRE);
    const conOtro = await e.entra("1", "ana.nueva@example.org");
    expect(await e.pedir(conOtro)).toMatchObject({ cuerpo: { dado: true } });
    const usr = e.delProveedor("usr_ana", "ana.nueva@example.org");
    expect((await e.m.gratis(usr.token)).cuerpo).toMatchObject({ regalo: "lleno" });
    expect(e.m.sql.exec("SELECT camino, quien FROM regalos_unicos WHERE huella = ?", await huellaDe("ana.nueva@example.org")).toArray()).toEqual([{ camino: CAMINO_DEL_CORREO, quien: ana.persona }]);
    // El mes siguiente los renueva con el correo nuevo, que ya es suyo.
    e.irA(ENERO);
    expect(await e.pedir(conOtro)).toMatchObject({ cuerpo: { dado: true } });
    // Y si el correo nuevo ya renovaba por el proveedor, la llave no suma otro.
    const beto = await e.entra("2", "beto@example.org");
    await e.pedir(beto);
    const usrBeto = e.delProveedor("usr_beto", "beto.nuevo@example.org");
    expect((await e.m.gratis(usrBeto.token)).cuerpo).toMatchObject({ regalo: "dado" });
    e.irA(FEBRERO);
    const betoNuevo = await e.entra("2", "beto.nuevo@example.org");
    expect(await e.pedir(betoNuevo)).toMatchObject({ cuerpo: { dado: false, motivo: "otro-camino" } });
  });
});

describe("las compuertas de la renovación", () => {
  it("el tope del mes es uno solo entre los dos caminos, y el primer regalo no lo cuenta ni lo mira", async () => {
    const e = montar({ ...MENSUAL, GRATIS_MES_TOPE: "2" });
    const ana = await e.entra("1", "ana@example.org");
    const beto = await e.entra("2", "beto@example.org");
    const carla = e.delProveedor("usr_carla", "carla@example.org");
    const dani = e.delProveedor("usr_dani", "dani@example.org");
    for (const p of [ana, beto]) await e.pedir(p);
    for (const p of [carla, dani]) await e.m.gratis(p.token);
    e.irA(DICIEMBRE);
    expect((await e.m.gratis(carla.token)).cuerpo).toMatchObject({ regalo: "dado" });
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
    // Lleno: con uno de cada camino, para los dos.
    expect((await e.estado(beto)).regalo).toEqual({ estado: "freno", renovacion: true });
    expect(await e.pedir(beto)).toEqual({ estado: 429, cuerpo: { motivo: "freno", que: "mes" } });
    expect((await e.m.gratis(dani.token)).cuerpo).toMatchObject({ regalo: "lleno" });
    expect(await e.m.puerta.resumen()).toMatchObject({ gratisMes: { mes: "2026-12", dados: 2, tope: 2 } });
    // Una persona nueva lo recibe igual.
    expect(await e.pedir(await e.entra("5", "eva@example.org"))).toMatchObject({ cuerpo: { dado: true } });
    // El ajuste en caliente vale para los dos.
    e.m.cupos.fijarAjuste("gratis_mes_tope", "3", e.m.hora());
    expect(await e.pedir(beto)).toMatchObject({ cuerpo: { dado: true } });
    expect((await e.m.gratis(dani.token)).cuerpo).toMatchObject({ regalo: "lleno" });
  });

  it("con el tope mal escrito no se renueva a nadie", async () => {
    const e = montar({ ...MENSUAL, GRATIS_MES_TOPE: "cien" });
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.irA(DICIEMBRE);
    expect(await e.pedir(ana)).toMatchObject({ estado: 429, cuerpo: { que: "mes" } });
  });

  it("cerrado a mano, en pausa o con un freno en 0: cerrado, y nada se escribe", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    await e.pedir(ana);
    e.irA(DICIEMBRE);
    for (const [clave, valor] of [["bienvenida_cerrada", "1"], ["altas_pausadas", "1"], ["llave_regalo_dia", "0"]] as const) {
      e.m.cupos.fijarAjuste(clave, valor, e.m.hora());
      expect((await e.estado(ana)).regalo, clave).toEqual({ estado: "cerrado", renovacion: true });
      expect(await e.pedir(ana), clave).toMatchObject({ cuerpo: { dado: false, motivo: "cerrado" } });
      e.m.cupos.fijarAjuste(clave, clave === "llave_regalo_dia" ? "30" : "0", e.m.hora());
    }
    expect(e.derechosDe(ana.persona)).toHaveLength(1);
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
  });

  it("las renovaciones no gastan los frenos de los primeros: por hora, por día y por conexión; a ellas las frena solo el tope del mes", async () => {
    const e = montar();
    const todas = [];
    for (let i = 0; i < 4; i++) todas.push(await e.entra(String(i), `p${i}@example.org`));
    for (const p of todas) await e.pedir(p);
    e.irA(ENERO);
    // Los tres frenos en 1: cada uno se llena con un solo primer regalo.
    for (const clave of ["llave_regalo_hora", "llave_regalo_dia", "llave_regalo_grupo_dia"]) e.m.cupos.fijarAjuste(clave, "1", e.m.hora());
    const regalosDeConexion = () => Number(e.m.sql.exec("SELECT COALESCE(SUM(regalos), 0) AS n FROM frenos_ip WHERE dia = ?", diaUtc(e.m.hora())).toArray()[0]?.n ?? 0);
    expect(regalosDeConexion()).toBe(0);
    // Un pico de renovaciones a principio de mes, todas desde la misma conexión: salen todas.
    for (const p of todas) expect(await e.pedir(p)).toMatchObject({ cuerpo: { dado: true } });
    expect(regalosDeConexion()).toBe(0);
    // Y una persona nueva recibe igual su primer regalo: los frenos siguen vacíos para ella.
    const nora = await e.entra("9", "nora@example.org");
    expect((await e.estado(nora)).regalo).toEqual({ estado: "disponible" });
    expect(await e.pedir(nora)).toMatchObject({ cuerpo: { dado: true } });
    expect(regalosDeConexion()).toBe(1);
    // Los frenos cuentan a los primeros: el segundo del día, y el de la hora con el del día abierto, ya no entran.
    expect(await e.pedir(await e.entra("10", "eva@example.org"), "10.9.9.9")).toEqual({ estado: 429, cuerpo: { motivo: "freno", que: "dia" } });
    e.m.cupos.fijarAjuste("llave_regalo_dia", "30", e.m.hora());
    expect(await e.pedir(await e.entra("10", "eva@example.org"), "10.9.9.9")).toEqual({ estado: 429, cuerpo: { motivo: "freno", que: "hora" } });
  });
});

describe("una base de hoy, las cifras y el aviso del sello", () => {
  it("una base con el primer regalo de la llave ya dado renueva al prender el gratis por mes, sin tocar nada de lo que había", async () => {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    crearTablasDeLlave(sql);
    const persona = await personaDe("google:1", CLAVES.persona);
    const huella = (await huellaDe("ana@example.org")) as string;
    // Lo que deja escrito el código de hoy.
    sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, ?, ?, ?, 0, 0)", persona, huella, T0, T0);
    sql.exec(
      "INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence, pagador) VALUES (?, NULL, 'gratis', ?, 5, 5, ?, ?, 'portero')",
      persona,
      `llave-gratis:${persona}`,
      T0,
      T0 + 60 * DIA_MS,
    );
    sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'llave', ?, ?, ?)", huella, persona, `llave-gratis:${persona}`, T0);
    const antes = sql.exec("SELECT * FROM derechos").toArray();
    expect(new Altas(sql, cupos).gratisDelMes(T0).dados).toBe(0);
    const e = montar(MENSUAL, { sql });
    e.irA(DICIEMBRE);
    const ana = await e.entra("1", "ana@example.org");
    expect(await e.pedir(ana)).toMatchObject({ cuerpo: { dado: true } });
    expect(sql.exec("SELECT * FROM derechos ORDER BY id LIMIT 1").toArray()).toEqual(antes);
    expect(refDelMes(persona, "2026-12")).toBe(e.derechosDe(persona)[1]?.ref);
  });

  it("el bloque passkey dice cuántas renovaron con la llave, cuántas entre los dos y el tope; apagado, nada", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    const usr = e.delProveedor("usr_beto", "beto@example.org");
    await e.pedir(ana);
    await e.m.gratis(usr.token);
    e.irA(DICIEMBRE);
    await e.pedir(ana);
    await e.m.gratis(usr.token);
    const base = { sql: e.m.sql, cupos: e.m.cupos, ahora: e.m.hora(), rentaLista: false, rentaApagada: null, selladorasConfiguradas: 1 };
    const con = estadoDeLaLlave({ ...base, cfg: e.cfg });
    expect(con.gratisMes).toEqual({ mes: "2026-12", dados: 1, usados: 0, entreLosDos: 2, tope: 100 });
    expect(JSON.stringify(con)).not.toContain("v1:");
    expect(estadoDeLaLlave({ ...base, cfg: { ...e.cfg, gratisMes: false } })).not.toHaveProperty("gratisMes");
  });

  it("a quien se queda sin sorteos el sello le dice si los gratis están para pedir, y nunca falla por eso", async () => {
    const e = montar();
    const ana = await e.entra("1", "ana@example.org");
    expect(await regaloParaElSello(e.contexto, ana.persona, IP)).toEqual({ regalo: true });
    await e.pedir(ana);
    expect(await regaloParaElSello(e.contexto, ana.persona, IP)).toEqual({});
    e.irA(DICIEMBRE);
    expect(await regaloParaElSello(e.contexto, ana.persona, IP)).toEqual({ regalo: true });
    e.m.cupos.fijarAjuste("bienvenida_cerrada", "1", e.m.hora());
    expect(await regaloParaElSello(e.contexto, ana.persona, IP)).toEqual({});
    e.m.cupos.fijarAjuste("bienvenida_cerrada", "0", e.m.hora());
    // Apagado, el rechazo es el de siempre.
    expect(await regaloParaElSello({ ...e.contexto, cfg: { ...e.cfg, gratisMes: false } }, ana.persona, IP)).toEqual({});
    expect(await regaloParaElSello(e.contexto, `v1:${"0".repeat(64)}`, IP)).toEqual({});
    e.m.sql.exec("DROP TABLE personas");
    expect(await regaloParaElSello(e.contexto, ana.persona, IP)).toEqual({});
  });
});
