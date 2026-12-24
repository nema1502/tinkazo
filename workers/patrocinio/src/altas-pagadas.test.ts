/**
 * Abrir cuentas de premio pide un evento pagado (`ALTAS_PREMIO_SOLO_EMPRESA`) y la puerta general tiene un tope por día
 * (`ALTAS_GENERAL_DIA`). Los sellos, los eventos pagados y las altas pasan por el código de verdad, sin red ni reloj real. Los
 * números son un ejemplo.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { ALTAS_POR_EVENTO, AltasPagadas } from "./altas-pagadas";
import { AltasPorPremio } from "./altas-premio";
import { IP, SECRETO_CUPON, T0, montarAltas } from "./altas-prueba";
import { DIA_MS, type Env, leerConfig } from "./config";
import type { Limites } from "./cupos";
import { PuertaAltas } from "./rutas-altas";
import { Portero, firmanteDe } from "./servicio";
import type { SorteoEnRed } from "./sorteadora";
import { sqlQueFallaEn } from "./sqlite-prueba";

const HORA_MS = 3_600_000;
const DIAS_DEL_EVENTO = 10;
const PRENDIDA = { ALTAS_PREMIO: "1", ALTAS_PREMIO_SOLO_EMPRESA: "1" };
const LIM: Limites = { maxSellos: 100, maxSorteos: 100, topeGeneral: 150_000_000, reservaSorteo: 82_000, porSorteos: true };
const CON_EVENTO: Limites = { ...LIM, evento: { porDia: 12 } };
const nueva = () => Keypair.random().publicKey();

/** El portero con la puerta de premios, sorteos de mentira en la red y sellos de verdad en los cupos. */
function montar(env: Partial<Env> = PRENDIDA, opciones: Parameters<typeof montarAltas>[1] = {}) {
  const m = montarAltas(env, opciones);
  const altasPremio = new AltasPorPremio(m.sql, m.cupos);
  const altasPagadas = m.cfg.altasPremioSoloEmpresa ? new AltasPagadas(m.sql) : null;
  const sorteos = new Map<string, SorteoEnRed>();
  const puerta = new PuertaAltas({
    cfg: m.cfg,
    cupos: m.cupos,
    altas: m.altas,
    pollar: m.pollar,
    cuponSecreto: SECRETO_CUPON,
    red: m.red,
    reloj: m.hora,
    registrar: (e, d) => void m.anotado.push([e, d]),
    altasPremio,
    altasPagadas,
    leerSorteo: async (_origen, id) => sorteos.get(String(id)) ?? null,
  });
  let n = 0;
  const hash = () => (++n).toString(16).padStart(64, "0");
  /** Una persona que organiza, con su cuenta en el libro. */
  const organiza = (usuario = "usr_org") => {
    const p = m.persona(usuario);
    m.cupos.admitir(p.cuenta as string, "cupon", m.hora());
    return { ...p, cuenta: p.cuenta as string };
  };
  const pagar = (cuenta: string, evento: string) =>
    m.altas.admitirOrganizadora({ cuenta, evento, sorteos: 3, dias: DIAS_DEL_EVENTO, topeDia: 30, abierta: true }, m.hora());
  const regalar = (cuenta: string, sorteos = 5) =>
    m.cupos.otorgar({ usuario: `cuenta:${cuenta}`, cuenta, origen: "gratis", ref: `prueba:${hash()}`, sorteos, dias: 60 }, m.hora());
  /** Sella y sortea con el portero, como la herramienta: el sello gasta de los derechos de la cuenta. */
  const sortear = (cuenta: string, id: string, ganadores = 3, lim = LIM) => {
    const sello = hash();
    const huellaLista = id.padStart(64, "a");
    const pedido = { hash: sello, cuenta, metodo: "seal" as const, estimado: 130_000, vence: Math.floor(m.hora() / 1000) + 240, ganadores, sello: { huellaLista, ronda: 77 } };
    expect(m.cupos.reservar(pedido, m.hora(), lim)).toMatchObject({ ok: true });
    m.cupos.cerrar(sello, "ok", 100_000);
    m.cupos.atarSorteo({ sello, contrato: m.cfg.contractId as string, sorteo: id, draw: hash() }, m.hora());
    sorteos.set(id, { id: BigInt(id), organizador: cuenta, huellaLista, ronda: 77, ganadores, sorteado: true } as SorteoEnRed);
    return sello;
  };
  const premio = (token: string, sorteo: string, puesto: number, cuenta: string) => puerta.atender("premio", { token, ip: IP, cuerpo: { sorteo, puesto, cuenta } });
  const cuantas = (tabla: string) => Number(m.sql.exec(`SELECT COUNT(*) AS n FROM ${tabla}`).toArray()[0]?.n);
  return { m, puerta, organiza, pagar, regalar, sortear, premio, cuantas, hash };
}

const ADMITIDA = { estado: 200, cuerpo: { estado: "admitida", repetido: false } };
const SIN_EVENTO = { estado: 429, cuerpo: { motivo: "cupo", que: "evento", detalle: "sin-evento" } };
const EVENTO_LLENO = { estado: 429, cuerpo: { motivo: "cupo", que: "evento" } };

describe("la cuenta de premio pide un evento pagado", () => {
  it("con el evento pagado que selló ese sorteo, quien ganó recibe su cuenta", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.sortear(org.cuenta, "5");
    const gana = nueva();
    expect(await t.premio(org.token, "5", 0, gana)).toEqual(ADMITIDA);
    expect(t.m.cupos.estaEnElLibro(gana)).toBe(true);
    expect(t.m.sql.exec("SELECT evento, sorteo, puesto FROM altas_premio_evento").toArray()).toEqual([{ evento: "evt-1", sorteo: "5", puesto: 0 }]);
  });

  it("(ataque) con un sorteo gratis y sin evento pagado, rechaza y no escribe nada", async () => {
    const t = montar();
    const org = t.organiza();
    t.regalar(org.cuenta);
    t.sortear(org.cuenta, "5");
    const antes = t.cuantas("altas");
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(SIN_EVENTO);
    expect([t.cuantas("altas"), t.cuantas("altas_premio"), t.cuantas("altas_premio_evento")]).toEqual([antes, 0, 0]);
  });

  it("(ataque) con el evento pagado de otra cuenta, rechaza", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(t.organiza("usr_otra").cuenta, "evt-ajeno");
    t.regalar(org.cuenta);
    t.sortear(org.cuenta, "5");
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(SIN_EVENTO);
  });

  it("(ataque) con el evento ya vencido al sellar, rechaza", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.regalar(org.cuenta);
    t.m.mover(DIAS_DEL_EVENTO * DIA_MS);
    t.sortear(org.cuenta, "5");
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(SIN_EVENTO);
  });

  it("(ataque) un sorteo sellado antes de pagar el evento no cuenta como suyo", async () => {
    const t = montar();
    const org = t.organiza();
    t.regalar(org.cuenta);
    t.sortear(org.cuenta, "5");
    t.m.mover(HORA_MS);
    t.pagar(org.cuenta, "evt-1");
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(SIN_EVENTO);
  });

  it("quien ganó en un evento que venció ayer recibe su cuenta igual", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.m.mover((DIAS_DEL_EVENTO - 1) * DIA_MS);
    t.sortear(org.cuenta, "5");
    t.m.mover(2 * DIA_MS);
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(ADMITIDA);
  });

  it(`el evento da ${ALTAS_POR_EVENTO} cuentas: la que sigue rechaza, y pedir otra vez una ya dada la da por hecha`, async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.sortear(org.cuenta, "5", ALTAS_POR_EVENTO + 2);
    const ganadoras = Array.from({ length: ALTAS_POR_EVENTO }, nueva);
    for (const [puesto, g] of ganadoras.entries()) expect(await t.premio(org.token, "5", puesto, g)).toEqual(ADMITIDA);
    expect(await t.premio(org.token, "5", ALTAS_POR_EVENTO, nueva())).toEqual(EVENTO_LLENO);
    expect(await t.premio(org.token, "5", 0, ganadoras[0] as string)).toEqual({ estado: 200, cuerpo: { estado: "admitida", repetido: true } });
    // Quien ya tenía su cuenta no gasta lugar: también pasa con el evento lleno.
    expect(await t.premio(org.token, "5", ALTAS_POR_EVENTO + 1, t.organiza("usr_con_cuenta").cuenta)).toEqual({ estado: 200, cuerpo: { estado: "ya-tiene-acceso" } });
  });

  it("(ataque) con doce pedidos a la vez entran ocho", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.sortear(org.cuenta, "5", 12);
    const r = await Promise.all(Array.from({ length: 12 }, (_, puesto) => t.premio(org.token, "5", puesto, nueva())));
    expect(r.filter((x) => x.estado === 200)).toHaveLength(ALTAS_POR_EVENTO);
    expect(r.filter((x) => x.estado === 429)).toEqual(Array.from({ length: 4 }, () => EVENTO_LLENO));
  });

  it("(ataque) varios sorteos del mismo evento comparten sus ocho, y otro evento pagado tiene las suyas", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    for (const id of ["5", "6"]) t.sortear(org.cuenta, id, 6);
    for (let i = 0; i < ALTAS_POR_EVENTO; i++) expect(await t.premio(org.token, i < 6 ? "5" : "6", i % 6, nueva())).toEqual(ADMITIDA);
    expect(await t.premio(org.token, "6", 5, nueva())).toEqual(EVENTO_LLENO);
    // Con este se acaban los tres sorteos del primer evento: el que sigue sale del segundo.
    t.sortear(org.cuenta, "7");
    t.m.mover(HORA_MS);
    t.pagar(org.cuenta, "evt-2");
    t.sortear(org.cuenta, "8");
    expect(await t.premio(org.token, "8", 0, nueva())).toEqual(ADMITIDA);
    expect(t.m.sql.exec("SELECT evento FROM altas_premio_evento WHERE sorteo = '8'").toArray()).toEqual([{ evento: "evt-2" }]);
  });

  it("si el sello de la campaña entró gratis en la noche que abrió un sorteo de regalo, quien ganó recibe su cuenta", async () => {
    const t = montar();
    const org = t.organiza();
    t.regalar(org.cuenta);
    t.sortear(org.cuenta, "4", 1, CON_EVENTO);
    t.m.mover(HORA_MS);
    t.pagar(org.cuenta, "evt-1");
    const sello = t.sortear(org.cuenta, "5", 3, CON_EVENTO);
    expect(t.m.sql.exec("SELECT 1 AS n FROM consumos WHERE hash = ?", sello).toArray()).toEqual([]);
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(ADMITIDA);
    expect(await t.premio(org.token, "4", 0, nueva())).toEqual(SIN_EVENTO);
  });

  it("si lo pagó otra tanda de la misma noche, cuenta en ese evento aunque ya haya vencido", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.m.mover(DIAS_DEL_EVENTO * DIA_MS - HORA_MS);
    t.sortear(org.cuenta, "5", 3, CON_EVENTO);
    t.m.mover(2 * HORA_MS);
    t.sortear(org.cuenta, "6", 3, CON_EVENTO);
    expect(await t.premio(org.token, "6", 0, nueva())).toEqual(ADMITIDA);
    expect(t.m.sql.exec("SELECT evento FROM altas_premio_evento").toArray()).toEqual([{ evento: "evt-1" }]);
  });

  it("si el sorteo pagado volvió después de vencer y con él se selló de nuevo, quien ganó recibe su cuenta", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.m.mover(DIAS_DEL_EVENTO * DIA_MS - 60_000);
    const primero = t.hash();
    const pedido = { hash: primero, cuenta: org.cuenta, metodo: "seal" as const, estimado: 130_000, vence: Math.floor(t.m.hora() / 1000) + 240, ganadores: 3 };
    expect(t.m.cupos.reservar(pedido, t.m.hora(), LIM)).toMatchObject({ ok: true });
    t.m.cupos.cerrar(primero, "fallo", 6_000);
    t.m.mover(120_000);
    expect(t.m.cupos.devolverSelloTardio(primero, t.m.hora(), { tope: 5, ronda: 70, huellaLista: "ab".repeat(32), faltaban: 5 })).toMatchObject({ que: "devuelto", sorteos: 1 });
    t.sortear(org.cuenta, "5");
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(ADMITIDA);
    expect(t.m.sql.exec("SELECT evento FROM altas_premio_evento").toArray()).toEqual([{ evento: "evt-1" }]);
  });

  it("(ataque) un evento devuelto que no pagó el sello no da cuentas", async () => {
    const t = montar();
    const org = t.organiza();
    t.regalar(org.cuenta);
    t.sortear(org.cuenta, "4", 1, CON_EVENTO);
    t.m.mover(HORA_MS);
    t.pagar(org.cuenta, "evt-1");
    // Entra gratis en la noche que abrió el regalo: el evento sigue sin usar, y se devuelve.
    t.sortear(org.cuenta, "5", 3, CON_EVENTO);
    t.m.mover(HORA_MS);
    expect(t.m.altas.devolverOrganizadora({ cuenta: org.cuenta, evento: "evt-1", ref: "prueba-1" }, t.m.hora())).toMatchObject({ ok: true, usados: 0 });
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(SIN_EVENTO);
  });

  it("si el evento se devolvió después de pagar ese sello, quien ganó recibe su cuenta igual", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.sortear(org.cuenta, "5");
    t.m.mover(HORA_MS);
    expect(t.m.altas.devolverOrganizadora({ cuenta: org.cuenta, evento: "evt-1", ref: "prueba-1" }, t.m.hora())).toMatchObject({ ok: true, usados: 1 });
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual(ADMITIDA);
  });

  /** Pide la cuenta de `cuantos` puestos de ese sorteo, con ganadoras nuevas, y exige que entren todas. */
  const entranTodas = async (t: ReturnType<typeof montar>, token: string, sorteo: string, cuantos: number, desde = 0) => {
    for (let puesto = desde; puesto < desde + cuantos; puesto++) expect(await t.premio(token, sorteo, puesto, nueva()), `sorteo ${sorteo}, puesto ${puesto}`).toEqual(ADMITIDA);
  };
  /** Cuántas cuentas dio cada evento. */
  const porEvento = (t: ReturnType<typeof montar>) =>
    Object.fromEntries(t.m.sql.exec("SELECT evento, COUNT(*) AS n FROM altas_premio_evento GROUP BY evento ORDER BY evento").toArray().map((f) => [f.evento, f.n]));
  /** De qué evento salió lo que gastó un sello. */
  const gastoDe = (t: ReturnType<typeof montar>, sello: string) => t.m.sql.exec("SELECT d.ref AS ref FROM consumos c JOIN derechos d ON d.id = c.derecho WHERE c.hash = ?", sello).toArray().map((f) => f.ref);

  describe.each([
    ["primero las del primer sorteo", ["5", "6"]],
    ["primero las del segundo", ["6", "5"]],
  ])("dos campañas pagadas de la misma cuenta, cada una con sus ocho ganadoras, %s", (_, orden) => {
    it("si el sello de la segunda entró gratis en la noche que abrió la primera, reciben todas", async () => {
      const t = montar();
      const org = t.organiza();
      t.pagar(org.cuenta, "evt-1");
      t.sortear(org.cuenta, "5", ALTAS_POR_EVENTO, CON_EVENTO);
      t.m.mover(HORA_MS);
      t.pagar(org.cuenta, "evt-2");
      expect(gastoDe(t, t.sortear(org.cuenta, "6", ALTAS_POR_EVENTO, CON_EVENTO))).toEqual([]);
      for (const sorteo of orden) await entranTodas(t, org.token, sorteo, ALTAS_POR_EVENTO);
      expect(t.m.sql.exec("SELECT DISTINCT sorteo, evento FROM altas_premio_evento ORDER BY sorteo").toArray()).toEqual([{ sorteo: "5", evento: "evt-1" }, { sorteo: "6", evento: "evt-2" }]);
    });

    it("si el sello de la segunda gastó un sorteo que sobró de la primera, reciben todas", async () => {
      const t = montar();
      const org = t.organiza();
      t.pagar(org.cuenta, "evt-1");
      t.sortear(org.cuenta, "5", ALTAS_POR_EVENTO);
      t.m.mover(HORA_MS);
      t.pagar(org.cuenta, "evt-2");
      expect(gastoDe(t, t.sortear(org.cuenta, "6", ALTAS_POR_EVENTO))).toEqual(["campana:evt-1"]);
      for (const sorteo of orden) await entranTodas(t, org.token, sorteo, ALTAS_POR_EVENTO);
      expect(t.m.sql.exec("SELECT DISTINCT sorteo, evento FROM altas_premio_evento ORDER BY sorteo").toArray()).toEqual([{ sorteo: "5", evento: "evt-1" }, { sorteo: "6", evento: "evt-2" }]);
    });
  });

  it("con dos eventos pagados, un mismo sorteo no da más de ocho: el lugar del otro queda para el suyo", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.pagar(org.cuenta, "evt-2");
    t.sortear(org.cuenta, "5", ALTAS_POR_EVENTO + 2);
    await entranTodas(t, org.token, "5", ALTAS_POR_EVENTO);
    expect(await t.premio(org.token, "5", ALTAS_POR_EVENTO, nueva())).toEqual(EVENTO_LLENO);
    t.sortear(org.cuenta, "6", ALTAS_POR_EVENTO);
    await entranTodas(t, org.token, "6", ALTAS_POR_EVENTO);
    expect(porEvento(t)).toEqual({ "evt-1": ALTAS_POR_EVENTO, "evt-2": ALTAS_POR_EVENTO });
  });

  it("si el único evento de un sorteo lo ocupan cuentas que podían salir de otro con lugar, esas se pasan y quien ganó recibe la suya", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.sortear(org.cuenta, "5", 4);
    await entranTodas(t, org.token, "5", 4);
    // El segundo evento ya está pagado cuando se sella con un sorteo que sobró del primero: sus cuatro salen del segundo.
    t.m.mover((DIAS_DEL_EVENTO - 1) * DIA_MS);
    t.pagar(org.cuenta, "evt-2");
    t.sortear(org.cuenta, "6", 4);
    await entranTodas(t, org.token, "6", 4);
    expect(porEvento(t)).toEqual({ "evt-1": 4, "evt-2": 4 });
    // Con el primero vencido, el sorteo de la segunda campaña solo puede salir del segundo.
    t.m.mover(2 * DIA_MS);
    expect(gastoDe(t, t.sortear(org.cuenta, "7", ALTAS_POR_EVENTO))).toEqual(["campana:evt-2"]);
    await entranTodas(t, org.token, "7", ALTAS_POR_EVENTO);
    expect(porEvento(t)).toEqual({ "evt-1": ALTAS_POR_EVENTO, "evt-2": ALTAS_POR_EVENTO });
    expect(t.m.sql.exec("SELECT DISTINCT evento FROM altas_premio_evento WHERE sorteo = '7'").toArray()).toEqual([{ evento: "evt-2" }]);
  });

  it("(ataque) con dos eventos pagados y muchos sorteos entran dieciséis, ni una más, también con pedidos a la vez", async () => {
    const t = montar();
    const org = t.organiza();
    t.pagar(org.cuenta, "evt-1");
    t.pagar(org.cuenta, "evt-2");
    for (const id of ["5", "6", "7", "8", "9"]) t.sortear(org.cuenta, id, 4);
    const r = await Promise.all(Array.from({ length: 20 }, (_, i) => t.premio(org.token, String(5 + (i % 5)), Math.floor(i / 5), nueva())));
    expect(r.filter((x) => x.estado === 200)).toHaveLength(2 * ALTAS_POR_EVENTO);
    expect(r.filter((x) => x.estado !== 200)).toEqual(Array.from({ length: 4 }, () => EVENTO_LLENO));
    expect(porEvento(t)).toEqual({ "evt-1": ALTAS_POR_EVENTO, "evt-2": ALTAS_POR_EVENTO });
  });

  it("quien se quedó sin evento recibe su cuenta si quien opera le da el acceso a mano", async () => {
    const t = montar();
    const org = t.organiza();
    t.regalar(org.cuenta);
    t.sortear(org.cuenta, "5");
    const gana = nueva();
    expect(await t.premio(org.token, "5", 0, gana)).toEqual(SIN_EVENTO);
    t.m.cupos.admitir(gana, "admin", t.m.hora());
    expect(await t.premio(org.token, "5", 0, gana)).toEqual({ estado: 200, cuerpo: { estado: "ya-tiene-acceso" } });
  });

  it("si la tabla no se pudo crear, la ruta queda apagada y el estado dice cuál falta", async () => {
    const t = montar(PRENDIDA, { sql: sqlQueFallaEn(/altas_premio_evento/) });
    const org = t.organiza();
    expect(await t.premio(org.token, "5", 0, nueva())).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "config" } });
    expect(t.puerta.altaPremioAtiende()).toBe(false);
    expect(await t.puerta.resumen()).toMatchObject({ faltaAltas: ["tablas-alta-pagada"] });
  });

  it.each([undefined, "", "0", " ", " 1", "1 ", "true"])("con la llave en %j todo es como antes: el sorteo gratis da la cuenta", async (valor) => {
    const env: Partial<Env> = { ALTAS_PREMIO: "1", ...(valor === undefined ? {} : { ALTAS_PREMIO_SOLO_EMPRESA: valor }) };
    const t = montar(env);
    expect(t.m.cfg).toEqual(leerConfig({ RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: t.m.cfg.pollarAppId as string, ALTAS_PREMIO: "1" }));
    const org = t.organiza();
    t.regalar(org.cuenta);
    t.sortear(org.cuenta, "5", 12);
    for (let puesto = 0; puesto < 12; puesto++) expect(await t.premio(org.token, "5", puesto, nueva())).toEqual(ADMITIDA);
    expect(t.m.sql.exec("SELECT name FROM sqlite_master WHERE name LIKE 'altas_premio_evento%'").toArray()).toEqual([]);
  });
});

describe("el tope de cuentas nuevas por día en la puerta general", () => {
  const LLENO = { motivo: "bienvenida-llena", detalle: "tope-dia" };
  const avisos = (m: ReturnType<typeof montarAltas>) => m.anotado.filter(([e]) => e === "alerta-altas-general").map(([, d]) => d);

  it.each([undefined, "", "0", " "])("con ALTAS_GENERAL_DIA en %j no hay tope, ni aviso ni nada nuevo en el estado", async (valor) => {
    const m = montarAltas(valor === undefined ? {} : { ALTAS_GENERAL_DIA: valor });
    expect(m.cfg.faltaAltas).toEqual([]);
    for (let i = 0; i < 12; i++) expect(await m.gratis(m.persona(`usr_${i}`).token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
    expect(avisos(m)).toEqual([]);
    expect(await m.puerta.resumen()).not.toHaveProperty("altasGeneral");
  });

  it("mal escrito queda sin tope y el estado lo nombra", () => {
    for (const mala of ["10x", "-1", "1.5", "100001"]) {
      expect(leerConfig({ RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app_1", ALTAS_GENERAL_DIA: mala }), mala).toMatchObject({ altasGeneralDia: null, faltaAltas: ["altas-general-dia"] });
    }
  });

  it("lleno, contesta el motivo que el sitio ya sabe decir con la hora en que hay lugar, sin escribir nada, y a las 24 horas pasa", async () => {
    const m = montarAltas({ ALTAS_GENERAL_DIA: "2" });
    await m.gratis(m.persona("usr_1").token);
    m.mover(HORA_MS);
    await m.gratis(m.persona("usr_2").token);
    const tarde = m.persona("usr_3");
    expect(await m.estado(tarde.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "llena" } } });
    expect(await m.gratis(tarde.token)).toEqual({ estado: 503, cuerpo: { ...LLENO, liberaEn: T0 + DIA_MS } });
    expect(m.cupos.altaDe("usr_3")).toBeNull();
    expect(m.anotado).toContainEqual(["alta-bienvenida-llena", { causa: "tope-dia" }]);
    m.mover(DIA_MS - HORA_MS);
    expect(await m.estado(tarde.token)).toMatchObject({ cuerpo: { bienvenida: { estado: "lista" } } });
    expect(await m.gratis(tarde.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "dado" } });
  });

  it("(ataque) con diez pedidos a la vez, desde distintas conexiones, entran los del tope", async () => {
    const m = montarAltas({ ALTAS_GENERAL_DIA: "4" });
    const r = await Promise.all(Array.from({ length: 10 }, (_, i) => m.gratis(m.persona(`usr_${i}`).token, `190.129.${i}.20`)));
    expect(r.filter((x) => x.estado === 200)).toHaveLength(4);
    expect(r.filter((x) => x.estado === 503)).toHaveLength(6);
    expect(m.cupos.altasGeneralesDesde(T0 - DIA_MS)).toBe(4);
  });

  it("quien ya tenía cuenta no gasta el tope ni espera: la abierta en la red, la del alta de un premio y la que vuelve", async () => {
    const m = montarAltas({ ALTAS_GENERAL_DIA: "1" });
    const abierta = m.persona("usr_abierta");
    m.abiertas.add(abierta.cuenta as string);
    expect(await m.gratis(abierta.token)).toMatchObject({ estado: 200 });
    expect(m.cupos.altasGeneralesDesde(T0 - DIA_MS)).toBe(0);
    const primera = m.persona("usr_primera");
    expect(await m.gratis(primera.token)).toMatchObject({ estado: 200 });
    // Ya lleno: pasan las que ya tenían cuenta, y la que recién llega espera.
    const otra = m.persona("usr_otra_abierta");
    m.abiertas.add(otra.cuenta as string);
    expect(await m.gratis(otra.token)).toMatchObject({ estado: 200 });
    const gana = m.persona("usr_gana");
    const alta = { contrato: "C1", sorteo: "9", puesto: 0, cuenta: gana.cuenta as string, organizador: nueva(), ganadores: 3, sello: "sello" };
    expect(new AltasPorPremio(m.sql, m.cupos).admitir(alta, T0, { altasPremioDia: 100 }, () => null)).toMatchObject({ ok: true });
    expect(await m.gratis(gana.token)).toMatchObject({ estado: 200 });
    expect(await m.gratis(primera.token)).toMatchObject({ estado: 200, cuerpo: { regalo: "ya" } });
    expect(await m.gratis(m.persona("usr_nueva").token)).toMatchObject({ estado: 503, cuerpo: LLENO });
  });

  it("la que activa su cuenta después sigue contando: abrirla no devuelve el lugar", async () => {
    const m = montarAltas({ ALTAS_GENERAL_DIA: "1" });
    const ana = m.persona("usr_ana");
    await m.gratis(ana.token);
    m.mover(60_000);
    m.abiertas.add(ana.cuenta as string);
    await m.estado(ana.token);
    expect(m.cupos.altaDe("usr_ana")).toMatchObject({ estado: "abierta" });
    expect(await m.gratis(m.persona("usr_beto").token)).toMatchObject({ estado: 503, cuerpo: LLENO });
  });

  it("avisa en los registros y en el estado al 80 por ciento y al llenarse, una vez cada uno y solo con cifras", async () => {
    const m = montarAltas({ ALTAS_GENERAL_DIA: "5" });
    for (let i = 0; i < 3; i++) await m.gratis(m.persona(`usr_${i}`).token);
    expect(avisos(m)).toEqual([]);
    expect(await m.puerta.resumen()).toMatchObject({ altasGeneral: { hoy: 3, tope: 5, cercaDelTope: false, lleno: false } });
    await m.gratis(m.persona("usr_3").token);
    expect(avisos(m)).toEqual([{ hoy: 4, tope: 5, lleno: 0 }]);
    await m.gratis(m.persona("usr_4").token);
    await m.gratis(m.persona("usr_5").token);
    expect(avisos(m)).toEqual([{ hoy: 4, tope: 5, lleno: 0 }, { hoy: 5, tope: 5, lleno: 1 }]);
    expect(await m.puerta.resumen()).toMatchObject({ altasGeneral: { hoy: 5, tope: 5, cercaDelTope: true, lleno: true } });
  });

  it("se mueve en caliente: el ajuste manda sobre la variable, 0 la deja volver y fuera de rango no entra", async () => {
    const m = montarAltas({ ALTAS_GENERAL_DIA: "1" });
    const red = { simular: async () => ({ ok: true, minResourceFee: 1 }), leerCuenta: async () => null, enviar: async () => ({ status: "PENDING" }), consultar: async () => ({ status: "NOT_FOUND" }) };
    const p = new Portero(m.cfg, m.cupos, red as never, await firmanteDe(Keypair.random().secret()), nueva(), m.hora);
    await m.gratis(m.persona("usr_1").token);
    expect(await m.gratis(m.persona("usr_2").token)).toMatchObject({ estado: 503 });
    expect(p.ajustar("altas_general_dia", 2)).toBe(true);
    expect(await m.gratis(m.persona("usr_2").token)).toMatchObject({ estado: 200 });
    expect(p.ajustar("altas_general_dia", 0)).toBe(true);
    expect(await m.gratis(m.persona("usr_3").token)).toMatchObject({ estado: 503 });
    for (const malo of [-1, 1.5, 100_001]) expect(p.ajustar("altas_general_dia", malo)).toBe(false);
  });
});
