import { describe, expect, it } from "vitest";
import { LOTE, codigo } from "./altas-prueba";
import { montarPagos } from "./cobros-prueba";
import { RESERVA_QR_PRIMERA, RESERVA_QR_SIGUIENTE } from "./compras";
import { type Env, RESERVA_CARGA_CREDITOS } from "./config";
import { MEMORIA_CREDITOS_MS } from "./pollar";
import { PISO_BASE } from "./rutas-altas";

/**
 * El piso de créditos con las dos variables en "0", como corre en mainnet: no se promete nada por sorteo ni por alta,
 * así que el piso queda en la base y un canje no cuesta créditos. Los valores por defecto (40 y 30) subirían el piso con
 * cada canje y la reserva de cada compra, y cada aserción de acá falla con ellos. Sin red ni Cloudflare.
 */

const CEROS: Partial<Env> = { CREDITOS_POR_SORTEO: "0", CREDITOS_POR_ALTA: "0" };
const ABIERTA: Partial<Env> = { COMPRAS_QR: "1", CARGAS: "1", COMPRAS_QR_DIA: "5", ...CEROS };

/** Una persona con su billetera y en la lista del piloto, igual que en compras.test.ts. */
function enPiloto(m: ReturnType<typeof montarPagos>, usuario: string) {
  const p = m.persona(usuario);
  m.cupos.transaccion(() => m.compras.sumarPiloto(p.cuenta as string, m.hora()));
  return p;
}

describe("el piso en 0, como en mainnet", () => {
  it("los números que dicen los documentos son los del código: 300 de piso, 380 y 150 de la carga y 400 de la reserva de la venta", () => {
    expect([PISO_BASE, RESERVA_QR_PRIMERA, RESERVA_QR_SIGUIENTE, RESERVA_CARGA_CREDITOS]).toEqual([300, 380, 150, 400]);
  });

  it("el piso no sube con lo prometido: cada canje lo deja en la base y el margen es el de siempre", async () => {
    const m = montarPagos(CEROS);
    const ana = m.persona("usr_ana");
    const beto = m.persona("usr_beto");
    await m.lote([codigo(1)], { lote: "uno" });
    await m.cupon(ana.token, codigo(1));
    expect(await m.puerta.resumen()).toMatchObject({ piso: PISO_BASE, margen: 100_000 - PISO_BASE });
    await m.lote([codigo(2)], { lote: "dos" });
    await m.cupon(beto.token, codigo(2));
    expect(await m.puerta.resumen()).toMatchObject({ piso: PISO_BASE, margen: 100_000 - PISO_BASE });
  });

  it("la pausa pasa justo en 300 y frena en 299, y lo ya dado no sube el piso", async () => {
    const m = montarPagos(CEROS);
    const ana = m.persona("usr_ana");
    const beto = m.persona("usr_beto");
    await m.lote([codigo(1), codigo(2)]);
    m.pm.creditos = PISO_BASE - 1;
    expect(await m.cupon(ana.token, codigo(1))).toEqual({ estado: 503, cuerpo: { motivo: "altas-pausadas" } });
    expect(m.altas.estadoDelLote(LOTE)).toMatchObject({ canjeados: 0 });
    m.pm.creditos = PISO_BASE;
    m.mover(MEMORIA_CREDITOS_MS + 1);
    expect((await m.cupon(ana.token, codigo(1))).estado).toBe(200);
    // Con 0 por sorteo y por alta, el canje no cuesta nada: el piso no sube y el segundo también pasa con los mismos 300.
    expect((await m.cupon(beto.token, codigo(2))).estado).toBe(200);
  });

  it("la reserva de una compra con QR es solo la carga: 380 y después 150", async () => {
    const m = montarPagos(ABIERTA);
    const ana = enPiloto(m, "usr_ana");
    expect((await m.empezar(ana.token, "alta")).estado).toBe(200);
    expect(m.compras.reservas(m.hora())).toBe(RESERVA_QR_PRIMERA);
    expect(await m.puerta.resumen()).toMatchObject({
      piso: PISO_BASE,
      reservasCompras: RESERVA_QR_PRIMERA,
      margenLibre: 100_000 - PISO_BASE - RESERVA_QR_PRIMERA,
    });
    await m.cargar(ana.token, "alta");
    const r = await m.orden(ana.token, "alta");
    const id = (r.cuerpo as { orden: { id: string } }).orden.id;
    m.h.sumar({ monto: "6.1500000", nota: `tk:o:${id}` });
    expect(await m.pago(ana.token, id)).toMatchObject({ estado: 200, cuerpo: { pagada: true } });
    expect(m.compras.pagoLaPrimera("usr_ana")).toBe(true);
    expect(await m.empezar(ana.token, "p10")).toMatchObject({ estado: 200, cuerpo: { permiso: { producto: "p10", primera: false } } });
    expect(m.compras.reservas(m.hora())).toBe(RESERVA_QR_SIGUIENTE);
  });

  it("la carga con QR pide el piso en 300 más las reservas más 400, y nada de lo prometido", async () => {
    // Sin compras ni canjes, el umbral es el piso más la reserva de la carga.
    const sola = montarPagos(ABIERTA);
    sola.pm.creditos = PISO_BASE + RESERVA_CARGA_CREDITOS;
    expect(await sola.puerta.cargaAbierta()).toBe(false);
    sola.pm.creditos += 1;
    sola.mover(MEMORIA_CREDITOS_MS + 1);
    expect(await sola.puerta.cargaAbierta()).toBe(true);

    // Con un canje ya hecho, el umbral no se mueve: lo prometido no sube el piso.
    const canjeada = montarPagos(ABIERTA);
    await canjeada.lote([codigo(1)]);
    const beto = canjeada.persona("usr_beto");
    expect((await canjeada.cupon(beto.token, codigo(1))).estado).toBe(200);
    canjeada.pm.creditos = PISO_BASE + RESERVA_CARGA_CREDITOS;
    canjeada.mover(MEMORIA_CREDITOS_MS + 1);
    expect(await canjeada.puerta.cargaAbierta()).toBe(false);
    canjeada.pm.creditos += 1;
    canjeada.mover(MEMORIA_CREDITOS_MS + 1);
    expect(await canjeada.puerta.cargaAbierta()).toBe(true);

    // Con una compra empezada que reserva 380, el umbral suma esa reserva. Sin cargar dura una hora y dos avances de un
    // minuto no la vencen.
    const comprada = montarPagos(ABIERTA);
    const ana = enPiloto(comprada, "usr_ana");
    expect((await comprada.empezar(ana.token, "alta")).estado).toBe(200);
    comprada.pm.creditos = PISO_BASE + RESERVA_QR_PRIMERA + RESERVA_CARGA_CREDITOS;
    comprada.mover(MEMORIA_CREDITOS_MS + 1);
    expect(await comprada.puerta.cargaAbierta()).toBe(false);
    comprada.pm.creditos += 1;
    comprada.mover(MEMORIA_CREDITOS_MS + 1);
    expect(await comprada.puerta.cargaAbierta()).toBe(true);
  });
});
