/**
 * La renta frente a sus límites (la segunda vuelta de la revisión del paquete G), sin red: los lotes que entran con margen en los
 * límites de la red y se parten cuando fallan, el freno de cada cuenta que falla, lo que queda en el aire sin poder decidirse, el
 * evento que manda sobre la renta y el presupuesto de cada alarma.
 */
import { FeeBumpTransaction, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import {
  BOLSA_PARTE_MS,
  CONTROL_VALE_ARCHIVADA_MS,
  ESPERAS_TRAS_FALLA_MS,
  ESPERA_POR_EVENTO_MS,
  EVENTO_EN_EL_AIRE_MS,
  EVENTO_RECIENTE_MS,
  LIMITES_DE_LA_RED,
  LOTE_VALE_MS,
  MARGEN_DE_LIMITES,
  MARGEN_RENTA_S,
  MAX_CLAVES_POR_LOTE,
  MINIMO_PARA_MANDAR_MS,
  PLAZO_SIN_RESOLVER_MS,
  PRESUPUESTO_RENTA_MS,
  crearTablaDeRenta,
  TOPE_EXTENDER_CUENTA,
  TOPE_FALLAS_POR_DIA,
  TOPE_LLAMADA_MS,
  VENTANA_RENTA_S,
  esperaEnElAire,
  eventoEnCurso,
  lotesDeExtension,
  proximaEnElAire,
  proximaRenta,
  tandaDeRenta,
} from "./renta";
import { ANA, BETO, CARLA, DIA, HORA, RENTA, T, montarRenta } from "./renta-prueba";
import { redDelPortero } from "./redes";

const FILA = redDelPortero("testnet");
const XLM = 10_000_000;
const MINUTO = 60_000;
const poco = (m: Awaited<ReturnType<typeof montarRenta>>) => ({ hasta: m.red.ledger + 17_280 });
const persona = (i: number) => `v1:${i.toString(16).padStart(64, "0")}`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => {
  vi.useRealTimers();
});

const internaDe = (sobre: string): Transaction => {
  const t = TransactionBuilder.fromXDR(sobre, FILA.passphrase);
  if (!(t instanceof FeeBumpTransaction)) throw new Error("no-envuelto");
  return t.innerTransaction as Transaction;
};
/** Las claves que toca una interna mandada: lo que lee al extender y lo que escribe al restaurar. */
const tocadas = (sobre: string): string[] => {
  const env = internaDe(sobre).toEnvelope();
  if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") throw new Error("sin-datos");
  const h = env.value.tx.ext.value.resources.footprint;
  return [...h.readOnly, ...h.readWrite].map((k) => k.toXdr("base64"));
};

describe("los lotes y los límites de la red", () => {
  it("los límites que se leyeron de cada red (el 10 y el 13-dic, iguales en las dos), y un lote de 100 claves: la mitad del menor de los límites de entradas", () => {
    const leidos = { huella: 400, lecturasDeDisco: 200, bytesDeDisco: 200_000, escrituras: 200, bytesEscritos: 132_096, bytesDelSobre: 132_096, instrucciones: 400_000_000 };
    expect(LIMITES_DE_LA_RED).toEqual({ mainnet: leidos, testnet: leidos });
    expect(MARGEN_DE_LIMITES).toBe(0.5);
    expect(MAX_CLAVES_POR_LOTE).toEqual({ mainnet: 100, testnet: 100 });
    for (const red of ["mainnet", "testnet"] as const) {
      expect(MAX_CLAVES_POR_LOTE[red]).toBeLessThanOrEqual(LIMITES_DE_LA_RED[red].huella * MARGEN_DE_LIMITES);
      expect(MAX_CLAVES_POR_LOTE[red]).toBeLessThanOrEqual(LIMITES_DE_LA_RED[red].lecturasDeDisco * MARGEN_DE_LIMITES);
    }
  });

  it("los lotes: por claves, sin repartir una cuenta, y con la mitad de un lote partido", () => {
    const c = (i: number, n = 4, lote: number | null = null) => ({ cuenta: `c${i}`, claves: Array.from({ length: n }, (_, j) => `k${i}-${j}`), lote });
    const tamanios = (l: ReturnType<typeof lotesDeExtension>) => l.map((x) => [x.cuentas.length, x.claves.length]);
    const max = MAX_CLAVES_POR_LOTE.testnet;
    expect(tamanios(lotesDeExtension(Array.from({ length: 40 }, (_, i) => c(i)), max))).toEqual([
      [25, 100],
      [15, 60],
    ]);
    // Una cuenta que no entra entera va al lote siguiente.
    expect(tamanios(lotesDeExtension([c(1, 3), c(2, 4), c(3, 4)], 10))).toEqual([
      [2, 7],
      [1, 4],
    ]);
    // Las de un lote partido van de a lo sumo su mitad, aunque haya lugar; las demás llenan.
    expect(tamanios(lotesDeExtension([c(1), c(2, 4, 2), c(3, 4, 2), c(4, 4, 2), c(5), c(6)], max))).toEqual([
      [2, 8],
      [2, 8],
      [2, 8],
    ]);
    expect(lotesDeExtension([c(1, 4, 1), c(2, 4, 1)], max).map((l) => l.cuentas)).toEqual([["c1"], ["c2"]]);
    expect(lotesDeExtension([], max)).toEqual([]);
  });

  it("con un lote en el aire, los demás esperan a la vuelta siguiente: la cuenta de la renta manda uno a la vez", async () => {
    const m = await montarRenta();
    for (let i = 0; i < 40; i++) m.cuentaDe(persona(i), { vida: poco(m) });
    m.red.desenlace = "nada";
    const r = await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    expect(r.extendidas).toBe(0);
  });

  it("una tanda de 40 cuentas sale en dos lotes en la misma vuelta, con secuencias seguidas", async () => {
    const m = await montarRenta();
    for (let i = 0; i < 40; i++) m.cuentaDe(persona(i), { vida: poco(m) });
    const r = await m.vuelta();
    expect(r.extendidas).toBe(40);
    expect(m.red.enviados.map((x) => tocadas(x).length)).toEqual([100, 60]);
    expect(m.red.enviados.map((x) => internaDe(x).sequence)).toEqual(["501", "502"]);
    expect(m.usos()).toHaveLength(2);
  });

  it("en la red principal, con sus propios límites, los mismos lotes", async () => {
    const m = await montarRenta({ red: "mainnet" });
    for (let i = 0; i < 40; i++) m.cuentaDe(persona(i), { vida: poco(m) });
    const r = await m.vuelta();
    expect(r.extendidas).toBe(40);
    const principal = redDelPortero("mainnet");
    const lotes = m.red.enviados.map((x) => {
      const t = TransactionBuilder.fromXDR(x, principal.passphrase) as FeeBumpTransaction;
      const env = t.innerTransaction.toEnvelope();
      if (env.type !== "envelopeTypeTx" || env.value.tx.ext.type !== "sorobanData") throw new Error("sin-datos");
      return env.value.tx.ext.value.resources.footprint.readOnly.length;
    });
    expect(lotes).toEqual([100, 60]);
  });

  it("un lote que pasa el límite de la huella no se manda: se parte en dos en la vuelta siguiente, y cada mitad entra", async () => {
    const m = await montarRenta();
    // Una red con el límite en 8 claves (la de verdad, 400): cinco cuentas de cuatro claves no entran juntas.
    m.red.limiteHuella = 8;
    const cuentas = Array.from({ length: 5 }, (_, i) => m.cuentaDe(persona(i), { vida: poco(m) }));
    const r1 = await m.vuelta();
    expect(m.red.simulaciones).toHaveLength(1);
    expect(m.red.enviados).toHaveLength(0);
    expect(m.usos()).toHaveLength(0);
    expect(m.cupos.gastoDeBolsa("renta", m.ahora())).toBe(0);
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "partida", lote: 2, lote_hasta: T + LOTE_VALE_MS });
    expect(m.eventos).toContainEqual(["llave-renta", { tipo: "extender", resultado: "simulacion-fallaria", cuentas: 5, clase: "limite", partido: 1 }]);
    // Siguen pendientes: la vuelta siguiente llega enseguida, con lotes de dos.
    expect(r1.proxima).toBe(m.ahora());
    const r2 = await m.vuelta();
    expect(r2.extendidas).toBe(5);
    expect(m.red.enviados.map((x) => tocadas(x).length)).toEqual([8, 8, 4]);
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "extendida" });
  });

  it("lo que la simulación dice que pasa el margen de un límite no se manda: varias cuentas se parten, una sola suma una falla", async () => {
    const m = await montarRenta();
    m.red.bytesDeDisco = LIMITES_DE_LA_RED.testnet.bytesDeDisco * MARGEN_DE_LIMITES + 1;
    const a = m.cuentaDe(ANA, { vida: poco(m) });
    const b = m.cuentaDe(BETO, { vida: poco(m) });
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "partida", lote: 1 });
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    for (const c of [a, b]) expect(m.fila(c.cuenta)).toMatchObject({ nota: "fallo", fallas: 1, mirada: m.ahora() - DIA + HORA });
    expect(m.eventos.filter(([, d]) => d?.resultado === "recursos-grandes").map(([, d]) => d?.limite)).toEqual(["lectura", "lectura", "lectura"]);
    expect(m.usos()).toHaveLength(0);
  });

  it("con varias cuentas, pasar el tope del lote lo parte hasta dejar sola a la cuenta cara: las demás se extienden", async () => {
    const m = await montarRenta();
    const cuentas = Array.from({ length: 4 }, (_, i) => m.cuentaDe(persona(i), { vida: poco(m) }));
    const cara = cuentas[2] as (typeof cuentas)[number];
    for (const k of cara.claves) m.red.costos.set(k, TOPE_EXTENDER_CUENTA);
    for (let i = 0; i < 4; i++) await m.vuelta();
    const extendidas = cuentas.filter((c) => m.fila(c.cuenta)?.nota === "extendida");
    expect(extendidas.map((c) => c.cuenta).sort()).toEqual(cuentas.filter((c) => c !== cara).map((c) => c.cuenta).sort());
    expect(m.fila(cara.cuenta)).toMatchObject({ nota: "tope" });
    // Nada de lo que se mandó llevó una clave de la cuenta cara.
    for (const x of m.red.enviados) for (const k of cara.claves) expect(tocadas(x)).not.toContain(k);
  });

  it("sin lugar en la bolsa: un lote de varias se parte por una hora, y cuando una cuenta sola no entra, lo que sigue espera una hora (la alarma no gira)", async () => {
    const m = await montarRenta();
    const cuentas = Array.from({ length: 3 }, (_, i) => m.cuentaDe(persona(i), { vida: poco(m) }));
    // Queda lugar para una cuenta (unos 252.000 stroops) pero no para las tres juntas (unos 712.000).
    m.cupos.reservarGasto({ hash: "ab".repeat(32), cuenta: RENTA.publicKey(), titular: null, metodo: "extender", estimado: 2 * XLM - 300_000, vence: 1 }, T - HORA, 2 * XLM);
    m.cupos.cerrar("ab".repeat(32), "ok", 2 * XLM - 300_000);
    const r1 = await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(r1.proxima).toBe(m.ahora());
    const r2 = await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    expect(cuentas.filter((c) => m.fila(c.cuenta)?.nota === "extendida")).toHaveLength(1);
    expect(cuentas.filter((c) => m.fila(c.cuenta)?.nota === "bolsa")).toHaveLength(2);
    expect(r2.proxima).toBe(m.ahora() + HORA);
    // La bolsa no dice nada del tamaño: la partición vale una hora, y en la ventana siguiente vuelven a los lotes de siempre.
    expect(BOLSA_PARTE_MS).toBe(HORA);
    expect(tandaDeRenta(m.sql, m.ahora() + HORA + 1).map((f) => f.lote)).toEqual([null, null]);
  });
});

describe("la tabla", () => {
  it("una tabla de la primera versión recibe las columnas nuevas al arrancar", () => {
    const sql = sqlDePrueba();
    sql.exec("CREATE TABLE renta_llave (cuenta TEXT PRIMARY KEY, mirada INTEGER NOT NULL, nota TEXT NOT NULL, hasta INTEGER, hash TEXT, hecho INTEGER, actualizada INTEGER NOT NULL)");
    sql.exec("INSERT INTO renta_llave (cuenta, mirada, nota, actualizada) VALUES ('C', 1, 'viva', 1)");
    expect(crearTablaDeRenta(sql)).toBe(true);
    const columnas = sql
      .exec("PRAGMA table_info(renta_llave)")
      .toArray()
      .map((f) => String(f.name));
    expect(columnas).toEqual(["cuenta", "mirada", "nota", "hasta", "hash", "hecho", "actualizada", "controlada", "consultada", "fallas", "fallas_desde", "fallas_dia", "lote", "lote_hasta", "ausentes", "extendida", "restaurada"]);
    expect(sql.exec("SELECT fallas, fallas_dia, lote, ausentes, extendida, restaurada FROM renta_llave").toArray()).toEqual([{ fallas: 0, fallas_dia: 0, lote: null, ausentes: null, extendida: null, restaurada: null }]);
    // Y otra vez no cambia nada.
    expect(crearTablaDeRenta(sql)).toBe(true);
  });
});

describe("el freno de cada cuenta que falla", () => {
  it("una que entra y falla espera una hora, y al llegar a dos fallas en el día, hasta el día siguiente: nunca más de dos por día", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 3 * 17_280 } });
    expect(ESPERAS_TRAS_FALLA_MS).toEqual([HORA, 6 * HORA, DIA]);
    expect(TOPE_FALLAS_POR_DIA).toBe(2);
    m.red.desenlace = "falla";
    const r1 = await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "fallo", fallas: 1, fallas_dia: 1 });
    expect(r1.proxima).toBe(T + HORA);
    m.correr(HORA);
    const r2 = await m.vuelta();
    expect(m.red.enviados).toHaveLength(2);
    expect(m.fila(a.cuenta)).toMatchObject({ fallas: 2, fallas_dia: 2, fallas_desde: T });
    // La segunda del día: hasta un día después de la primera (y no a las seis horas).
    expect(r2.proxima).toBe(T + DIA);
    // Cada media hora durante el día: nada se manda.
    for (let t = HORA; t < DIA - HORA; t += HORA / 2) {
      m.correr(HORA / 2);
      await m.vuelta();
    }
    expect(m.red.enviados).toHaveLength(2);
    m.correr(T + DIA - m.ahora());
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(3);
    // La tercera seguida: un día, y empieza otro día de fallas.
    expect(m.fila(a.cuenta)).toMatchObject({ fallas: 3, fallas_dia: 1, fallas_desde: T + DIA, mirada: T + DIA });
    // Lo cobrado de las tres fallas, y nada más.
    expect(m.cupos.gastoDeBolsa("renta", m.ahora())).toBe(2 * 12_345);
    // Cuando entra bien, la cuenta queda sin fallas.
    m.red.desenlace = "bien";
    m.correr(DIA);
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida", fallas: 0, fallas_dia: 0, fallas_desde: null });
  });

  it("un lote de varias que entra y falla se cobra una vez, suma una falla a cada cuenta y se parte", async () => {
    const m = await montarRenta();
    const cuentas = Array.from({ length: 4 }, (_, i) => m.cuentaDe(persona(i), { vida: poco(m) }));
    m.red.desenlace = "falla";
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    expect(m.usos()).toEqual([expect.objectContaining({ estado: "fallo", real: 12_345 })]);
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "fallo", fallas: 1, lote: 2, mirada: T + HORA - DIA });
    m.correr(HORA);
    m.red.desenlace = "bien";
    await m.vuelta();
    expect(m.red.enviados.slice(1).map((x) => tocadas(x).length)).toEqual([8, 8]);
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "extendida", fallas: 0 });
  });

  it("lo que lanza el control de una cuenta no corta la vuelta: esa cuenta espera cada vez más y las demás siguen", async () => {
    const m = await montarRenta();
    // Tres días de vida: cortas (menos de siete), y vivas todo lo que dura la prueba.
    const vida = { hasta: m.red.ledger + 3 * 17_280 };
    const a = m.cuentaDe(ANA, { vida });
    const b = m.cuentaDe(BETO, { vida });
    const c = m.cuentaDe(CARLA, { vida });
    m.red.controlExplota.add(a.cuenta);
    m.sql.exec("UPDATE cuentas_llave SET pub = '%%' WHERE cuenta = ?", c.cuenta);
    const r = await m.vuelta();
    expect(r.extendidas).toBe(1);
    expect(tocadas(m.red.enviados[0] as string)).toEqual(b.claves);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "error", fallas: 1, mirada: T + HORA - DIA });
    expect(m.fila(c.cuenta)).toMatchObject({ nota: "error", fallas: 1 });
    expect(m.eventos).toContainEqual(["error-interno", { donde: "renta-control", error: "TypeError" }]);
    expect(m.eventos).toContainEqual(["error-interno", { donde: "renta-control", error: "fila-ilegible" }]);
    // A la hora, otra vez: la segunda del día la deja hasta mañana.
    m.correr(HORA);
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "error", fallas: 2, mirada: T });
    // Ya sin el problema, a la mañana siguiente se extiende.
    m.red.controlExplota.clear();
    m.correr(DIA - HORA);
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida", fallas: 0 });
  });
});

describe("lo que queda en el aire", () => {
  it("cada vez más espaciado: cada 20 segundos mientras puede entrar, y después cada minuto, cada cinco y cada media hora", () => {
    expect(esperaEnElAire(0)).toBe(20_000);
    expect(esperaEnElAire((VENTANA_RENTA_S + MARGEN_RENTA_S) * 1000 + 29_999)).toBe(20_000);
    expect(esperaEnElAire((VENTANA_RENTA_S + MARGEN_RENTA_S) * 1000 + 30_000)).toBe(MINUTO);
    expect(esperaEnElAire(15 * MINUTO)).toBe(5 * MINUTO);
    expect(esperaEnElAire(2 * HORA)).toBe(30 * MINUTO);
    expect(PLAZO_SIN_RESOLVER_MS).toBe(DIA);
  });

  it("una que ningún RPC puede decidir no hace girar la alarma, y a las 24 horas de su vencimiento vuelve y suelta sus cuentas", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { hasta: m.red.ledger + 3 * 17_280 } });
    m.red.desenlace = "nada";
    m.red.consultaSinRed = true;
    await m.vuelta();
    await m.cerrojo.libre();
    const hash = String(m.usos()[0]?.hash);
    const antes = m.red.consultas;
    // Dos horas de alarmas cada 20 segundos (lo que pide el resto del portero): la renta pregunta a su ritmo.
    const proximas: number[] = [];
    for (let i = 0; i < 360; i++) {
      m.correr(20_000);
      const r = await m.vuelta();
      if (r.proxima !== null) proximas.push(r.proxima - m.ahora());
    }
    const preguntas = m.red.consultas - antes;
    expect(preguntas).toBeGreaterThan(20);
    expect(preguntas).toBeLessThan(45);
    expect(Math.max(...proximas)).toBeGreaterThanOrEqual(5 * MINUTO - 20_000);
    expect(m.usos()[0]).toMatchObject({ estado: "enviado" });
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendiendo" });
    // Pasadas las 24 horas de su vencimiento: vuelve, sin preguntar más, y la cuenta queda para mirarse.
    m.correr(T + (VENTANA_RENTA_S + MARGEN_RENTA_S) * 1000 + PLAZO_SIN_RESOLVER_MS + 1 - m.ahora());
    await m.vuelta({ prendida: false });
    expect(m.cupos.buscar(hash)).toMatchObject({ estado: "devuelto" });
    // No es de la cuenta: vuelve en una hora, sin falla.
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "reintento", fallas: 0 });
    expect(m.eventos).toContainEqual(["llave-renta", { resultado: "sin-resolver" }]);
    expect(proximaEnElAire(m.sql, m.ahora())).toBeNull();
  });

  it("un RPC que cubrió todo el tiempo en que pudo entrar alcanza para devolverla, aunque otro no conteste", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: poco(m) });
    m.red.desenlace = "nada";
    await m.vuelta();
    m.correr(3 * MINUTO);
    m.red.consultaIncompleta = true;
    m.red.ventanasDeConsulta = [{ desdeS: Math.floor(T / 1000) - 7 * 86_400, hastaS: Math.floor(m.ahora() / 1000) }];
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "devuelto" });
  });

  it("uno cuyo ledger más viejo cerró después de que se mandó (un RPC recién puesto) no prueba nada: sigue en el aire", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: poco(m) });
    m.red.desenlace = "nada";
    await m.vuelta();
    m.correr(3 * MINUTO);
    m.red.consultaIncompleta = true;
    m.red.ventanasDeConsulta = [{ desdeS: Math.floor(T / 1000) + 10, hastaS: Math.floor(m.ahora() / 1000) }];
    await m.vuelta();
    expect(m.usos()[0]).toMatchObject({ estado: "enviado" });
  });

  it("con la llave apagada, lo que quedó en el aire se termina igual, a su ritmo", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: poco(m) });
    m.red.desenlace = "nada";
    await m.vuelta();
    m.correr(20 * MINUTO);
    m.red.consultaSinRed = true;
    const r = await m.vuelta({ prendida: false });
    expect(r.proxima).toBe(m.ahora() + 5 * MINUTO);
    m.red.consultaSinRed = false;
    m.red.cierreDeConsulta = Math.floor(m.ahora() / 1000);
    m.correr(5 * MINUTO);
    const r2 = await m.vuelta({ prendida: false });
    expect(m.usos()[0]).toMatchObject({ estado: "devuelto" });
    expect(r2.proxima).toBeNull();
  });
});

describe("el evento manda", () => {
  const sello = (m: Awaited<ReturnType<typeof montarRenta>>, hace: number, estado = "ok", metodo = "seal") =>
    m.sql.exec("INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence) VALUES (?, ?, ?, '2026-12', ?, ?, 1000, NULL, 0)", `${hace}`.padStart(64, "e"), "G".padEnd(56, "A"), metodo, m.ahora() - hace, estado);

  it("con un sello de hace minutos la renta no lee, no pregunta ni manda, y vuelve a probar en cinco minutos", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: poco(m) });
    sello(m, 5 * MINUTO);
    const evento = () => eventoEnCurso(m.sql, m.ahora());
    const r = await m.vuelta({ evento });
    expect(m.red.lecturas).toHaveLength(0);
    expect(m.red.simulaciones).toHaveLength(0);
    expect(m.red.consultas).toBe(0);
    expect(r.proxima).toBe(m.ahora() + ESPERA_POR_EVENTO_MS);
    // Pasado el evento, la renta sigue.
    m.correr(EVENTO_RECIENTE_MS);
    await m.vuelta({ evento });
    expect(m.red.enviados).toHaveLength(1);
  });

  it("un sorteo en el aire es evento mientras es de las últimas horas; uno trabado de antes no frena la renta para siempre", async () => {
    const m = await montarRenta();
    m.cuentaDe(ANA, { vida: poco(m) });
    sello(m, 90 * MINUTO, "enviado", "draw");
    expect(eventoEnCurso(m.sql, m.ahora())).toBe(true);
    m.correr(EVENTO_EN_EL_AIRE_MS - 90 * MINUTO + 1);
    expect(eventoEnCurso(m.sql, m.ahora())).toBe(false);
    await m.vuelta({ evento: () => eventoEnCurso(m.sql, m.ahora()) });
    expect(m.red.enviados).toHaveLength(1);
  });

  it("los sellos de la llave también: uno reciente es evento", async () => {
    const m = await montarRenta();
    const agregar = (hace: number, estado: string) =>
      m.sql.exec(
        "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, estado, creado, actualizado) VALUES (?, ?, ?, 'r', ?, 1, 'h', 1, ?, ?, ?)",
        "C".padEnd(56, "A"),
        `n${hace}`,
        ANA,
        `i${hace}`,
        estado,
        m.ahora() - hace,
        m.ahora() - hace,
      );
    agregar(3 * HORA, "ok");
    expect(eventoEnCurso(m.sql, m.ahora())).toBe(false);
    agregar(2 * MINUTO, "ok");
    expect(eventoEnCurso(m.sql, m.ahora())).toBe(true);
  });

  it("sin la tabla de los sellos de la llave mira solo `uso`; si `uso` no se puede leer, la renta espera", () => {
    const sinLlave = sqlDePrueba();
    sinLlave.exec("CREATE TABLE uso (hash TEXT PRIMARY KEY, cuenta TEXT, metodo TEXT, mes TEXT, creado INTEGER, estado TEXT, estimado INTEGER, real INTEGER, vence INTEGER)");
    expect(eventoEnCurso(sinLlave, T)).toBe(false);
    expect(eventoEnCurso(sqlQueFallaEn(/FROM uso/), T)).toBe(true);
  });
});

describe("el presupuesto de cada alarma", () => {
  it("el presupuesto y los topes: 25 segundos por alarma, 10 por llamada, y 8 para empezar a mandar otra", () => {
    expect(PRESUPUESTO_RENTA_MS).toBe(25_000);
    expect(TOPE_LLAMADA_MS).toBe(10_000);
    expect(MINIMO_PARA_MANDAR_MS).toBe(8_000);
  });

  it("una red que no contesta no retiene la alarma: cada llamada corta en su tope, con todos sus RPC (también la de la cuenta de la renta)", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: poco(m) });
    m.red.lenta = true;
    const desde = performance.now();
    await m.vuelta({ presupuestoMs: 9_000, topeLlamadaMs: 150 });
    const tardo = performance.now() - desde;
    // Dos llamadas (la cuenta de la renta y la lectura de las cuentas), cada una cortada en su tope: lejos del presupuesto.
    expect(tardo).toBeLessThan(800);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "sin-respuesta" });
    expect(m.red.enviados).toHaveLength(0);
  });

  it("si la secuencia y la simulación se llevaron todo el presupuesto, no empieza el envío: nada se reserva y la cuenta sigue pendiente", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: poco(m) });
    m.red.antesDeSimular = () => m.correr(26_000);
    const r = await m.vuelta();
    expect(m.red.enviados).toHaveLength(0);
    expect(m.usos()).toHaveLength(0);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "pendiente", fallas: 0 });
    expect(m.eventos).toContainEqual(["llave-renta", expect.objectContaining({ resultado: "sin-tiempo" })]);
    // Vuelve enseguida por ella, y la vuelta siguiente la extiende.
    expect(r.proxima).toBe(m.ahora());
    m.red.antesDeSimular = undefined;
    await m.vuelta();
    expect(m.red.enviados).toHaveLength(1);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "extendida" });
  });

  it("restaura todas las que entren en la vuelta; las que quedan van en la siguiente sin volver a controlarlas", async () => {
    const m = await montarRenta();
    const cuentas = [m.cuentaDe(ANA, { vida: { archivadas: [0] } }), m.cuentaDe(BETO, { vida: { archivadas: [0] } }), m.cuentaDe(CARLA, { vida: { archivadas: [0] } })];
    // Cada simulación de una restauración tarda 9 segundos: en 25 entran dos, y a la tercera le faltan los 8 para mandar.
    m.red.antesDeSimular = () => m.correr(9_000);
    const r1 = await m.vuelta();
    expect(r1.restauradas).toBe(2);
    expect(m.red.simulacionesDeControl).toBe(6);
    const pendiente = cuentas.find((c) => m.fila(c.cuenta)?.nota === "archivada");
    expect(pendiente).toBeDefined();
    expect(r1.proxima).toBe(m.ahora());
    // Veinte minutos después (más que lo que vale un control de una cuenta viva).
    m.correr(20 * MINUTO);
    const r2 = await m.vuelta();
    expect(r2.restauradas).toBe(1);
    // Su control de la vuelta anterior todavía vale (la instancia archivada congela la cuenta): no se volvió a la red.
    expect(m.red.simulacionesDeControl).toBe(6);
    for (const c of cuentas) expect(m.fila(c.cuenta)).toMatchObject({ nota: "restaurada" });
    expect(CONTROL_VALE_ARCHIVADA_MS).toBe(6 * HORA);
  });

  it("un control viejo no vale: pasado su tiempo, la cuenta se vuelve a controlar", async () => {
    const m = await montarRenta();
    const a = m.cuentaDe(ANA, { vida: { archivadas: [0] } });
    m.red.costoRestaurar = 10 * XLM;
    await m.vuelta();
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "tope" });
    const controles = m.red.simulacionesDeControl;
    m.correr(DIA);
    m.red.costoRestaurar = 60_000;
    await m.vuelta();
    expect(m.red.simulacionesDeControl).toBe(controles + 2);
    expect(m.fila(a.cuenta)).toMatchObject({ nota: "restaurada" });
  });

  it("proximaRenta junta lo que está en el aire, a su ritmo, con la primera cuenta que toca", async () => {
    const m = await montarRenta();
    expect(proximaRenta(m.sql, T)).toBeNull();
    m.cuentaDe(ANA, { vida: poco(m) });
    m.red.desenlace = "nada";
    await m.vuelta();
    m.cuentaDe(BETO, { vida: { hasta: m.red.ledger + 30 * 17_280 } });
    // Beto no se miró nunca: toca ya, antes que lo del aire.
    expect(proximaRenta(m.sql, m.ahora())).toBe(m.ahora());
  });
});
