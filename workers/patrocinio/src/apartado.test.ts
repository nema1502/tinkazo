/**
 * Lo que se aparta para quien pagó su evento (`apartado.ts`), sin Cloudflare y sin red: los créditos del proveedor, los cierres de lista
 * de un evento de empresa y su bolsa de red. Los números son de ejemplo, distintos de los de la configuración.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { loDeEstaTanda } from "../../../src/evento-cuenta";
import { leerCupo } from "../../../src/stellar/patrocinador";
import { atenderOrganizadora } from "./acceso-organizadora";
import { SECRETO_CUPON, T0, codigo, montarAltas } from "./altas-prueba";
import { Altas } from "./altas";
import { AltasPorPremio } from "./altas-premio";
import { AJUSTE_TOPE_EMPRESA, Apartado, CIERRE_CARO, DIAS_DEL_PREMIO, PISO_BASE } from "./apartado";
import { AJUSTE_PAUSA, DIA_MS, type Env, leerConfig, segunSusTablas } from "./config";
import { escena } from "./devolucion-prueba";
import { EVENTO_MS } from "./eventos";
import { MEMORIA_CREDITOS_MS, ULTIMO_CREDITOS_MS } from "./pollar";
import { PREMIOS_POR_EVENTO, PuertaAltas } from "./rutas-altas";
import type { SorteoEnRed } from "./sorteadora";
import { sqlDePrueba } from "./sqlite-prueba";

const EVENTO = 60;
const PREMIO = 50;
const GENTE = 24;
const FIRMA = 10;
const CIERRES = 4;
const XLM = 10_000_000;
const REGLA: Partial<Env> = {
  EVENTO_CUENTA_UNO: "1",
  CREDITOS_POR_SORTEO: "0",
  CREDITOS_POR_ALTA: "0",
  ORGANIZADORA_SORTEOS: "1",
  ORGANIZADORA_DIAS: "10",
  CREDITOS_POR_EVENTO_PAGADO: String(EVENTO),
  CREDITOS_POR_PREMIO_PAGADO: String(PREMIO),
  CREDITOS_POR_EVENTO_DE_GENTE: String(GENTE),
  CREDITOS_POR_FIRMA: String(FIRMA),
  CIERRES_POR_EVENTO: String(CIERRES),
  TOPE_EMPRESA_STROOPS: String(15 * XLM),
};
const PRENDIDO: Partial<Env> = { ...REGLA, APARTAR_PAGADO: "1" };

/** El portero con una red de mentira, una empresa que pagó y gente con lo gratis. */
async function mesa(env: Partial<Env> = PRENDIDO) {
  const { e, ...s } = escena({ sql: sqlDePrueba() });
  const p = await s.portero(env);
  let n = 0;
  /** Una cuenta del libro con esos eventos de ese origen. */
  const conEventos = (origen: "cupon" | "paquete" | "alta" | "campana", eventos = 1, k = Keypair.random()) => {
    const cuenta = k.publicKey();
    e.red.cuentas.set(cuenta, { patrocinador: null, balance: 100_000_000n });
    e.cupos.admitir(cuenta, "admin", e.ahora);
    const ref = origen === "campana" ? `campana:evento-${++n}` : `${origen}:${++n}`;
    e.cupos.otorgar({ usuario: `cuenta:${cuenta}`, cuenta, origen, ref, sorteos: eventos, dias: 10 }, e.ahora);
    return k;
  };
  /** Una empresa que pagó su evento, con sus premios en dólares anunciados. */
  const empresa = (premios = 0, k = Keypair.random()) => {
    conEventos("campana", 1, k);
    e.cupos.apartado?.anotar(`evento-${n}`, premios, true, e.ahora);
    return { k, evento: `evento-${n}` };
  };
  const sellar = async (k: Keypair, ganadores = 1) => {
    const t = s.sello(k, { ganadores });
    return { ...(await p.procesar(t.xdr)), hash: t.hash };
  };
  const evento = async (k: Keypair) => ((await p.cupoDe(k.publicKey())).cuerpo.oficial as { evento: Record<string, unknown> }).evento;
  const apartado = () => e.cupos.apartado?.creditos(e.ahora);
  /**
   * Un pago que hizo el servicio por esa cuenta, como lo anota `pagos-uso.ts`: el premio del sorteo de ese sello o, sin sello, un retiro. El
   * premio de una campaña es un retiro que dice su `evento`: por ahí lo manda su panel.
   */
  const mandarPremio = (k: Keypair, { sello = null, evento = null }: { sello?: string | null; evento?: string | null } = {}) => {
    const forma = sello === null ? "retiro" : "premio";
    const sorteo = String(++n);
    const sql = sqlDe(e.cupos);
    sql.exec("CREATE TABLE IF NOT EXISTS pagos_portero (hash TEXT PRIMARY KEY, forma TEXT NOT NULL, cuenta TEXT NOT NULL, contrato TEXT, sorteo TEXT, creado INTEGER NOT NULL, estado TEXT NOT NULL)");
    if (sello !== null) sql.exec("INSERT OR IGNORE INTO sorteos_de_sellos (sello, contrato, sorteo, draw, ms) VALUES (?, 'C', ?, 'd', ?)", sello, sorteo, e.ahora);
    const suyo = sello === null ? null : String(sql.exec("SELECT sorteo FROM sorteos_de_sellos WHERE sello = ?", sello).toArray()[0]?.sorteo);
    sql.exec("INSERT INTO pagos_portero (hash, forma, cuenta, contrato, sorteo, creado, estado) VALUES (?, ?, ?, ?, ?, ?, 'ok')", `pago-${n}`, forma, k.publicKey(), suyo === null ? null : "C", suyo, e.ahora);
    if (evento !== null) e.cupos.apartado?.anotarEnvio(`pago-${n}`, evento, e.ahora);
  };
  return { ...s, e, p, conEventos, empresa, sellar, evento, apartado, mandarPremio };
}
/** Una huella que nunca es la misma: las de un sello salen al azar, y una de cada 256 ya empieza con ff. */
const otraHuella = (h: string): string => (h.startsWith("ff") ? "00" : "ff") + h.slice(2);
/** Un sello directo en los cupos: para cuando la prueba corre el reloj días, que la transacción de verdad ya habría vencido. */
const reservado = (m: Awaited<ReturnType<typeof mesa>>, k: Keypair, letra: string): boolean =>
  m.e.cupos.reservar(
    { hash: letra.repeat(64), cuenta: k.publicKey(), metodo: "seal", estimado: 100_000, vence: Math.floor(m.e.ahora / 1000) + 60, ganadores: 1 },
    m.e.ahora,
    { maxSellos: 60, maxSorteos: 60, topeGeneral: 15 * XLM, reservaSorteo: 1_236_000, porSorteos: true, evento: { porDia: 12 } },
  ).ok;
const sqlDe = (cupos: object) => (cupos as { sql: ReturnType<typeof sqlDePrueba> }).sql;

describe("la configuración", () => {
  const base = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "cmapp0000000000000000000" };
  it("solo el 1 exacto lo prende, con el evento que cuenta como uno y los seis números bien escritos", () => {
    expect(leerConfig({ ...base, ...PRENDIDO }).apartar).toEqual({ evento: EVENTO, premio: PREMIO, gente: GENTE, firma: FIRMA, cierres: CIERRES, topeRed: 15 * XLM });
    for (const v of [undefined, "", "0", " 1", "1 ", "true"]) expect(leerConfig({ ...base, ...PRENDIDO, APARTAR_PAGADO: v }).apartar, String(v)).toBeNull();
    for (const falta of ["CREDITOS_POR_EVENTO_PAGADO", "CREDITOS_POR_PREMIO_PAGADO", "CREDITOS_POR_EVENTO_DE_GENTE", "CREDITOS_POR_FIRMA", "CIERRES_POR_EVENTO", "TOPE_EMPRESA_STROOPS"] as const) {
      for (const mal of ["", "0", "cien", "99999999999"]) {
        const cfg = leerConfig({ ...base, ...PRENDIDO, [falta]: mal });
        expect([cfg.apartar, cfg.faltaAltas.includes("apartar-pagado")], `${falta}=${mal}`).toEqual([null, true]);
      }
    }
    expect(leerConfig({ ...base, ...PRENDIDO, EVENTO_CUENTA_UNO: "0" }).faltaAltas).toContain("apartar-pagado");
    expect(leerConfig({ ...base, ...REGLA }).faltaAltas).not.toContain("apartar-pagado");
    expect(leerConfig({ ...PRENDIDO, RED: "testnet", ALTAS: "1" }).apartar).toBeNull();
    // Sin las tablas de los eventos no hay cierres que contar.
    expect(segunSusTablas(leerConfig({ ...base, ...PRENDIDO }), false).apartar).toBeNull();
  });
});

describe("con los créditos justos para lo pagado", () => {
  it("un gratis se rechaza y un pagado sella", async () => {
    const m = await mesa();
    const gratis = m.conEventos("cupon");
    const { k } = m.empresa();
    m.e.creditos = EVENTO;
    expect(await m.sellar(gratis)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect(m.quedan(gratis)).toBe(1);
    expect(await m.sellar(k)).toMatchObject({ estado: 200 });
    expect(m.quedan(k)).toBe(0);
  });

  it("se sabe antes del toque: /cupo dice que lo gratis hoy no entra y que lo pagado sí", async () => {
    const m = await mesa();
    const gratis = m.conEventos("cupon");
    const { k } = m.empresa();
    m.e.creditos = PISO_BASE + EVENTO + FIRMA;
    expect(await m.evento(gratis)).toMatchObject({ lugar: true });
    m.e.creditos -= 1;
    expect(await m.evento(gratis)).toMatchObject({ lugar: false });
    expect(await m.evento(k)).toMatchObject({ lugar: true, empresa: { cierres: CIERRES } });
    // Lo que entiende el sitio: la tecla no lo deja tocar.
    const leido = leerCupo(200, (await m.p.cupoDe(gratis.publicKey())).cuerpo, "mainnet");
    if (leido.rige !== "portero" || !leido.oficial?.evento) throw new Error("sin-evento");
    expect(loDeEstaTanda(leido.oficial.evento, 1, 1, m.e.ahora).que).toBe("sin-lugar");
    // A quien se le dijo que sí un momento antes no se le dice que no después de firmar: el colchón es para eso.
    expect(await m.sellar(gratis)).toMatchObject({ estado: 200 });
  });

  it("dos gratis a la vez no usan lo mismo: entra uno solo", async () => {
    const m = await mesa();
    const [ana, beto] = [m.conEventos("cupon"), m.conEventos("cupon")];
    m.empresa();
    const leido = m.e.ahora - 1;
    m.e.saldo = async () => ({ ok: true, disponibles: EVENTO + FIRMA, leido });
    const estados = (await Promise.all([m.sellar(ana), m.sellar(beto)])).map((r) => r.estado);
    expect(estados.sort()).toEqual([200, 503]);
  });

  it("dos pagados a la vez con un solo evento: gastan uno, y no se aparta dos veces", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    expect((await Promise.all([m.sellar(k), m.sellar(k)])).map((r) => r.estado)).toEqual([200, 200]);
    expect(m.quedan(k)).toBe(0);
    expect(m.apartado()).toMatchObject({ eventos: (EVENTO * 2) / CIERRES });
  });

  it("quien tiene gratis y pagados sella con lo pagado cuando lo gratis no entra", async () => {
    const m = await mesa();
    const k = m.conEventos("cupon");
    m.conEventos("paquete", 1, k);
    m.empresa();
    m.e.creditos = EVENTO + GENTE;
    expect(await m.sellar(k)).toMatchObject({ estado: 200 });
    expect(sqlDe(m.e.cupos).exec("SELECT origen, usados FROM derechos WHERE cuenta = ? ORDER BY id", k.publicKey()).toArray()).toEqual([
      { origen: "cupon", usados: 0 },
      { origen: "paquete", usados: 1 },
    ]);
  });

  it("sin saber el saldo, lo gratis espera solo si hay algo pagado, y lo pagado sigue", async () => {
    const m = await mesa();
    const gratis = m.conEventos("cupon", 3);
    m.e.saldo = async () => ({ ok: false });
    expect(await m.sellar(gratis)).toMatchObject({ estado: 200 });
    const { k } = m.empresa();
    expect(await m.sellar(m.conEventos("cupon"))).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect(await m.sellar(k)).toMatchObject({ estado: 200 });
  });

  it("con el proveedor sin contestar hace rato vale el último saldo que se supo: lo gratis sigue si sobraban créditos", async () => {
    const m = await mesa();
    const gratis = m.conEventos("cupon", 3);
    const { k } = m.empresa();
    const viejo = (disponibles: number) => (m.e.saldo = async () => ({ ok: true, disponibles, leido: m.e.ahora - DIA_MS, viejo: true }));
    viejo(EVENTO + FIRMA + PISO_BASE);
    expect(await m.sellar(gratis)).toMatchObject({ estado: 200 });
    // Cerca de lo apartado no se arriesga, y lo que falta para la noche no se da por sabido con un saldo de ayer.
    viejo(EVENTO + PISO_BASE);
    expect(await m.sellar(m.conEventos("cupon"))).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    viejo(0);
    expect((await m.evento(k)).empresa).toEqual({ cierres: CIERRES });
    expect(await m.sellar(k)).toMatchObject({ estado: 200 });
  });

  it("lo que se compró con el alta es pagado, como un paquete: aparta lo suyo y sella con lo justo", async () => {
    const m = await mesa();
    const k = m.conEventos("alta");
    m.empresa();
    expect(m.apartado()).toMatchObject({ gente: GENTE });
    m.e.creditos = EVENTO + GENTE;
    expect(await m.sellar(k)).toMatchObject({ estado: 200 });
    expect(m.e.cupos.prometido(m.e.ahora).sorteos).toBe(0);
  });

  it("un evento gratis que ya empezó no se corta entre un sorteo y el que sigue, y abrir otro sí espera", async () => {
    const m = await mesa();
    const k = m.conEventos("cupon", 3);
    expect((await m.sellar(k)).estado).toBe(200);
    m.empresa();
    m.e.creditos = EVENTO;
    // Se sabe antes del toque, y el toque hace lo mismo.
    expect(await m.evento(k)).toMatchObject({ lugar: true, abierto: { lleva: 1, quedan: 1 } });
    expect(((await m.evento(k)).usa as unknown[])[0]).toMatchObject({ usa: 0 });
    expect((await m.sellar(k)).estado).toBe(200);
    expect(m.quedan(k)).toBe(2);
    // Lleno, el que sigue abriría otro con lo que es de quien pagó.
    expect(await m.evento(k)).toMatchObject({ lugar: false });
    expect(await m.sellar(k)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect(await m.sellar(m.conEventos("cupon"))).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
  });

  it("lo que le falta a un evento gratis en curso se guarda antes de dejar abrir otro", async () => {
    const m = await mesa();
    const [ana, beto] = [m.conEventos("cupon"), m.conEventos("cupon")];
    expect((await m.sellar(ana)).estado).toBe(200);
    m.empresa();
    m.e.creditos = PISO_BASE + EVENTO + 2 * FIRMA - 1;
    expect(await m.evento(beto)).toMatchObject({ lugar: false });
    m.e.creditos += 1;
    expect(await m.evento(beto)).toMatchObject({ lugar: true });
    // Usado lo de Ana, ya no hay nada que guardarle.
    expect((await m.sellar(ana)).estado).toBe(200);
    m.e.creditos -= FIRMA;
    expect(await m.evento(beto)).toMatchObject({ lugar: true });
  });

  it("lo que ya se selló siempre se puede sortear, también lo gratis", async () => {
    const m = await mesa();
    const gratis = m.conEventos("cupon");
    const uno = await m.sellar(gratis);
    expect(uno.estado).toBe(200);
    m.empresa();
    m.e.creditos = 0;
    const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 15 * XLM, reservaSorteo: 1_236_000, porSorteos: true, soloPagado: true };
    expect(m.e.cupos.reservar({ hash: "d".repeat(64), cuenta: gratis.publicKey(), metodo: "draw", estimado: 900_000, vence: m.e.ahora / 1000 + 60, selloHash: uno.hash }, m.e.ahora, lim).ok).toBe(true);
  });
});

describe("lo apartado se suelta", () => {
  it("al usar: cada cierre suelta su parte, y al terminar el evento no queda nada", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    expect(m.apartado()).toEqual({ eventos: EVENTO, premios: 0, gente: 0, total: EVENTO });
    for (let i = 1; i <= CIERRES; i++) {
      expect((await m.sellar(k)).estado).toBe(200);
      // Sin más cierres queda lo de una firma: la de grabar el sorteo de esa lista.
      expect(m.apartado()?.total, `cierre ${i}`).toBe(Math.max(FIRMA, (EVENTO * (CIERRES - i)) / CIERRES));
    }
    const otro = m.empresa();
    await m.sellar(otro.k);
    m.e.ahora += EVENTO_MS;
    expect(m.apartado()?.total).toBe(0);
  });

  it("la firma para grabar el sorteo se suelta al grabarlo, también la de lo que alguien compró para su gente", async () => {
    const m = await mesa();
    const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 15 * XLM, reservaSorteo: 1_236_000, porSorteos: true };
    for (const [k, veces, de] of [[m.empresa().k, CIERRES, "eventos"], [m.conEventos("paquete"), 2, "gente"]] as const) {
      let ultimo = "";
      for (let i = 0; i < veces; i++) ultimo = (await m.sellar(k)).hash;
      expect(m.apartado()?.[de]).toBe(FIRMA);
      expect(m.e.cupos.reservar({ hash: otraHuella(ultimo), cuenta: k.publicKey(), metodo: "draw", estimado: 100_000, vence: m.e.ahora / 1000 + 60, selloHash: ultimo }, m.e.ahora, lim).ok).toBe(true);
      expect(m.apartado()?.[de]).toBe(0);
    }
  });

  it("al devolver", async () => {
    const m = await mesa();
    const altas = new Altas(sqlDe(m.e.cupos), m.e.cupos);
    const usada = m.empresa(3);
    const sinUsar = m.empresa(2);
    await m.sellar(usada.k);
    for (const { k, evento } of [usada, sinUsar]) expect(altas.devolverOrganizadora({ cuenta: k.publicKey(), evento, ref: "falla" }, m.e.ahora)).toMatchObject({ ok: true });
    m.e.ahora += 1;
    expect(m.apartado()?.total).toBe(0);
  });

  it("al vencer sin usarse", async () => {
    const m = await mesa();
    m.empresa(3);
    m.conEventos("paquete", 2);
    expect(m.apartado()).toEqual({ eventos: EVENTO, premios: 3 * PREMIO, gente: 2 * GENTE, total: EVENTO + 3 * PREMIO + 2 * GENTE });
    m.e.ahora += 10 * DIA_MS;
    expect(m.apartado()?.total).toBe(0);
  });

  it("un sello que la red no tomó vuelve a apartar el evento entero", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    const { hash } = await m.sellar(k);
    m.e.cupos.devolver(hash, m.e.ahora);
    expect(m.apartado()?.total).toBe(EVENTO);
  });

  it("los premios: cada envío suelta uno, y los que nadie abrió se sueltan a los 7 días", async () => {
    const m = await mesa();
    const { k, evento } = m.empresa(3);
    await m.sellar(k);
    expect(m.apartado()?.premios).toBe(3 * PREMIO);
    m.e.ahora += 1000;
    m.mandarPremio(k, { evento });
    expect(m.apartado()?.premios).toBe(2 * PREMIO);
    expect(m.e.cupos.apartado?.premiosDe(k.publicKey(), m.e.ahora)).toBe(2 * PREMIO);
    m.e.ahora += DIAS_DEL_PREMIO * DIA_MS;
    expect(m.apartado()?.premios).toBe(0);
  });

  it("un envío no suelta el premio de dos eventos de la misma empresa, y suelta el de su sorteo", async () => {
    const m = await mesa();
    const { k } = m.empresa(1);
    // Con sus cuatro cierres usados, el sello que sigue abre el otro.
    for (let i = 0; i < CIERRES; i++) expect((await m.sellar(k)).estado).toBe(200);
    const segundo = m.empresa(2, k);
    const { hash, estado } = await m.sellar(k);
    expect(estado).toBe(200);
    m.e.ahora += 1000;
    for (let i = 0; i < 3; i++) m.mandarPremio(k, { evento: segundo.evento });
    // Los dos del segundo. El del primero sigue apartado, aunque se mande otro de más.
    expect(m.apartado()?.premios).toBe(PREMIO);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("mandar el premio de otro sorteo, sellado con lo que pagó la campaña antes de su noche, no suelta lo de la campaña", async () => {
    const m = await mesa();
    const { k, evento } = m.empresa(2);
    // Un sorteo cualquiera, días antes: gasta el evento de la campaña, y su premio se paga con Pagar premio.
    const { hash } = await m.sellar(k);
    expect(m.quedan(k)).toBe(0);
    m.e.ahora += 1000;
    m.mandarPremio(k, { sello: hash });
    expect(m.apartado()?.premios).toBe(2 * PREMIO);
    m.mandarPremio(k, { evento });
    expect(m.apartado()?.premios).toBe(PREMIO);
  });

  it("con dos campañas pagadas, hacer primero la segunda no suelta los premios de la que todavía no se hizo", async () => {
    const m = await mesa();
    const { k, evento: a } = m.empresa(2);
    m.e.ahora += 1000;
    // La que se hace primero lleva el premio en mano, y su sello gasta lo de la otra, que vence antes.
    m.empresa(0, k);
    expect((await m.sellar(k)).estado).toBe(200);
    m.e.ahora += DIAS_DEL_PREMIO * DIA_MS + EVENTO_MS;
    expect(m.apartado()?.premios).toBe(2 * PREMIO);
    // La noche de la primera: los días corren desde ese sello.
    expect(reservado(m, k, "a")).toBe(true);
    expect(m.quedan(k)).toBe(0);
    m.e.ahora += DIAS_DEL_PREMIO * DIA_MS - 1;
    expect(m.apartado()?.premios).toBe(2 * PREMIO);
    m.mandarPremio(k, { evento: a });
    expect(m.apartado()?.premios).toBe(PREMIO);
    m.e.ahora += 1;
    expect(m.apartado()?.premios).toBe(0);
  });

  it("si el sorteo de la campaña volvió en otro derecho, sus premios siguen apartados hasta que se use y 7 días más", async () => {
    const m = await mesa();
    const { k } = m.empresa(2);
    const sql = sqlDe(m.e.cupos);
    const { hash } = await m.sellar(k);
    // Como lo deja la devolución de un sello que entró tarde, con el derecho por vencer.
    const { id, vence } = sql.exec("SELECT id, vence FROM derechos WHERE cuenta = ?", k.publicKey()).toArray()[0] as { id: number; vence: number };
    sql.exec("UPDATE uso SET estado = 'fallo' WHERE hash = ?", hash);
    sql.exec("DELETE FROM consumos WHERE hash = ?", hash);
    sql.exec("DELETE FROM eventos_tandas");
    sql.exec("DELETE FROM eventos");
    m.e.ahora = Number(vence) - 1000;
    m.e.cupos.otorgar({ usuario: `cuenta:${k.publicKey()}`, cuenta: k.publicKey(), origen: "campana", ref: `devuelto:${hash}:${id}`, sorteos: 1, dias: 1 }, m.e.ahora);
    m.e.ahora += 2000;
    expect(m.apartado()).toMatchObject({ eventos: EVENTO, premios: 2 * PREMIO });
    expect(reservado(m, k, "a")).toBe(true);
    m.e.ahora += DIAS_DEL_PREMIO * DIA_MS - 1;
    expect(m.apartado()?.premios).toBe(2 * PREMIO);
    m.e.ahora += 1;
    expect(m.apartado()?.premios).toBe(0);
  });

  it("un retiro que no dice de qué campaña es no suelta nada, y el de otra cuenta tampoco", async () => {
    const m = await mesa();
    const { k, evento } = m.empresa(2);
    await m.sellar(k);
    m.e.ahora += 1000;
    m.mandarPremio(k);
    m.mandarPremio(k, { evento: "evento-de-otro" });
    m.mandarPremio(Keypair.random(), { evento });
    expect(m.apartado()?.premios).toBe(2 * PREMIO);
  });

  it("mandar el premio de otro sorteo no suelta lo de un evento pagado que todavía no se hizo", async () => {
    for (const origen of ["cupon", "paquete"] as const) {
      const m = await mesa();
      const { k, evento } = m.empresa(2);
      // Una con dos eventos: el sorteo que sella hoy sale de otro lado, y el pagado queda para otro día.
      const otro = m.conEventos(origen, 1, k);
      sqlDe(m.e.cupos).exec("UPDATE derechos SET vence = vence + 1 WHERE origen = 'campana'");
      const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 15 * XLM, reservaSorteo: 1_236_000, porSorteos: true };
      const sello = "c".repeat(64);
      // Sin la regla del evento, un sello gasta lo que vence primero.
      expect(m.e.cupos.reservar({ hash: sello, cuenta: otro.publicKey(), metodo: "seal", estimado: 100_000, vence: m.e.ahora / 1000 + 60, ganadores: 1 }, m.e.ahora, lim).ok).toBe(true);
      expect(m.apartado()?.eventos, origen).toBe(EVENTO);
      m.e.ahora += 1000;
      m.mandarPremio(k, { sello });
      m.mandarPremio(k);
      expect(m.apartado(), origen).toMatchObject({ eventos: EVENTO, premios: 2 * PREMIO });
      m.mandarPremio(k, { evento });
      expect(m.apartado(), origen).toMatchObject({ eventos: EVENTO, premios: PREMIO });
    }
  });

  it("si la campaña se sorteó en un evento gratis de esa noche, mandar sus premios también los suelta, y el pagado sigue sin usar", async () => {
    const m = await mesa();
    const k = m.conEventos("cupon");
    const ensayo = await m.sellar(k);
    m.e.ahora += 1000;
    const { evento } = m.empresa(2, k);
    await m.sellar(k);
    expect(m.quedan(k)).toBe(1);
    m.e.ahora += 1000;
    // El premio de un sorteo de antes de pagar no es de esta campaña.
    m.mandarPremio(k, { sello: ensayo.hash });
    expect(m.apartado()).toMatchObject({ eventos: EVENTO, premios: 2 * PREMIO });
    m.mandarPremio(k, { evento });
    m.mandarPremio(k, { evento });
    expect(m.apartado()).toMatchObject({ eventos: EVENTO, premios: 0 });
  });

  it("si el primer sello falló y el reintento entró en el mismo evento, los días corren desde el reintento", async () => {
    const m = await mesa();
    const { k } = m.empresa(1);
    const { hash } = await m.sellar(k);
    sqlDe(m.e.cupos).exec("UPDATE uso SET estado = 'fallo' WHERE hash = ?", hash);
    m.e.ahora += 1000;
    expect((await m.sellar(k)).estado).toBe(200);
    expect(m.quedan(k)).toBe(0);
    m.e.ahora += DIAS_DEL_PREMIO * DIA_MS - 1;
    expect(m.apartado()?.premios).toBe(PREMIO);
    m.e.ahora += 1;
    expect(m.apartado()?.premios).toBe(0);
  });

  it("si el evento pagado se gastó en una prueba, los días de sus premios corren desde el día de su sorteo", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    const sorteo = m.e.ahora + 6 * DIA_MS;
    m.conEventos("campana", 1, k);
    m.e.cupos.apartado?.anotar("evento-2", 2, true, m.e.ahora, sorteo);
    expect(reservado(m, k, "a")).toBe(true);
    for (let i = 0; i < CIERRES; i++) reservado(m, k, String(i));
    expect(m.quedan(k)).toBe(0);
    m.e.ahora = sorteo + DIAS_DEL_PREMIO * DIA_MS - 1;
    expect(m.apartado()?.premios).toBe(2 * PREMIO);
    m.e.ahora += 1;
    expect(m.apartado()?.premios).toBe(0);
    // Una fecha que no puede ser no lo deja apartado de más.
    const n = await mesa();
    const otro = n.empresa();
    n.conEventos("campana", 1, otro.k);
    n.e.cupos.apartado?.anotar("evento-2", 2, true, n.e.ahora, n.e.ahora + 365 * DIA_MS);
    expect(sqlDe(n.e.cupos).exec("SELECT sorteo FROM apartados WHERE evento = 'evento-2'").toArray()).toEqual([{ sorteo: null }]);
  });

  it("un evento que gastó uno de la empresa y uno comprado se aparta una sola vez", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    m.conEventos("paquete", 1, k);
    expect((await m.sellar(k, 60)).estado).toBe(200);
    expect(m.quedan(k)).toBe(0);
    expect(m.apartado()).toMatchObject({ eventos: (EVENTO * (CIERRES - 1)) / CIERRES, gente: 0 });
  });

  it("lo sellado justo antes de vencer guarda sus premios los 7 días enteros, y lo de más atrás ni se lee", async () => {
    const m = await mesa();
    const { k } = m.empresa(1);
    const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 15 * XLM, reservaSorteo: 1_236_000, porSorteos: true, evento: { porDia: 12 } };
    const sellar = (hash: string) => m.e.cupos.reservar({ hash: hash.repeat(64), cuenta: k.publicKey(), metodo: "seal", estimado: 100_000, vence: Math.floor(m.e.ahora / 1000) + 60, ganadores: 1 }, m.e.ahora, lim).ok;
    m.e.ahora += 10 * DIA_MS - 1;
    expect(sellar("a")).toBe(true);
    m.e.ahora += EVENTO_MS - 1000;
    expect(sellar("b")).toBe(true);
    m.e.ahora += DIAS_DEL_PREMIO * DIA_MS - 1;
    expect(m.apartado()?.premios).toBe(PREMIO);
    m.e.ahora += 1;
    expect(m.apartado()?.premios).toBe(0);
    // Se busca por derecho en cada pregunta: con su índice.
    expect(sqlDe(m.e.cupos).exec("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'consumos_derecho'").toArray()).toHaveLength(1);
  });

  it("el mismo evento anotado dos veces aparta una, con los premios de la vez que anunció más", () => {
    const e = escena().e;
    e.cupos.usarApartado(leerConfig({ RED: "mainnet", ALTAS: "1", ...PRENDIDO }).apartar);
    const g = Keypair.random().publicKey();
    e.cupos.otorgar({ usuario: `cuenta:${g}`, cuenta: g, origen: "campana", ref: "campana:uno", sorteos: 1, dias: 10 }, e.ahora);
    const a = e.cupos.apartado as Apartado;
    a.anotar("uno", null, true, e.ahora);
    expect(a.creditos(e.ahora).premios).toBe(0);
    a.anotar("uno", 0, false, e.ahora);
    expect(a.creditos(e.ahora).premios).toBe(0);
    for (const [premios, quedan] of [[2, 2], [5, 5], [3, 5], [null, 5]] as const) {
      a.anotar("uno", premios, false, e.ahora);
      expect(a.creditos(e.ahora)).toMatchObject({ eventos: EVENTO, premios: quedan * PREMIO });
    }
  });
});

describe("los cierres de lista de un evento de empresa", () => {
  it("son cuatro por el proveedor, y se dice cuántos quedan", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    expect(await m.evento(k)).toMatchObject({ tandas: CIERRES, deCampana: true, empresa: { cierres: CIERRES } });
    for (let i = 1; i <= CIERRES; i++) {
      expect((await m.sellar(k)).estado, `cierre ${i}`).toBe(200);
      const { empresa } = await m.evento(k);
      expect(empresa).toEqual(i < CIERRES ? { cierres: CIERRES - i } : undefined);
    }
    expect(await m.sellar(k)).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-sorteos" } });
  });

  it("si lo estrena la llave, por el proveedor entran los mismos cuatro", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    const ana = `v1:${"a".repeat(64)}`;
    const sql = sqlDe(m.e.cupos);
    sql.exec("CREATE TABLE IF NOT EXISTS uniones (usuario TEXT PRIMARY KEY, persona TEXT NOT NULL, cuenta TEXT, via TEXT NOT NULL, creado INTEGER NOT NULL)");
    sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES (?, ?, ?, 'correo', ?)", `cuenta:${k.publicKey()}`, ana, k.publicKey(), m.e.ahora);
    const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 15 * XLM, reservaSorteo: 1_236_000, evento: { porDia: 12 } };
    expect(m.e.cupos.reservar({ hash: "b".repeat(64), cuenta: "C".padEnd(56, "A"), metodo: "seal", estimado: 100_000, vence: m.e.ahora / 1000 + 60, ganadores: 1, titular: ana }, m.e.ahora, lim).ok).toBe(true);
    expect(m.quedan(k)).toBe(0);
    expect(sql.exec("SELECT max_sin_llave AS max FROM eventos").toArray()).toEqual([{ max: CIERRES }]);
    // El sello de la llave no sale de la bolsa de los eventos de empresa.
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).gasto24h).toBe(0);
  });

  it("lo pagado antes de prenderla conserva lo suyo: sus tres eventos y sus ocho cierres", async () => {
    const m = await mesa();
    const k = m.conEventos("campana", 3);
    expect(m.apartado()?.eventos).toBe(3 * EVENTO);
    expect(await m.evento(k)).toMatchObject({ tandas: 8, empresa: { cierres: 8 } });
    for (let i = 0; i < 8; i++) expect((await m.sellar(k)).estado).toBe(200);
    expect(m.quedan(k)).toBe(2);
  });
});

describe("la bolsa de red de los eventos pagados", () => {
  const CARA = Math.round(0.8 * XLM);

  it("una noche cara pagada no deja sin red a los demás, ni al revés", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(2 * XLM), TOPE_EMPRESA_STROOPS: String(6 * XLM) });
    const { k } = m.empresa();
    const gratis = m.conEventos("cupon", 5);
    m.e.red.simulacion = { ok: true, minResourceFee: CARA };
    while ((await m.sellar(k)).estado === 200);
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).gasto24h).toBeGreaterThan(2 * XLM);
    expect(m.e.cupos.gastoDeLaVentana(m.e.ahora) + m.e.cupos.reservadoParaSorteos(m.e.ahora)).toBe(0);
    m.e.red.simulacion = { ok: true, minResourceFee: 40_000 };
    expect((await m.sellar(gratis)).estado).toBe(200);
    // Al revés: con el tope general lleno, otra empresa sella igual.
    const n = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(2 * XLM) });
    const lleno = n.conEventos("cupon", 40);
    n.e.red.simulacion = { ok: true, minResourceFee: 3_000_000 };
    let r = await n.sellar(lleno);
    while (r.estado === 200) r = await n.sellar(lleno);
    expect(r.cuerpo).toMatchObject({ motivo: "fondo" });
    expect((await n.sellar(n.empresa().k)).estado).toBe(200);
  });

  it("con un evento gratis abierto, la red cara no gasta el pagado sin avisar: entra donde se dijo antes del toque, con la bolsa de la empresa", async () => {
    const m = await mesa();
    const k = m.conEventos("cupon");
    expect((await m.sellar(k)).estado).toBe(200);
    m.empresa(0, k);
    m.e.red.simulacion = { ok: true, minResourceFee: CARA };
    expect(await m.evento(k)).toMatchObject({ abierto: { lleva: 1, quedan: 1 }, empresa: { cierres: CIERRES } });
    expect(((await m.evento(k)).usa as unknown[])[0]).toMatchObject({ usa: 0 });
    const { hash, estado } = await m.sellar(k);
    expect(estado).toBe(200);
    expect(m.quedan(k)).toBe(1);
    expect(m.e.cupos.apartado?.esDeEmpresa(hash)).toBe(true);
    // Lleno el gratis, el que sigue abre el pagado, y eso también lo dijo.
    expect(await m.evento(k)).toMatchObject({ deCampana: true });
    expect((await m.sellar(k)).estado).toBe(200);
    expect(m.quedan(k)).toBe(0);
  });

  it("con la bolsa de lo gratis llena, quien pagó y tiene un evento gratis abierto sella igual, sin gastar lo que pagó", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(2 * XLM) });
    const [k, otro] = [m.conEventos("cupon"), m.conEventos("cupon")];
    expect((await m.sellar(k)).estado).toBe(200);
    expect((await m.sellar(otro)).estado).toBe(200);
    m.empresa(0, k);
    m.p.ajustar("tope_general_stroops", 1);
    expect(await m.evento(otro)).toMatchObject({ lugar: false });
    expect(await m.sellar(otro)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    const antes = await m.evento(k);
    expect(antes).toMatchObject({ lugar: true });
    expect(antes.empresa).toEqual({ cierres: CIERRES });
    expect((await m.sellar(k)).estado).toBe(200);
    expect(m.quedan(k)).toBe(1);
  });

  it("una noche cara, el primer cierre de cada empresa que pagó entra: nadie aparta la tanda que sigue, y lleno lo suyo sale de la general", async () => {
    const m = await mesa();
    m.e.red.simulacion = { ok: true, minResourceFee: CARA };
    const empresas = Array.from({ length: 9 }, () => m.empresa().k);
    expect(m.e.cupos.redDeEmpresa(m.e.ahora)).toMatchObject({ gasto24h: 0, vendido: 9 * CIERRE_CARO });
    for (const [i, k] of empresas.entries()) expect((await m.sellar(k)).estado, `empresa ${i + 1}`).toBe(200);
    const { gasto24h, tope } = m.e.cupos.redDeEmpresa(m.e.ahora);
    expect(gasto24h).toBeLessThanOrEqual(tope);
    expect(m.e.cupos.gastoDeLaVentana(m.e.ahora)).toBeGreaterThan(0);
    // Volver a cerrar también sale de cualquiera de las dos, y espera solo cuando no cabe en ninguna.
    let otra = 0;
    while ((await m.sellar(empresas[Math.floor(otra / 3)] as Keypair)).estado === 200) otra++;
    expect(otra).toBeGreaterThan(0);
    const uno = m.e.cupos.redDeEmpresa(m.e.ahora).gasto24h / 5;
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).tope - m.e.cupos.redDeEmpresa(m.e.ahora).gasto24h).toBeLessThan(uno);
    expect(15 * XLM - m.e.cupos.gastoDeLaVentana(m.e.ahora) - m.e.cupos.reservadoParaSorteos(m.e.ahora)).toBeLessThan(uno);
  });

  it("una noche cara, lo que dice /cupo antes del toque es lo que hace el sello, también cuando sale de la general", async () => {
    const m = await mesa();
    const [una, otra] = [m.empresa().k, m.empresa().k];
    m.e.red.simulacion = { ok: true, minResourceFee: CARA };
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 1);
    expect((await m.sellar(una)).estado).toBe(200);
    const uno = m.e.cupos.gastoDeLaVentana(m.e.ahora) + m.e.cupos.reservadoParaSorteos(m.e.ahora);
    // Entra el sello con lo que se guarda siempre para un sorteo, y no con lo que cuesta esta noche.
    m.p.ajustar("tope_general_stroops", 2 * uno - 1);
    expect(await m.evento(otra)).toMatchObject({ lugar: false, empresa: { falta: "red" } });
    expect(await m.sellar(otra)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    // Entra justo como está la red ahora. Si sube más, no: por eso ya se avisa que falta.
    m.p.ajustar("tope_general_stroops", 2 * uno);
    expect(await m.evento(otra)).toMatchObject({ lugar: true, empresa: { cierres: CIERRES, falta: "red" } });
    expect((await m.sellar(otra)).estado).toBe(200);
  });

  it("si la red sube esa noche, lo barato de la mañana no hace decir que hay lugar", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(4 * XLM), TOPE_EMPRESA_STROOPS: String(XLM) });
    const [una, otra] = [m.empresa().k, m.empresa().k];
    const gente = m.conEventos("paquete");
    for (let i = 0; i < CIERRES - 1; i++) expect((await m.sellar(una)).estado).toBe(200);
    expect((await m.evento(otra)).empresa).toEqual({ cierres: CIERRES });
    m.e.ahora += 1000;
    // Lo que alguien compró para su gente gasta caro de la general, y para la que falta ya no alcanza.
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    expect((await m.sellar(gente)).estado).toBe(200);
    expect(await m.evento(otra)).toMatchObject({ lugar: false, empresa: { falta: "red" } });
    expect(await m.sellar(otra)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
  });

  it("lo gratis no gasta en la general el primer cierre de lo vendido que no entra en la bolsa de empresa, y esa noche cara entran todos", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(2 * CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(2 * CIERRE_CARO) });
    const empresas = Array.from({ length: 3 }, () => m.empresa().k);
    m.e.red.simulacion = { ok: true, minResourceFee: 3_000_000 };
    let entraron = 0;
    let r = await m.sellar(m.conEventos("cupon"));
    for (; r.estado === 200 && entraron < 60; entraron++) r = await m.sellar(m.conEventos("cupon"));
    // Lo gratis entró mientras había lugar, y se frenó con un cierre caro entero todavía libre.
    expect(entraron).toBeGreaterThan(2);
    expect(r).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    expect(2 * CIERRE_CARO - m.e.cupos.gastoDeLaVentana(m.e.ahora) - m.e.cupos.reservadoParaSorteos(m.e.ahora)).toBeGreaterThanOrEqual(CIERRE_CARO);
    // Se dijo antes del toque.
    expect(await m.evento(m.conEventos("cupon"))).toMatchObject({ lugar: false });
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    for (const [i, k] of empresas.entries()) expect((await m.sellar(k)).estado, `empresa ${i + 1}`).toBe(200);
  });

  it("si todo lo vendido entra en la bolsa de empresa, lo gratis usa la general entera", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(2 * CIERRE_CARO) });
    m.empresa();
    m.empresa();
    expect(await m.evento(m.conEventos("cupon"))).toMatchObject({ lugar: true });
    expect((await m.sellar(m.conEventos("cupon"))).estado).toBe(200);
    m.empresa();
    expect(await m.evento(m.conEventos("cupon"))).toMatchObject({ lugar: false });
  });

  it("lo que se vende es lo que después entra: con todo lo que cabía vendido y lo gratis usando el resto, una noche cara cierran todas", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(4 * CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(2 * CIERRE_CARO) });
    const lim = { topeGeneral: 4 * CIERRE_CARO };
    const enCurso = m.conEventos("cupon");
    expect((await m.sellar(enCurso)).estado).toBe(200);
    const empresas: Keypair[] = [];
    while (m.e.cupos.cabeOtroEventoEnLaRed(m.e.ahora, lim)) empresas.push(m.empresa().k);
    expect(empresas).toHaveLength(5);
    // El evento gratis que ya había empezado usa el lugar que se le guardó, y lo gratis sigue mientras sobre.
    expect(await m.evento(enCurso)).toMatchObject({ lugar: true, abierto: { quedan: 1 } });
    expect((await m.sellar(enCurso)).estado).toBe(200);
    m.e.red.simulacion = { ok: true, minResourceFee: 1_000_000 };
    let r = await m.sellar(m.conEventos("cupon"));
    let entraron = 0;
    for (; r.estado === 200 && entraron < 60; entraron++) r = await m.sellar(m.conEventos("cupon"));
    expect(entraron).toBeGreaterThan(0);
    expect(r).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    for (const [i, k] of empresas.entries()) expect((await m.sellar(k)).estado, `empresa ${i + 1}`).toBe(200);
  });

  it("lo que alguien compró para su gente no deja ese lugar, y un evento gratis que ya empezó usa el que guardó al abrir", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(CIERRE_CARO) });
    const k = m.conEventos("cupon", 2);
    const gente = m.conEventos("paquete");
    expect((await m.sellar(k)).estado).toBe(200);
    expect((await m.sellar(gente)).estado).toBe(200);
    for (let i = 0; i < 3; i++) m.empresa();
    expect(await m.evento(k)).toMatchObject({ lugar: true, abierto: { quedan: 1 } });
    expect((await m.sellar(k)).estado).toBe(200);
    // Usado lo suyo, abrir otro espera como cualquiera.
    for (const gratis of [k, m.conEventos("cupon")]) {
      expect(await m.evento(gratis)).toMatchObject({ lugar: false });
      expect(await m.sellar(gratis)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    }
    // A quien no le queda ninguno no se le dice que no hay lugar: lo que le falta es un evento, y ese lo puede comprar.
    const sinNada = Keypair.random();
    m.e.cupos.admitir(sinNada.publicKey(), "admin", m.e.ahora);
    expect(await m.evento(sinNada)).toMatchObject({ lugar: true });
    for (const pagado of [gente, m.conEventos("paquete")]) {
      expect(await m.evento(pagado)).toMatchObject({ lugar: true });
      expect((await m.sellar(pagado)).estado).toBe(200);
    }
  });

  /** Lo que guarda la mesa para el sorteo de cada sello. */
  const RESERVA = 82_000;
  /** El sorteo de esa lista, directo en los cupos, con los topes de la mesa. */
  const sortearLista = (m: Awaited<ReturnType<typeof mesa>>, k: Keypair, sello: string, letra: string, estimado: number, topeGeneral: number) =>
    m.e.cupos.reservar({ hash: letra.repeat(64), cuenta: k.publicKey(), metodo: "draw", estimado, vence: m.e.ahora / 1000 + 60, selloHash: sello }, m.e.ahora, { maxSellos: 60, maxSorteos: 60, topeGeneral, reservaSorteo: RESERVA, porSorteos: true }).ok;

  it("una noche cara, los sorteos de listas gratis usan de las dos bolsas solo lo que sobra: no le sacan el primer cierre a quien pagó", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(15 * XLM), TOPE_EMPRESA_STROOPS: String(2 * CIERRE_CARO) });
    const gratis = [];
    for (let i = 0; i < 5; i++) {
      const k = m.conEventos("cupon");
      gratis.push({ k, sello: (await m.sellar(k)).hash });
    }
    const empresas = [m.empresa().k, m.empresa().k, m.empresa().k];
    const caro = CIERRE_CARO / 2;
    // La general está llena: en la de empresa hay lugar justo para dos primeros cierres, y ninguno sale de ahí.
    for (const [i, g] of gratis.entries()) expect(sortearLista(m, g.k, g.sello, String(i), caro, 1), `gratis ${i}`).toBe(false);
    // Con la general en lo justo para el tercero, tampoco lo gasta un sorteo gratis.
    const lleva = m.e.cupos.gastoDeLaVentana(m.e.ahora) + m.e.cupos.reservadoParaSorteos(m.e.ahora) + m.e.cupos.eventos.apartado(false, m.e.ahora);
    const justo = lleva + CIERRE_CARO;
    const uno = gratis[0] as (typeof gratis)[number];
    expect(sortearLista(m, uno.k, uno.sello, "0", caro, justo)).toBe(false);
    // Lo que cabe en lo que guardó su sello entra siempre, y lo que sobra también.
    expect(sortearLista(m, uno.k, uno.sello, "0", 2 * RESERVA, justo)).toBe(true);
    m.p.ajustar("tope_general_stroops", justo + RESERVA);
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    for (const [i, k] of empresas.entries()) expect((await m.sellar(k)).estado, `empresa ${i + 1}`).toBe(200);
    const otro = gratis[1] as (typeof gratis)[number];
    expect(sortearLista(m, otro.k, otro.sello, "1", caro, 15 * XLM)).toBe(true);
  });

  it("el sorteo de una lista que pagó alguien no espera por eso en la general, y el de una empresa en ninguna de las dos", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_EMPRESA_STROOPS: String(2 * CIERRE_CARO) });
    const gente = m.conEventos("paquete");
    const { k } = m.empresa();
    const [a, b] = [await m.sellar(gente), await m.sellar(k)];
    for (let i = 0; i < 9; i++) m.empresa();
    const caro = CIERRE_CARO / 2;
    // El de la gente no sale de la bolsa de empresa si ahí falta lugar para un primer cierre.
    expect(sortearLista(m, gente, a.hash, "a", caro, 1)).toBe(false);
    expect(sortearLista(m, gente, a.hash, "a", caro, 15 * XLM)).toBe(true);
    expect(sortearLista(m, k, b.hash, "b", caro, 1)).toBe(true);
  });

  it("volver a cerrar deja el primer cierre de las demás: con los diez vendidos y la red en lo más caro, cierran las diez", async () => {
    const m = await mesa();
    const empresas = Array.from({ length: 10 }, () => m.empresa().k);
    const [una, ...otras] = empresas as [Keypair, ...Keypair[]];
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    expect((await m.sellar(una)).estado).toBe(200);
    // Se dice antes del toque, y el panel avisa que falta algo de nuestro lado.
    expect(await m.evento(una)).toMatchObject({ lugar: false, empresa: { cierres: CIERRES - 1, falta: "red" } });
    expect(await m.sellar(una)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    for (const [i, k] of otras.entries()) {
      expect(await m.evento(k), `empresa ${i + 2}`).toMatchObject({ lugar: true });
      expect((await m.sellar(k)).estado, `empresa ${i + 2}`).toBe(200);
    }
    // Con la red de siempre vuelve a cerrar mientras quede de más.
    const n = await mesa();
    const barata = Array.from({ length: 10 }, () => n.empresa().k)[0] as Keypair;
    for (let i = 0; i < CIERRES; i++) expect((await n.sellar(barata)).estado, `cierre ${i + 1}`).toBe(200);
  });

  it("si hay más vendido que lugar, porque alguien bajó la bolsa, el primer cierre entra igual mientras quepa: no espera por las demás", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(CIERRE_CARO) });
    const empresas = Array.from({ length: 4 }, () => m.empresa().k);
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    const estados: number[] = [];
    for (const k of empresas) estados.push((await m.sellar(k)).estado);
    expect(estados).toEqual([200, 200, 503, 503]);
  });

  it("un evento gratis que se abre no aparta para su tanda que sigue el lugar de un primer cierre", async () => {
    const prueba = await mesa();
    expect((await prueba.sellar(prueba.conEventos("cupon"))).estado).toBe(200);
    const uno = prueba.e.cupos.gastoDeLaVentana(prueba.e.ahora) + prueba.e.cupos.reservadoParaSorteos(prueba.e.ahora);
    for (const [sobra, aparta] of [[2 * uno, uno], [2 * uno - 1, 0]] as const) {
      const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO + sobra), TOPE_EMPRESA_STROOPS: "1" });
      m.empresa();
      expect((await m.sellar(m.conEventos("cupon"))).estado).toBe(200);
      expect(m.e.cupos.eventos.apartado(false, m.e.ahora)).toBe(aparta);
    }
  });

  it("subir la bolsa le devuelve a quien ya cerró el lugar para volver a cerrar", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(CIERRE_CARO) });
    const { k } = m.empresa();
    m.empresa();
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    expect((await m.sellar(k)).estado).toBe(200);
    expect((await m.sellar(k)).estado).toBe(503);
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 3 * CIERRE_CARO);
    expect((await m.evento(k)).empresa).toEqual({ cierres: CIERRES - 1 });
    expect((await m.sellar(k)).estado).toBe(200);
  });

  it("un evento gratis nuevo sale de la general también si la cuenta tiene uno pagado en curso", async () => {
    const m = await mesa();
    const k = m.conEventos("cupon", 3);
    m.empresa(0, k);
    const pagado = await m.sellar(k);
    expect(m.e.cupos.apartado?.esDeEmpresa(pagado.hash)).toBe(true);
    // Con 50 premios no entra en el pagado, que ya lleva uno: abre otro con lo gratis.
    const gratis = await m.sellar(k, 50);
    expect(gratis.estado).toBe(200);
    expect(m.quedan(k)).toBe(2);
    expect(m.e.cupos.apartado?.esDeEmpresa(gratis.hash)).toBe(false);
    m.p.ajustar("tope_general_stroops", 1);
    expect(await m.sellar(k, 50)).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    // El pagado sigue.
    expect((await m.sellar(k)).estado).toBe(200);
  });

  it("con un evento gratis abierto y el pagado sin usar, su propio lugar no lo frena, y el de las demás lo deja", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(CIERRE_CARO) });
    const k = m.conEventos("cupon");
    expect((await m.sellar(k)).estado).toBe(200);
    m.empresa(0, k);
    m.p.ajustar("tope_general_stroops", 1);
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    const { estado, hash } = await m.sellar(k);
    expect([estado, m.quedan(k), m.e.cupos.apartado?.esDeEmpresa(hash)]).toEqual([200, 1, true]);
  });

  it("quien pagó vuelve a cerrar por la general aunque haya abierto por la suya, y con una sola bolsa llena nunca espera", async () => {
    for (const llena of [AJUSTE_TOPE_EMPRESA, "tope_general_stroops"]) {
      const m = await mesa();
      m.e.red.simulacion = { ok: true, minResourceFee: CARA };
      const [una, otra] = [m.empresa().k, m.empresa().k];
      expect((await m.sellar(una)).estado).toBe(200);
      m.p.ajustar(llena, 1);
      for (let i = 2; i <= CIERRES; i++) {
        expect(await m.evento(una), `${llena} ${i}`).toMatchObject({ lugar: true, empresa: { cierres: CIERRES - i + 1 } });
        expect((await m.sellar(una)).estado, `${llena} ${i}`).toBe(200);
      }
      expect((await m.sellar(otra)).estado, llena).toBe(200);
      // Su tope de cierres sigue siendo el freno.
      expect((await m.sellar(una)).estado, llena).toBe(402);
    }
  });

  it("si su único sello falló en la red, todavía no cerró: el reintento sale de cualquiera de las dos, y lo gratis le sigue dejando su lugar", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(CIERRE_CARO) });
    const { k } = m.empresa();
    const { hash } = await m.sellar(k);
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 1);
    expect(m.e.cupos.apartado?.sinCerrar(m.e.ahora)).toBe(0);
    expect(await m.evento(m.conEventos("cupon"))).toMatchObject({ lugar: true });
    m.e.cupos.cerrar(hash, "fallo", 100_000);
    expect(m.e.cupos.apartado?.sinCerrar(m.e.ahora)).toBe(1);
    expect(m.quedan(k)).toBe(0);
    expect(await m.evento(m.conEventos("cupon"))).toMatchObject({ lugar: false });
    expect(await m.sellar(m.conEventos("cupon"))).toMatchObject({ estado: 503, cuerpo: { motivo: "fondo" } });
    m.e.red.simulacion = { ok: true, minResourceFee: 0.9 * XLM };
    expect((await m.sellar(k)).estado).toBe(200);
    expect(m.e.cupos.apartado?.sinCerrar(m.e.ahora)).toBe(0);
  });

  it("el sorteo de una lista ya cerrada mira las dos bolsas, y lo que guardó su sello vale lo que dura el evento", async () => {
    const m = await mesa();
    const sortear = (k: Keypair, sello: string, letra: string, estimado: number, topeGeneral: number) =>
      m.e.cupos.reservar({ hash: letra.repeat(64), cuenta: k.publicKey(), metodo: "draw", estimado, vence: m.e.ahora / 1000 + 60, selloHash: sello }, m.e.ahora, { maxSellos: 60, maxSorteos: 60, topeGeneral, reservaSorteo: 1_236_000, porSorteos: true });
    const [una, otra] = [m.empresa().k, m.empresa().k];
    const [a, b] = [await m.sellar(una), await m.sellar(otra)];
    const c = await m.sellar(m.conEventos("cupon"));
    expect([a.estado, b.estado, c.estado]).toEqual([200, 200, 200]);
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 1);
    // La suya está llena y la red subió mucho más de lo que guardó: sale de la general, entero.
    const antes = m.e.cupos.gastoDeLaVentana(m.e.ahora);
    const lleva = antes + m.e.cupos.reservadoParaSorteos(m.e.ahora);
    expect(sortear(una, a.hash, "a", XLM, lleva + XLM - 1)).toMatchObject({ ok: false, motivo: "fondo" });
    expect(sortear(una, a.hash, "a", XLM, lleva + XLM).ok).toBe(true);
    expect(m.e.cupos.gastoDeLaVentana(m.e.ahora) - antes).toBe(XLM);
    // Horas después, con las dos llenas, lo guardado sigue ahí.
    m.e.ahora += EVENTO_MS - 1;
    expect(m.e.cupos.reservadoParaSorteos(m.e.ahora, true)).toBeGreaterThan(0);
    expect(sortear(otra, b.hash, "b", 1_236_000, 1).ok).toBe(true);
    // Y una lista gratis tampoco queda sin sortear si la general está llena.
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 15 * XLM);
    expect(sortear(una, c.hash, "c", XLM, 1).ok).toBe(true);
  });

  it("lo vendido cuenta también los cierres que les quedan a los eventos que ya empezaron", async () => {
    const m = await mesa();
    const { k } = m.empresa();
    m.empresa();
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).vendido).toBe(2 * CIERRE_CARO);
    await m.sellar(k);
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).vendido).toBe((1 + CIERRES - 1) * CIERRE_CARO);
    m.e.ahora += EVENTO_MS;
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).vendido).toBe(CIERRE_CARO);
  });

  it("lo que se sella con la red cara guarda para su sorteo, y el sorteo sale de la misma bolsa aunque esté llena", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_EMPRESA_STROOPS: String(3 * XLM) });
    const { k } = m.empresa();
    m.e.red.simulacion = { ok: true, minResourceFee: CARA };
    const uno = await m.sellar(k);
    expect(uno.estado).toBe(200);
    // La bolsa quedó llena: el sorteo entra igual con lo que guardó su sello.
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 1);
    const antes = m.e.cupos.gastoDeLaVentana(m.e.ahora);
    const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 1, reservaSorteo: 1_236_000, porSorteos: true };
    expect(m.e.cupos.reservar({ hash: "e".repeat(64), cuenta: k.publicKey(), metodo: "draw", estimado: 2 * CARA, vence: m.e.ahora / 1000 + 60, selloHash: uno.hash }, m.e.ahora, lim).ok).toBe(true);
    expect(m.e.cupos.gastoDeLaVentana(m.e.ahora)).toBe(antes);
    expect(m.e.cupos.gastoDeLaVentana(m.e.ahora, true)).toBeGreaterThan(2 * CARA);
  });

  it("si falta algo para la noche se dice en /cupo, que es lo que lee el panel al abrirse", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_EMPRESA_STROOPS: String(3 * XLM) });
    const { k } = m.empresa(2);
    m.e.creditos = EVENTO + 2 * PREMIO - 1;
    expect(await m.evento(k)).toMatchObject({ lugar: true, empresa: { cierres: CIERRES, falta: "creditos" } });
    m.e.creditos = 100_000;
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 1);
    // Su primer cierre entra igual, por la general. Falta red cuando no cabe en ninguna.
    expect((await m.evento(k)).empresa).toEqual({ cierres: CIERRES });
    m.p.ajustar("tope_general_stroops", 1);
    expect(await m.evento(k)).toMatchObject({ lugar: false, empresa: { falta: "red" } });
    // En caliente se sube y vuelve, y con un 0 vale la de la variable.
    expect(m.p.ajustar(AJUSTE_TOPE_EMPRESA, 20 * XLM)).toBe(true);
    expect((await m.evento(k)).empresa).toEqual({ cierres: CIERRES });
    expect(m.p.ajustar(AJUSTE_TOPE_EMPRESA, 101 * XLM)).toBe(false);
    m.p.ajustar(AJUSTE_TOPE_EMPRESA, 0);
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).tope).toBe(3 * XLM);
  });
});

describe("las altas y la venta", () => {
  const C = codigo(1);
  const conCreditos = (m: ReturnType<typeof montarAltas>, creditos: number) => {
    m.pm.creditos = creditos;
    m.mover(MEMORIA_CREDITOS_MS + 1);
  };

  /** Lo que se avisó de quien organiza: un pago que entró sin que alcanzaran los créditos. */
  const avisos = (m: ReturnType<typeof montarAltas>) => m.anotado.filter(([e, d]) => e === "alta-pausa" && String(d?.donde).startsWith("organizadora")).map(([, d]) => d);

  it("lo nuevo gratis usa solo lo que sobra, y quien ya pagó entra con lo que hay sin tocar lo de otra empresa", async () => {
    const m = montarAltas(PRENDIDO);
    const [una, otra, tercera] = [0, 1, 2].map(() => Keypair.random().publicKey()) as [string, string, string];
    expect(await m.puerta.organizadora({ cuenta: una, evento: "evento-uno", premios: 2 })).toMatchObject({ estado: 200, cuerpo: { ya: false } });
    const uno = EVENTO + 2 * PREMIO;
    expect(await m.puerta.resumen()).toMatchObject({ piso: PISO_BASE + uno, apartado: { eventos: EVENTO, premios: 2 * PREMIO, gente: 0, total: uno } });
    await m.lote([C]);
    conCreditos(m, PISO_BASE + uno - 1);
    expect(await m.cupon(m.persona("usr_ana").token, C)).toMatchObject({ estado: 503 });
    expect(await m.puerta.cabeOtroEvento()).toBe(false);
    // Alcanza para el suyo y no para el de una tercera. Esa ya pagó: entra igual, y queda dicho que faltan créditos.
    conCreditos(m, uno + EVENTO);
    expect(await m.puerta.organizadora({ cuenta: otra, evento: "evento-dos", premios: 0 })).toMatchObject({ estado: 200 });
    expect(avisos(m)).toEqual([]);
    expect(await m.puerta.organizadora({ cuenta: tercera, evento: "evento-tres", premios: 0 })).toMatchObject({ estado: 200, cuerpo: { ya: false } });
    expect(avisos(m)).toEqual([{ motivo: "piso", donde: "organizadora-pagada" }]);
    expect(await m.puerta.resumen()).toMatchObject({ margen: -PISO_BASE - EVENTO });
    expect(m.sql.exec("SELECT evento FROM apartados ORDER BY evento").toArray()).toHaveLength(3);
    // El mismo evento otra vez no mira nada ni aparta de nuevo.
    conCreditos(m, 0);
    expect(await m.puerta.organizadora({ cuenta: una, evento: "evento-uno", premios: 2 })).toMatchObject({ estado: 200, cuerpo: { ya: true } });
    expect(m.cupos.apartado?.creditos(m.hora()).total).toBe(uno + 2 * EVENTO);
  });

  it("dos empresas que preguntaron a la vez con lugar para una pagan las dos, y las dos entran. Solo la pausa a mano las frena", async () => {
    const m = montarAltas(PRENDIDO);
    m.pm.creditos = EVENTO + PREMIOS_POR_EVENTO * PREMIO;
    expect(await Promise.all([m.puerta.cabeOtroEvento(), m.puerta.cabeOtroEvento()])).toEqual([true, true]);
    const pagar = (evento: string) => m.puerta.organizadora({ cuenta: Keypair.random().publicKey(), evento, premios: PREMIOS_POR_EVENTO });
    expect((await Promise.all([pagar("evento-uno"), pagar("evento-dos")])).map((r) => r.estado)).toEqual([200, 200]);
    expect(await m.puerta.cabeOtroEvento()).toBe(false);
    m.cupos.fijarAjuste(AJUSTE_PAUSA, "1", m.hora());
    expect(await pagar("evento-tres")).toMatchObject({ estado: 503, cuerpo: { motivo: "apagada" } });
  });

  it("con el proveedor sin contestar, quien ya pagó también entra", async () => {
    const m = montarAltas(PRENDIDO);
    m.pm.creditosCaido = true;
    expect(await m.puerta.organizadora({ cuenta: Keypair.random().publicKey(), evento: "evento-uno", premios: 1 })).toMatchObject({ estado: 200 });
    expect(avisos(m)).toEqual([{ motivo: "creditos", donde: "organizadora-pagada" }]);
  });

  it("volver a activar con más premios, o pasar de un premio en mano a dólares, aparta los nuevos", async () => {
    const m = montarAltas(PRENDIDO);
    const cuenta = Keypair.random().publicKey();
    for (const [premios, quedan] of [[0, 0], [3, 3], [5, 5], [1, 5]] as const) {
      expect(await m.puerta.organizadora({ cuenta, evento: "evento-uno", premios })).toMatchObject({ estado: 200 });
      expect(m.cupos.apartado?.creditos(m.hora())).toMatchObject({ eventos: EVENTO, premios: quedan * PREMIO });
    }
  });

  it("volver a activar con el sorteo corrido guarda la hora más tarde, y sin decirla no la cambia", async () => {
    const m = montarAltas(PRENDIDO);
    const cuenta = Keypair.random().publicKey();
    const hora = () => m.cupos.exportar(true).apartados;
    for (const [sorteo, queda] of [[T0 + DIA_MS, T0 + DIA_MS], [T0 + DIA_MS + EVENTO_MS, T0 + DIA_MS + EVENTO_MS], [undefined, T0 + DIA_MS + EVENTO_MS], [T0 + DIA_MS, T0 + DIA_MS + EVENTO_MS]] as const) {
      expect(await m.puerta.organizadora({ cuenta, evento: "evento-uno", premios: 1, ...(sorteo === undefined ? {} : { sorteo }) })).toMatchObject({ estado: 200 });
      expect(hora()).toMatchObject([{ evento: "evento-uno", sorteo: queda }]);
    }
  });

  it("con el proveedor caído, la venta sigue con el último saldo que se supo, y sin haberlo sabido nunca también", async () => {
    const m = montarAltas(PRENDIDO);
    const justo = EVENTO + PREMIOS_POR_EVENTO * PREMIO;
    m.pm.creditosCaido = true;
    expect(await m.puerta.cabeOtroEvento()).toBe(true);
    m.pm.creditosCaido = false;
    conCreditos(m, justo);
    expect(await m.puerta.cabeOtroEvento()).toBe(true);
    m.pm.creditosCaido = true;
    m.mover(ULTIMO_CREDITOS_MS + 1);
    // Un saldo viejo deja más margen.
    expect(await m.puerta.cabeOtroEvento()).toBe(false);
    m.pm.creditosCaido = false;
    conCreditos(m, justo + PISO_BASE);
    expect(await m.puerta.cabeOtroEvento()).toBe(true);
    m.pm.creditosCaido = true;
    m.mover(DIA_MS);
    expect(await m.puerta.cabeOtroEvento()).toBe(true);
    m.cupos.fijarAjuste(AJUSTE_PAUSA, "1", m.hora());
    expect(await m.puerta.cabeOtroEvento()).toBe(false);
  });

  it("no se vende otro evento si una noche cara no entraría el primer cierre de todos los vendidos, y subir la bolsa vuelve a abrir", async () => {
    const m = montarAltas({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(2 * CIERRE_CARO) });
    for (const evento of ["evento-uno", "evento-dos", "evento-tres"]) {
      expect(await m.puerta.cabeOtroEvento(), evento).toBe(true);
      await m.puerta.organizadora({ cuenta: Keypair.random().publicKey(), evento, premios: 0 });
    }
    expect(await m.puerta.cabeOtroEvento()).toBe(false);
    m.cupos.fijarAjuste(AJUSTE_TOPE_EMPRESA, String(3 * CIERRE_CARO), m.hora());
    expect(await m.puerta.cabeOtroEvento()).toBe(true);
    m.cupos.fijarAjuste(AJUSTE_TOPE_EMPRESA, "0", m.hora());
    m.cupos.fijarAjuste("tope_general_stroops", String(2 * CIERRE_CARO), m.hora());
    expect(await m.puerta.cabeOtroEvento()).toBe(true);
  });

  it("la venta cuenta también los cierres que les quedan a los eventos que ya empezaron", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(CIERRE_CARO), TOPE_EMPRESA_STROOPS: String(CIERRES * CIERRE_CARO) });
    const lim = { topeGeneral: CIERRE_CARO };
    expect(m.e.cupos.cabeOtroEventoEnLaRed(m.e.ahora, lim)).toBe(true);
    const { k } = m.empresa();
    expect((await m.sellar(k)).estado).toBe(200);
    // Entran tres más en la suya y uno en la general: son los tres que le quedan, y el del nuevo.
    expect(m.e.cupos.cabeOtroEventoEnLaRed(m.e.ahora, lim)).toBe(true);
    m.empresa();
    expect(m.e.cupos.cabeOtroEventoEnLaRed(m.e.ahora, lim)).toBe(false);
    m.e.ahora += EVENTO_MS;
    expect(m.e.cupos.cabeOtroEventoEnLaRed(m.e.ahora, lim)).toBe(true);
  });

  it("la venta mira los premios de esa campaña: con el premio en mano hacen falta menos créditos", async () => {
    const m = montarAltas(PRENDIDO);
    conCreditos(m, EVENTO + PREMIO);
    expect(await m.puerta.cabeOtroEvento(0)).toBe(true);
    expect(await m.puerta.cabeOtroEvento(1)).toBe(true);
    expect(await m.puerta.cabeOtroEvento(2)).toBe(false);
    // Sin decirlos, los más que lleva.
    expect(await m.puerta.cabeOtroEvento()).toBe(false);
  });

  it("quien ganó abre su cuenta con lo apartado, sin esperar por el colchón de lo gratis, y si no alcanza ya se dijo en el panel", async () => {
    const m = montarAltas({ ...PRENDIDO, ALTAS_PREMIO: "1" });
    const org = m.persona("usr_org");
    const cuenta = org.cuenta as string;
    m.cupos.admitir(cuenta, "cupon", m.hora());
    await m.puerta.organizadora({ cuenta, evento: "evento-uno", premios: 2 });
    // Otra empresa, con lo suyo apartado: eso no se toca.
    await m.puerta.organizadora({ cuenta: Keypair.random().publicKey(), evento: "evento-dos", premios: 1 });
    const sello = "a".repeat(64);
    const huellaLista = "b".repeat(64);
    const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 15 * XLM, reservaSorteo: 1_236_000, porSorteos: true, evento: { porDia: 12 } };
    expect(m.cupos.reservar({ hash: sello, cuenta, metodo: "seal", estimado: 100_000, vence: m.hora() / 1000 + 240, ganadores: 2, sello: { huellaLista, ronda: 7 } }, m.hora(), lim).ok).toBe(true);
    m.cupos.cerrar(sello, "ok", 100_000);
    m.cupos.atarSorteo({ sello, contrato: m.cfg.contractId as string, sorteo: "5", draw: "d".repeat(64) }, m.hora());
    const puerta = new PuertaAltas({
      cfg: m.cfg,
      cupos: m.cupos,
      altas: m.altas,
      pollar: m.pollar,
      cuponSecreto: SECRETO_CUPON,
      red: m.red,
      reloj: m.hora,
      registrar: () => {},
      altasPremio: new AltasPorPremio(m.sql, m.cupos),
      leerSorteo: async () => ({ id: 5n, organizador: cuenta, huellaLista, ronda: 7, ganadores: 2, sorteado: true }) as SorteoEnRed,
    });
    const gana = (puesto: number) => puerta.atender("premio", { token: org.token, ip: "190.129.10.20", cuerpo: { sorteo: "5", puesto, cuenta: Keypair.random().publicKey() } });
    const apartado = m.cupos.apartado as Apartado;
    const { total } = apartado.creditos(m.hora());
    const falta = (disponibles: number) => apartado.faltanCreditos({ ok: true, disponibles, leido: m.hora() }, m.hora(), puerta.prometidoAparte(m.hora()));
    const deLosDemas = total - 2 * PREMIO;
    conCreditos(m, deLosDemas - 1);
    expect(await gana(0)).toMatchObject({ estado: 503, cuerpo: { motivo: "altas-pausadas" } });
    expect(falta(deLosDemas - 1)).toBe(true);
    conCreditos(m, deLosDemas);
    expect(await gana(0)).toMatchObject({ estado: 200, cuerpo: { estado: "admitida" } });
    expect([falta(total - 1), falta(total)]).toEqual([true, false]);
    // Lo demás que mira esa puerta también se dice: lo prometido y las compras con QR cargadas.
    expect(apartado.faltanCreditos({ ok: true, disponibles: total, leido: m.hora() }, m.hora(), 1)).toBe(true);
  });

  it("la sala sabe antes de cobrar si cabe otro evento, y un corte de esa pregunta no cierra la venta", async () => {
    const cfg = leerConfig({ RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "cmapp0000000000000000000", ...PRENDIDO });
    const secreto = "s".repeat(40);
    const pedir = (cuerpo: unknown, cabe?: (premios?: number) => Promise<boolean>) =>
      atenderOrganizadora(new Request("https://pm.tinkazo.app/v1/alta/organizadora", { method: "POST", headers: { "x-sala-secreto": secreto }, body: JSON.stringify(cuerpo) }), cfg, secreto, async (p) => ({ estado: 200, cuerpo: { p } }), cabe);
    expect((await pedir({}, async () => false))?.status).toBe(503);
    expect((await pedir({}, async () => true))?.status).toBe(400);
    expect((await pedir({}))?.status).toBe(400);
    expect((await pedir({}, () => Promise.reject(new Error("corte"))))?.status).toBe(400);
    // Con el sí avisa que lo miró, para que la sala no lo recuerde. Y la pregunta puede traer los premios de esa campaña.
    expect(await (await pedir({}, async () => true))?.json()).toEqual({ motivo: "forma", lugar: true });
    expect(await (await pedir({}))?.json()).toEqual({ motivo: "forma" });
    const preguntados: unknown[] = [];
    for (const premios of [0, 5, 11, "3"]) await pedir({ premios }, async (n) => (preguntados.push(n), true));
    expect(preguntados).toEqual([0, 5, undefined, undefined]);
    expect((await pedir({ premios: 2 }, async () => false))?.status).toBe(503);
    expect((await pedir({ premios: 2, otra: 1 }, async () => false))?.status).toBe(400);
    const cuenta = Keypair.random().publicKey();
    for (const [sorteo, llega] of [[T0, { sorteo: T0 }], ["hoy", {}], [-1, {}], [1.5, {}]] as const) {
      expect(await (await pedir({ cuenta, evento: "evento-uno", sorteo }))?.json()).toEqual({ p: { cuenta, evento: "evento-uno", ...llega } });
    }
    for (const [premios, llega] of [[3, { premios: 3 }], [0, { premios: 0 }], ["3", {}], [-1, {}], [11, {}], [undefined, {}]] as const) {
      expect(await (await pedir({ cuenta, evento: "evento-uno", premios }, async () => false))?.json()).toEqual({ p: { cuenta, evento: "evento-uno", ...llega } });
    }
  });
});

describe("apagada, todo como siempre", () => {
  it("no crea tablas, no lee el saldo, no separa ninguna bolsa y no suma nada a lo que contesta", async () => {
    for (const v of ["0", "", " 1", undefined]) {
      const m = await mesa({ ...REGLA, APARTAR_PAGADO: v });
      let lecturas = 0;
      m.e.saldo = async () => (lecturas++, { ok: true, disponibles: 0, leido: 0 });
      const k = m.conEventos("campana");
      const gratis = m.conEventos("cupon");
      expect(await m.evento(k)).not.toHaveProperty("empresa");
      expect(await m.evento(k)).toMatchObject({ tandas: 8, lugar: true });
      for (let i = 0; i < 8; i++) expect((await m.sellar(k)).estado).toBe(200);
      expect((await m.sellar(gratis)).estado).toBe(200);
      expect(lecturas).toBe(0);
      expect(m.e.cupos.gastoDeLaVentana(m.e.ahora)).toBeGreaterThan(0);
      expect(sqlDe(m.e.cupos).exec("SELECT name FROM sqlite_master WHERE name IN ('apartados','sellos_empresa')").toArray()).toEqual([]);
      expect(Object.keys(m.e.cupos.exportar(true))).not.toContain("apartados");
      expect(m.p.ajustar(AJUSTE_TOPE_EMPRESA, 5 * XLM)).toBe(false);
    }
    const m = montarAltas({ ...REGLA });
    await m.puerta.organizadora({ cuenta: Keypair.random().publicKey(), evento: "evento-uno", premios: 5 });
    expect(await m.puerta.resumen()).toEqual({ creditos: 100_000, creditosLeidos: T0, piso: PISO_BASE, margen: 100_000 - PISO_BASE, altasPausadas: false });
    expect(await m.puerta.cabeOtroEvento()).toBe(true);
  });

  it("apagarla con eventos en curso no junta de golpe las dos bolsas: lo gratis sella, lo sellado se sortea, y lo guardado queda en el exporte", async () => {
    const m = await mesa({ ...PRENDIDO, TOPE_GENERAL_STROOPS: String(2 * XLM) });
    const { k } = m.empresa(1);
    const gratis = m.conEventos("cupon");
    m.e.red.simulacion = { ok: true, minResourceFee: 8_000_000 };
    const uno = await m.sellar(k);
    expect(m.e.cupos.redDeEmpresa(m.e.ahora).gasto24h).toBeGreaterThan(2 * XLM);
    m.e.cupos.usarApartado(null);
    expect(m.e.cupos.gastoDeLaVentana(m.e.ahora) + m.e.cupos.reservadoParaSorteos(m.e.ahora)).toBe(0);
    m.e.red.simulacion = { ok: true, minResourceFee: 40_000 };
    expect((await m.sellar(gratis)).estado).toBe(200);
    const lim = { maxSellos: 60, maxSorteos: 60, topeGeneral: 1, reservaSorteo: 1_236_000, porSorteos: true };
    expect(m.e.cupos.reservar({ hash: "f".repeat(64), cuenta: k.publicKey(), metodo: "draw", estimado: 16_000_000, vence: m.e.ahora / 1000 + 60, selloHash: uno.hash }, m.e.ahora, lim).ok).toBe(true);
    expect(m.e.cupos.exportar(true)).toMatchObject({ apartados: [{ evento: "evento-1", premios: 1, cierres: CIERRES, sorteo: null }], sellos_empresa: [{}] });
  });
});
