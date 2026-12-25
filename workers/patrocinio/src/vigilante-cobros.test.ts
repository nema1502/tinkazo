import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import {
  AJUSTE_PAGOS_CHICOS,
  AJUSTE_RECLASIFICAR,
  CHICOS_POR_ORDEN,
  Cobros,
  LectorDeCobros,
  PAGINAS,
  PAGINAS_POR_MINUTO,
  POR_PAGINA,
  RECLASIFICAR_MS,
  RECLASIFICAR_POR_VUELTA,
  VIGILAR_CADA_MS,
  VIGILAR_DESPUES_MS,
  VIGILAR_PRIMERO_MS,
  VigilanteDeCobros,
  minimoDe,
  usdcTexto,
} from "./cobros";
import { COBROS, PRECIOS_POR_UNIDAD, montarPagos } from "./cobros-prueba";
import { type PedidoDePago, UsoDePagos } from "./pagos-uso";
import { PRECIOS_DE_HOY, UNIDAD_DE_HOY, comoHorizon } from "./precio-de-hoy-prueba";

/**
 * La lectura de los pagos con la venta por unidad: la alarma que lee sola mientras haya órdenes vivas, ponerse al día con
 * muchas páginas, los pagos chicos sin orden que no escriben fila y asignar a mano mirando la hora del pago. Sin red: el
 * Horizon y el Pollar son de mentira, y el reloj es el de la prueba.
 */

const montar = () => montarPagos({ PRECIOS: PRECIOS_POR_UNIDAD }, { porUnidad: true });
type M = ReturnType<typeof montar>;
const idDe = (r: { cuerpo: unknown }) => (r.cuerpo as { orden: { id: string } }).orden.id;
const quedan = (m: M, usuario = "usr_ana") => m.cupos.quedan({ usuario }, m.hora()).quedan;
const lecturas = (m: M) => m.h.estado.pedidos.length;

async function conOrden(m: M, cantidad = 10, usuario = "usr_ana") {
  const p = m.persona(usuario);
  return { ...p, id: idDe(await m.ordenPorUnidad(p.token, cantidad)) };
}

describe("la alarma de cobros", () => {
  it("acredita el pago sin ningún pedido de la persona", async () => {
    const m = montar();
    const vigilante = new VigilanteDeCobros({ cobros: m.cobros, lector: m.lector, reloj: m.hora });
    const ana = await conOrden(m);
    m.h.sumar({ monto: "10.0000000", nota: `tk:o:${ana.id}` });
    m.mover(VIGILAR_CADA_MS);
    expect(await vigilante.vuelta()).toBe(m.hora() + VIGILAR_CADA_MS);
    expect(quedan(m)).toBe(10);
    expect(m.cobros.orden(ana.id)).toMatchObject({ metodo: "usdc" });
    // Pagada la única orden, no queda nada vivo: no pide otra vuelta.
    expect(await vigilante.vuelta()).toBeNull();
  });

  it("sin órdenes vivas no lee y no pide otra vuelta", async () => {
    const m = montar();
    const vigilante = new VigilanteDeCobros({ cobros: m.cobros, lector: m.lector, reloj: m.hora });
    expect(await vigilante.vuelta()).toBeNull();
    expect(lecturas(m)).toBe(0);
    expect(vigilante.hayQueVigilar()).toBe(false);
  });

  it("una orden vencida, pagada o reemplazada no cuenta como viva", async () => {
    const m = montar();
    const ana = await conOrden(m, 10);
    await m.ordenPorUnidad(ana.token, 20);
    expect(m.cobros.ordenesVivas(m.hora())).toBe(1);
    m.mover(72 * 3_600_000 + 1);
    expect(m.cobros.cadaCuantoVigilar(m.hora())).toBeNull();
  });

  it("en la primera media hora lee cada vuelta y después espacia a 5 minutos hasta que vence", async () => {
    const m = montar();
    const vigilante = new VigilanteDeCobros({ cobros: m.cobros, lector: m.lector, reloj: m.hora });
    await conOrden(m);
    const antes = lecturas(m);
    expect(await vigilante.vuelta()).toBe(m.hora() + VIGILAR_CADA_MS);
    expect(lecturas(m)).toBe(antes + 1);
    m.mover(VIGILAR_CADA_MS);
    await vigilante.vuelta();
    expect(lecturas(m)).toBe(antes + 2);
    m.mover(VIGILAR_PRIMERO_MS);
    expect(await vigilante.vuelta()).toBe(m.hora() + VIGILAR_DESPUES_MS);
    expect(lecturas(m)).toBe(antes + 3);
    // Una alarma que llega antes (por un sello) no vuelve a leer: devuelve la misma hora.
    const cuando = m.hora() + VIGILAR_DESPUES_MS;
    m.mover(VIGILAR_CADA_MS);
    expect(await vigilante.vuelta()).toBe(cuando);
    expect(lecturas(m)).toBe(antes + 3);
    m.mover(VIGILAR_DESPUES_MS - VIGILAR_CADA_MS);
    await vigilante.vuelta();
    expect(lecturas(m)).toBe(antes + 4);
  });

  it("con Horizon caído la vuelta no lanza y vuelve a mirar a su hora", async () => {
    const m = montar();
    const vigilante = new VigilanteDeCobros({ cobros: m.cobros, lector: m.lector, reloj: m.hora });
    await conOrden(m);
    m.h.estado.caido = true;
    expect(await vigilante.vuelta()).toBe(m.hora() + VIGILAR_CADA_MS);
    expect(m.lector.atraso()).toMatchObject({ atrasado: true });
  });
});

describe("ponerse al día y los pagos chicos", () => {
  it("mil pagos de 0,0000001 no escriben filas y no atrasan un pago real de 10 más de una vuelta", async () => {
    const m = montar();
    const ana = await conOrden(m);
    for (let i = 0; i < 1000; i++) m.h.sumar({ monto: "0.0000001" });
    m.h.sumar({ monto: "10.0000000", nota: `tk:o:${ana.id}` });
    expect(await m.pago(ana.token, ana.id)).toMatchObject({ estado: 200, cuerpo: { pagada: true, sorteos: { quedan: 10 } } });
    expect(m.sueltos()).toEqual([]);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(1000);
    expect(m.cobros.cursor()).toBe(m.h.pagos.at(-1)?.id);
    expect(m.anotado.filter(([e]) => e === "pagos-chicos").reduce((n, [, d]) => n + Number(d?.cuantos), 0)).toBe(1000);
    expect(m.lector.atraso()).toMatchObject({ atrasado: false, paginasMinuto: PAGINAS + 1 });
  });

  it(`no pasa de ${PAGINAS_POR_MINUTO} páginas por minuto: lo que queda, en la vuelta siguiente`, async () => {
    const m = montar();
    const ana = await conOrden(m);
    for (let i = 0; i < 5000; i++) m.h.sumar({ monto: "0.0000001" });
    m.h.sumar({ monto: "10.0000000", nota: `tk:o:${ana.id}` });
    const antes = lecturas(m);
    expect(await m.pago(ana.token, ana.id)).toMatchObject({ cuerpo: { pagada: false } });
    expect(lecturas(m) - antes).toBe(PAGINAS_POR_MINUTO);
    expect(m.lector.atraso()).toMatchObject({ atrasado: true, paginasMinuto: PAGINAS_POR_MINUTO });
    m.mover(60_001);
    expect(await m.pago(ana.token, ana.id)).toMatchObject({ cuerpo: { pagada: true } });
    expect(m.sueltos()).toEqual([]);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(5000);
  });

  it("0,10 justos sin orden siguen escribiendo su fila, y 0,0999999 no", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const [justo] = m.h.sumar(
      { monto: "0.1000000" },
      { monto: "0.0999999" },
      { monto: "0.0100000" },
      { monto: "0.9999999", nativo: true },
      { monto: "1.0000000", nativo: true },
    );
    await m.pago(ana.token, ana.id);
    expect(m.sueltos().map((s) => [s.operacion === justo ? "justo" : s.activo, s.motivo, s.monto])).toEqual([
      ["justo", "sin-nota", 1_000_000],
      ["XLM", "otro-activo", 10_000_000],
    ]);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(3);
  });

  it("500 pagos de 0,10 sin nota no tapan el pago de un sorteo sin nota en la lista de administración, y estado los cuenta", async () => {
    const m = montarPagos({ PRECIOS: PRECIOS_DE_HOY }, { porUnidad: true });
    const ana = await conOrden(m as M, 1);
    for (let i = 0; i < 500; i++) m.h.sumar({ monto: "0.1000000", ms: m.hora() });
    const [real] = m.h.sumar({ monto: comoHorizon(UNIDAD_DE_HOY.monto), ms: m.hora() });
    m.h.sumar({ monto: "0.0500000", ms: m.hora() });
    await m.pago(ana.token, ana.id);
    // El pago de verdad va primero aunque llegó último, y la lista no pasa de 500.
    const lista = (await m.admin.atender("sueltos-lista", {})).cuerpo as { sueltos: Array<{ operacion: string; monto: number }> };
    expect(lista.sueltos).toHaveLength(500);
    expect(lista.sueltos[0]).toMatchObject({ operacion: real, monto: UNIDAD_DE_HOY.monto });
    expect(m.cobros.sueltosHoy(m.hora())).toBe(501);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(1);
    // Al otro día, los sueltos nuevos empiezan de cero (los de ayer siguen en la lista).
    m.mover(24 * 3_600_000);
    expect(m.cobros.sueltosHoy(m.hora())).toBe(0);
    expect(m.cobros.sueltosSinResolver()).toBe(501);
  });

  it("sin la venta por unidad, la lista de los sueltos sigue del más viejo al más nuevo", async () => {
    const m = montarPagos();
    const ana = m.persona("usr_ana");
    const id = idDe(await m.orden(ana.token, "alta"));
    const [chico, grande] = m.h.sumar({ monto: "0.1000000" }, { monto: "5.0000000" });
    await m.pago(ana.token, id);
    expect(m.cobros.sueltos().map((s) => s.operacion)).toEqual([chico, grande]);
  });

  it("al precio de hoy, un pago que no llega a un sorteo, sin nota o con la nota mal copiada queda suelto y se puede devolver", async () => {
    const m = montarPagos({ PRECIOS: PRECIOS_DE_HOY }, { porUnidad: true });
    const ana = await conOrden(m as M, 1);
    const corto = Math.floor(UNIDAD_DE_HOY.monto * 0.8);
    const minimo = minimoDe(UNIDAD_DE_HOY.monto);
    const [sinNota, malCopiada, elMinimo] = m.h.sumar(
      { monto: comoHorizon(corto) },
      { monto: comoHorizon(corto), nota: `tk:o:${ana.id.slice(0, -1)}` },
      { monto: comoHorizon(minimo) },
    );
    expect(await m.pago(ana.token, ana.id)).toMatchObject({ cuerpo: { pagada: false } });
    expect(m.sueltos().map((s) => [s.operacion, s.motivo, s.monto, s.estado])).toEqual([
      [sinNota, "sin-nota", corto, "suelto"],
      [malCopiada, "nota-desconocida", corto, "suelto"],
      [elMinimo, "sin-nota", minimo, "suelto"],
    ]);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(0);
    // Administración lo ve en la lista y lo puede marcar devuelto.
    const lista = await m.admin.atender("sueltos-lista", {});
    expect(JSON.stringify(lista.cuerpo)).toContain(sinNota);
    expect(await m.admin.atender("sueltos-asignar", { operacion: sinNota, devuelto: true, ref: "devolucion-0001" })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: false } });
    expect(m.sueltos().find((s) => s.operacion === sinNota)).toMatchObject({ estado: "devuelto" });
    expect(quedan(m as M)).toBe(0);
  });

  it("un pago chico con la nota de una orden sí se ata a ella", async () => {
    const m = montar();
    const ana = await conOrden(m);
    m.h.sumar({ monto: "0.1000000", nota: `tk:o:${ana.id}` });
    expect(await m.pago(ana.token, ana.id)).toMatchObject({ cuerpo: { recibido: "0.1" } });
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(0);
  });

  /** Las filas atadas a una orden, en los pagos y en los sueltos. */
  const filasDe = (m: M, id: string) =>
    m.filasDePagos().filter((f) => f.orden === id).length + m.sueltos().filter((f) => f.orden === id).length;

  it(`una orden escribe ${CHICOS_POR_ORDEN} pagos chicos y los demás solo se cuentan: el pago de verdad se acredita igual`, async () => {
    const m = montar();
    const ana = await conOrden(m);
    const nota = `tk:o:${ana.id}`;
    for (let i = 0; i < 4999; i++) m.h.sumar({ monto: "0.0000001", nota });
    m.h.sumar({ monto: "10.0000000", nota });
    // Cuántas veces se suma lo de la orden: una por vuelta de lectura, y no una por pago.
    const sumas = { pagos: 0, derechos: 0 };
    const exec = m.sql.exec;
    m.sql.exec = (consulta, ...enlaces) => {
      if (/SUM\(monto\).* FROM pagos WHERE orden/.test(consulta)) sumas.pagos += 1;
      if (/SUM\(sorteos\).* FROM derechos WHERE ref/.test(consulta)) sumas.derechos += 1;
      return exec(consulta, ...enlaces);
    };
    await m.lector.leer();
    expect(filasDe(m, ana.id)).toBe(CHICOS_POR_ORDEN);
    m.mover(60_001);
    await m.lector.leer();
    m.sql.exec = exec;
    const vueltas = 5000 / (PAGINAS * POR_PAGINA);
    expect(sumas.pagos).toBeLessThanOrEqual(vueltas);
    expect(sumas.derechos).toBeLessThanOrEqual(vueltas);
    expect(quedan(m)).toBe(10);
    expect(m.cobros.orden(ana.id)?.pagada).not.toBeNull();
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(4999 - CHICOS_POR_ORDEN);
    // El sobrante del pago de verdad: lo que ya habían sumado los chicos.
    expect(m.sueltos()).toMatchObject([{ motivo: "sobrante", monto: CHICOS_POR_ORDEN, orden: ana.id }]);
  });

  it("con el tope lleno, los pagos de 0,01 o más suman en la misma vuelta y no se cuentan dos veces", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const nota = `tk:o:${ana.id}`;
    for (let i = 0; i < 30; i++) m.h.sumar({ monto: "0.0050000", nota });
    m.h.sumar({ monto: "0.0099999", nota }, { monto: "0.0100000", nota }, { monto: "0.0900000", nota }, { monto: "0.8000000", nota }, { monto: "2.0000000", nota });
    await m.lector.leer();
    // 20 de 0,005, y los cuatro de 0,01 o más: 3 sorteos enteros.
    expect(usdcTexto(m.cobros.recibido(ana.id))).toBe("3");
    expect(m.cobros.dadosDeOrden(ana.id)).toBe(3);
    expect(quedan(m)).toBe(3);
    m.h.sumar({ monto: "7.0000000", nota });
    await m.lector.leer();
    expect(quedan(m)).toBe(10);
    expect(m.cobros.recibido(ana.id)).toBe(100_000_000);
  });

  /** Veinte pagos ínfimos de otra cuenta con la nota de la orden: el tope de filas queda lleno. */
  const llenarElTope = (m: M, nota: string) => {
    const otra = Keypair.random().publicKey();
    for (let i = 0; i < CHICOS_POR_ORDEN + 5; i++) m.h.sumar({ monto: "0.0000001", nota, de: otra });
  };

  it("con el tope lleno por otra cuenta, el pago chico que completa la orden la deja pagada", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const nota = `tk:o:${ana.id}`;
    m.h.sumar({ monto: "9.4500000", nota });
    llenarElTope(m, nota);
    m.h.sumar({ monto: "0.0500000", nota });
    await m.lector.leer();
    expect(m.cobros.orden(ana.id)?.pagada).not.toBeNull();
    expect(quedan(m)).toBe(10);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(5);
  });

  it("también si lo que faltaba era menos de 0,01, y si ese pago solo da un sorteo más", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const beto = await conOrden(m, 10, "usr_beto");
    m.h.sumar({ monto: "9.4950000", nota: `tk:o:${ana.id}` }, { monto: "2.9950000", nota: `tk:o:${beto.id}` });
    for (const id of [ana.id, beto.id]) llenarElTope(m, `tk:o:${id}`);
    await m.lector.leer();
    expect([quedan(m), quedan(m, "usr_beto")]).toEqual([9, 2]);
    m.h.sumar({ monto: "0.0050000", nota: `tk:o:${ana.id}` }, { monto: "0.0050000", nota: `tk:o:${beto.id}` });
    // Ya dado ese sorteo, otro pago ínfimo no hace avanzar nada y solo se cuenta.
    m.h.sumar({ monto: "0.0050000", nota: `tk:o:${beto.id}` });
    await m.lector.leer();
    expect([quedan(m), quedan(m, "usr_beto")]).toEqual([10, 3]);
    expect(m.cobros.orden(ana.id)?.pagada).not.toBeNull();
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(11);
  });

  it("con el tope lleno, completar de a 0,05 en varios pagos también llega", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const nota = `tk:o:${ana.id}`;
    m.h.sumar({ monto: "9.3000000", nota });
    llenarElTope(m, nota);
    for (let i = 0; i < 4; i++) m.h.sumar({ monto: "0.0500000", nota });
    await m.lector.leer();
    expect(m.cobros.orden(ana.id)?.pagada).not.toBeNull();
    expect(quedan(m)).toBe(10);
  });

  it("sin la venta por unidad, el pago chico que completa la orden la deja pagada con el tope lleno", async () => {
    const m = montarPagos();
    const ana = m.persona("usr_ana");
    const id = idDe(await m.orden(ana.token, "alta"));
    const monto = m.cobros.orden(id)?.monto ?? 0;
    const nota = `tk:o:${id}`;
    m.h.sumar({ monto: comoHorizon(minimoDe(monto) - 50_000), nota });
    llenarElTope(m as M, nota);
    await m.lector.leer();
    expect(m.cobros.orden(id)?.pagada).toBeNull();
    m.h.sumar({ monto: "0.0050000", nota });
    await m.lector.leer();
    expect(m.cobros.orden(id)?.pagada).not.toBeNull();
  });

  it("los pagos chicos a una orden pagada o cerrada tienen el mismo tope, y el repetido de verdad queda para devolver", async () => {
    const m = montar();
    const ana = await conOrden(m, 10);
    const beto = await conOrden(m, 5, "usr_beto");
    m.h.sumar({ monto: "10.0000000", nota: `tk:o:${ana.id}` }, { monto: "0.5000000", nota: `tk:o:${beto.id}` });
    await m.lector.leer();
    expect(m.cobros.cerrar({ orden: beto.id, ref: "devolucion-0001" })).toMatchObject({ ok: true });
    for (let i = 0; i < 300; i++) m.h.sumar({ monto: "0.0000001", nota: `tk:o:${ana.id}` }, { monto: "0.0000001", nota: `tk:o:${beto.id}` });
    const [repetido, cerrada] = m.h.sumar({ monto: "0.0100000", nota: `tk:o:${ana.id}` }, { monto: "0.0100000", nota: `tk:o:${beto.id}` });
    await m.lector.leer();
    const de = (id: string) => m.sueltos().filter((s) => s.orden === id);
    expect(de(ana.id)).toHaveLength(CHICOS_POR_ORDEN + 1);
    expect(de(beto.id)).toHaveLength(CHICOS_POR_ORDEN + 1);
    expect(de(ana.id).find((s) => s.operacion === repetido)).toMatchObject({ motivo: "repetido", monto: 100_000 });
    expect(de(beto.id).find((s) => s.operacion === cerrada)).toMatchObject({ motivo: "cerrada", monto: 100_000 });
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(600 - 2 * CHICOS_POR_ORDEN);
  });

  it("una orden que ya tenía muchos pagos chicos guardados sigue con su suma y no escribe más", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const nota = `tk:o:${ana.id}`;
    for (let i = 0; i < 500; i++) m.sql.exec("INSERT INTO pagos (operacion, paging_token, tx, orden, de, monto, ms) VALUES (?, ?, '', ?, 'G', 10000, 1)", String(i + 1), String(i + 1), ana.id);
    m.h.sumar({ monto: "0.0010000", nota }, { monto: "9.5000000", nota });
    await m.lector.leer();
    expect(m.filasDePagos()).toHaveLength(501);
    expect(quedan(m)).toBe(10);
    expect(m.cobros.recibido(ana.id)).toBe(100_000_000);
  });

  it("lo que dio una orden y sus pagos chicos se buscan por un índice, sin recorrer las tablas", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const vistas: string[] = [];
    const exec = m.sql.exec;
    m.sql.exec = (consulta, ...enlaces) => {
      if (/FROM derechos (d )?WHERE|FROM pagos_sueltos WHERE orden/.test(consulta)) {
        for (const f of exec(`EXPLAIN QUERY PLAN ${consulta}`, ...enlaces).toArray()) vistas.push(String(f.detail));
      }
      return exec(consulta, ...enlaces);
    };
    m.cobros.dadosDeOrden(ana.id);
    m.cobros.sorteosEnOrdenesVivas(m.hora());
    m.h.sumar({ monto: "0.0000001", nota: `tk:o:${ana.id}` });
    await m.lector.leer();
    m.sql.exec = exec;
    const deLasTablas = vistas.filter((d) => /derechos|pagos_sueltos|\bd\b/.test(d));
    expect(deLasTablas.length).toBeGreaterThanOrEqual(3);
    for (const d of deLasTablas) expect(d).toMatch(/^SEARCH .* USING .*INDEX/);
  });

  it("el contador de los pagos chicos es del día: al otro día empieza de cero", async () => {
    const m = montar();
    const ana = await conOrden(m);
    m.h.sumar({ monto: "0.0000001" });
    await m.pago(ana.token, ana.id);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(1);
    expect(JSON.parse(m.cupos.ajuste(AJUSTE_PAGOS_CHICOS) ?? "{}")).toEqual({ dia: new Date(m.hora()).toISOString().slice(0, 10), n: 1 });
    m.mover(24 * 3_600_000);
    expect(m.cobros.pagosChicosHoy(m.hora())).toBe(0);
  });

  it("sin la venta por unidad, los pagos chicos escriben su fila y la lectura es de cinco páginas, como siempre", async () => {
    const m = montarPagos();
    const ana = m.persona("usr_ana");
    const id = idDe(await m.orden(ana.token, "alta"));
    for (let i = 0; i < 1100; i++) m.h.sumar({ monto: "0.0000001" });
    await m.pago(ana.token, id);
    expect(m.h.estado.pedidos).toHaveLength(PAGINAS);
    expect(m.sueltos()).toHaveLength(PAGINAS * POR_PAGINA);
    expect(m.cupos.ajuste(AJUSTE_PAGOS_CHICOS)).toBeUndefined();
  });
});

describe("el costo de un retiro, con la lectura nueva", () => {
  const CUENTA_RETIRO = Keypair.random().publicKey();
  const INTERNA = "a".repeat(64);
  const PAGADOR_OTRO = Keypair.random().publicKey();

  function conCostos(m: M) {
    const uso = new UsoDePagos(m.sql);
    const cobros = new Cobros(m.sql, m.cupos, { costos: uso, vigilante: true });
    const lector = new LectorDeCobros({ cobros, cuenta: COBROS, fetch: m.h.fetch, reloj: m.hora, cadaMs: 0, alDia: true });
    const pedido: PedidoDePago = {
      hash: INTERNA,
      envuelta: "b".repeat(64),
      forma: "retiro",
      cuenta: CUENTA_RETIRO,
      delLibro: true,
      estimado: 30_000,
      vence: 1,
      premio: null,
      costo: 5_000_000,
    };
    expect(uso.reservar(pedido, m.hora(), { topePagos: 20_000_000, rechazosPorDia: 20 })).toEqual({ ok: true, yaContado: false });
    return { cobros, lector };
  }

  it("0,50 justos de un retiro siguen siendo cobrado", async () => {
    const m = montar();
    const { cobros, lector } = conCostos(m);
    const [op] = m.h.sumar({ monto: "0.5000000", de: CUENTA_RETIRO, tx: INTERNA });
    expect(await lector.leer()).toEqual({ ok: true });
    const cobrado = { operacion: op, activo: "USDC", monto: 5_000_000, nota: null, motivo: "costo-retiro", estado: "cobrado", orden: null };
    expect(m.sueltos()).toEqual([cobrado]);
    expect(cobros.pagosChicosHoy(m.hora())).toBe(0);
  });

  it("los costos que quedaron sueltos se reconocen solo si son de las últimas 72 horas", async () => {
    const m = montar();
    const { lector } = conCostos(m);
    // Dos sueltos de antes, como los dejaba una lectura sin el reconocimiento: uno de hace 71 horas y otro de hace 73.
    const fila = [
      "INSERT INTO pagos_sueltos (operacion, tx, de, activo, monto, nota, motivo, estado, orden, ref, ms)",
      "VALUES (?, ?, ?, 'USDC', 5000000, NULL, 'sin-nota', 'suelto', NULL, NULL, ?)",
    ].join(" ");
    m.sql.exec(fila, "1", INTERNA, CUENTA_RETIRO, m.hora() - RECLASIFICAR_MS + 3_600_000);
    m.sql.exec(fila, "2", INTERNA, CUENTA_RETIRO, m.hora() - RECLASIFICAR_MS - 3_600_000);
    await lector.leer();
    expect(m.sueltos().map((s) => [s.operacion, s.estado])).toEqual([
      ["2", "suelto"],
      ["1", "cobrado"],
    ]);
  });

  it("recorre los sueltos por páginas: 500 que no son costos no tapan un costo que quedó detrás", async () => {
    const m = montar();
    const { lector } = conCostos(m);
    const fila = [
      "INSERT INTO pagos_sueltos (operacion, tx, de, activo, monto, nota, motivo, estado, orden, ref, ms)",
      "VALUES (?, ?, ?, 'USDC', ?, NULL, 'sin-nota', 'suelto', NULL, NULL, ?)",
    ].join(" ");
    const desde = m.hora() - 3_600_000;
    for (let i = 0; i < RECLASIFICAR_POR_VUELTA; i++) m.sql.exec(fila, `b${String(i).padStart(4, "0")}`, `tx${i}`, PAGADOR_OTRO, 1_000_000, desde + i);
    m.sql.exec(fila, "costo", INTERNA, CUENTA_RETIRO, 5_000_000, desde + RECLASIFICAR_POR_VUELTA);
    const estadoDelCosto = () => m.sql.exec("SELECT estado FROM pagos_sueltos WHERE operacion = 'costo'").toArray()[0]?.estado;
    // La primera vuelta mira los primeros 500 y anota por dónde sigue.
    await lector.leer();
    expect(estadoDelCosto()).toBe("suelto");
    expect(m.cupos.ajuste(AJUSTE_RECLASIFICAR)).toBe(`${desde + RECLASIFICAR_POR_VUELTA - 1}:b0499`);
    // La segunda sigue desde ahí, encuentra el costo y, con la página corta, la próxima empieza de nuevo.
    await lector.leer();
    expect(estadoDelCosto()).toBe("cobrado");
    expect(m.cupos.ajuste(AJUSTE_RECLASIFICAR)).toBe("");
  });
});

describe("asignar a mano", () => {
  it("a una orden creada después del pago da error y el suelto queda como estaba", async () => {
    const m = montar();
    const [op] = m.h.sumar({ monto: "10.0000000", ms: m.hora() - 60_000 });
    const beto = m.persona("usr_beto");
    // La lectura de antes deja el pago suelto, sin nota.
    await m.admin.atender("sueltos-lista", {});
    const id = idDe(await m.ordenPorUnidad(beto.token, 10));
    expect(await m.admin.atender("sueltos-asignar", { operacion: op, orden: id })).toEqual({ estado: 409, cuerpo: { motivo: "orden-posterior" } });
    expect(m.sueltos()).toEqual([expect.objectContaining({ operacion: op, estado: "suelto", orden: null })]);
    expect(quedan(m, "usr_beto")).toBe(0);
  });

  it("a una orden de esa persona creada antes del pago, sí", async () => {
    const m = montar();
    const ana = await conOrden(m);
    const [op] = m.h.sumar({ monto: "10.0000000", ms: m.hora() + 60_000 });
    await m.admin.atender("sueltos-lista", {});
    const r = await m.admin.atender("sueltos-asignar", { operacion: op, orden: ana.id });
    expect(r).toEqual({ estado: 200, cuerpo: { ok: true, pagada: true, sobrante: "0" } });
    expect(quedan(m)).toBe(10);
  });
});
