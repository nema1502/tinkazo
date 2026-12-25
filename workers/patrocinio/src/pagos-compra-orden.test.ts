/**
 * Lo que la compra con un toque le pide a la venta y a la vigilancia: que la orden que se devuelve alcance para pagarla, y que cada firma
 * de una compra quede explicada una sola vez.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { SECRETO_CUPON, codigo } from "./altas-prueba";
import { AJUSTE_VENTA_PAUSADA, Cobros, ORDEN_VIVE_MS, VIDA_PARA_PAGAR_MS } from "./cobros";
import { IDS, montarPagos } from "./cobros-prueba";
import { DIA_MS, type Producto } from "./config";
import { Cupos } from "./cupos";
import { FIRMAS_POR_ORDEN, UsoDePagos } from "./pagos-uso";
import { PuertaAltas } from "./rutas-altas";
import { sqlDePrueba } from "./sqlite-prueba";

const T0 = 1_790_000_000_000;
const CINCO: Producto = { id: "sorteo", usdc: "2.45", monto: 24_500_000, sorteos: 5, dias: 365 };

describe("la orden que está por vencer", () => {
  function montar() {
    const sql = sqlDePrueba();
    const cupos = new Cupos(sql);
    let i = 0;
    const cobros = new Cobros(sql, cupos, { idAlAzar: () => IDS[i++] ?? "QQQQ9999" });
    const pedir = (ahora: number, o: Partial<Parameters<Cobros["crearOrden"]>[0]> = {}) => {
      const r = cobros.crearOrden({ usuario: "usr_ana", producto: CINCO, conVidaMs: VIDA_PARA_PAGAR_MS, ...o }, ahora);
      if (!r.ok) throw new Error(r.motivo);
      return r.orden;
    };
    return { sql, cupos, cobros, pedir };
  }
  const CASI = T0 + ORDEN_VIVE_MS - VIDA_PARA_PAGAR_MS + 1;

  it("vuelve con tiempo para pagarla, y la que tiene de sobra no se toca", () => {
    const m = montar();
    const o = m.pedir(T0);
    expect(m.pedir(CASI - 2)).toMatchObject({ id: o.id, vence: T0 + ORDEN_VIVE_MS });
    expect(m.pedir(CASI)).toMatchObject({ id: o.id, vence: CASI + ORDEN_VIVE_MS });
  });

  it("sin la compra con un toque, como siempre: la misma, con lo que le quede", () => {
    const m = montar();
    const o = m.pedir(T0);
    expect(m.pedir(CASI, { conVidaMs: 0 })).toEqual(o);
  });

  it("no guarda un precio viejo ni saltea la pausa o un freno", () => {
    const m = montar();
    const o = m.pedir(T0);
    expect(m.pedir(CASI, { producto: { ...CINCO, usdc: "3", monto: 30_000_000 } })).toEqual(o);
    expect(m.pedir(CASI, { freno: () => "altas-pausadas" })).toEqual(o);
    m.cupos.fijarAjuste(AJUSTE_VENTA_PAUSADA, "1", T0);
    expect(m.pedir(CASI)).toEqual(o);
  });

  it("con algo pagado se renueva igual, para completar lo que falta", () => {
    const m = montar();
    const o = m.pedir(T0);
    m.sql.exec("INSERT INTO pagos (operacion, paging_token, tx, orden, de, monto, ms) VALUES ('1', '1', 'x', ?, 'G', 10000000, ?)", o.id, T0);
    expect(m.pedir(CASI, { producto: { ...CINCO, monto: 30_000_000 } })).toMatchObject({ id: o.id, vence: CASI + ORDEN_VIVE_MS });
  });
});

describe("las firmas de las compras en la vigilancia", () => {
  const hash = (n: number): string => n.toString(16).padStart(64, "0");
  const LIM = { topePagos: 100_000_000, rechazosPorDia: 100 };

  function montar() {
    const m = montarPagos({ PAGOS_COMPRA: "1" });
    const uso = new UsoDePagos(m.sql);
    const puerta = new PuertaAltas({ cfg: m.cfg, cupos: m.cupos, altas: m.altas, pollar: m.pollar, cuponSecreto: SECRETO_CUPON, red: m.red, reloj: m.hora, registrar: () => {}, cobros: m.cobros, lector: m.lector, compras: m.compras, pagos: uso });
    let n = 0;
    const comprar = (orden: string, cuenta = Keypair.random().publicKey(), delLibro = false) => {
      const h = hash(++n);
      const r = uso.reservar({ hash: h, envuelta: hash(1000 + n), forma: "compra", cuenta, delLibro, estimado: 20_000, vence: 1, premio: null, costo: null, orden }, m.hora(), LIM);
      if (!r.ok) throw new Error(r.motivo);
      return { hash: h, envuelta: hash(1000 + n) };
    };
    return { m, uso, puerta, comprar };
  }

  it("la de una persona de la llave, que no está en el libro, queda explicada", async () => {
    const { m, uso, puerta, comprar } = montar();
    uso.cerrar(comprar(IDS[0] as string).hash, "ok", 200);
    expect(uso.firmas(m.hora() - DIA_MS)).toEqual({ premios: 0, retiros: 0, compras: 1 });
    expect(await puerta.vigilancia()).toMatchObject({ firmas: { explicadas: 1, pagosConSaldo: 0 }, firmasPagos: { compras: 1 } });
  });

  it("de una cuenta del libro van todas, también las que no entraron", () => {
    const { m, uso, comprar } = montar();
    const cuenta = Keypair.random().publicKey();
    uso.cerrar(comprar(IDS[0] as string, cuenta, true).hash, "fallo", 200);
    uso.devolver(comprar(IDS[0] as string, cuenta, true).hash);
    uso.cerrar(comprar(IDS[0] as string, cuenta, true).hash, "ok", 200);
    expect(uso.firmas(m.hora() - DIA_MS).compras).toBe(3);
  });

  it("(ataque) las que la red rechaza gratis, desde cualquier billetera y en muchas órdenes, no explican ninguna firma", () => {
    const { m, uso, comprar } = montar();
    for (const orden of IDS.slice(0, 5)) uso.devolver(comprar(orden).hash);
    expect(uso.firmas(m.hora() - DIA_MS)).toEqual({ premios: 0, retiros: 0 });
    // Las que un ledger aplicó cuentan una sola por orden.
    for (let i = 0; i < 3; i++) uso.cerrar(comprar(IDS[0] as string).hash, "fallo", 200);
    expect(uso.firmas(m.hora() - DIA_MS).compras).toBe(1);
  });

  it("una orden con muchos intentos no tapa firmas de otro lado", () => {
    const { m, uso, comprar } = montar();
    for (let i = 0; i < FIRMAS_POR_ORDEN + 5; i++) uso.devolver(comprar(IDS[0] as string, undefined, true).hash);
    uso.cerrar(comprar(IDS[1] as string).hash, "ok", 200);
    expect(uso.firmas(m.hora() - DIA_MS).compras).toBe(FIRMAS_POR_ORDEN + 1);
  });

  it("la de una cuenta del libro se cuenta una sola vez, y la que se pagó a mano sigue como antes", async () => {
    const { m, uso, puerta, comprar } = montar();
    const pagar = async (usuario: string, n: number, conElPortero: boolean) => {
      await m.lote([codigo(n)], { lote: `lote-${n}` });
      const p = m.persona(usuario);
      await m.cupon(p.token, codigo(n));
      const { id } = ((await m.orden(p.token, "p10")).cuerpo as { orden: { id: string } }).orden;
      const t = conElPortero ? comprar(id, p.cuenta as string) : null;
      if (t) uso.cerrar(t.hash, "ok", 200);
      m.h.sumar({ monto: "5.0000000", nota: `tk:o:${id}`, de: p.cuenta as string, ms: m.hora(), ...(t ? { tx: t.envuelta, interna: t.hash } : {}) });
      expect(await m.pago(p.token, id)).toMatchObject({ cuerpo: { pagada: true } });
    };
    await pagar("usr_ana", 1, true);
    expect(await puerta.vigilancia()).toMatchObject({ firmas: { pagosConSaldo: 0 }, firmasPagos: { compras: 1 } });
    await pagar("usr_nora", 2, false);
    expect(await puerta.vigilancia()).toMatchObject({ firmas: { pagosConSaldo: 1 }, firmasPagos: { compras: 1 } });
  });
});
