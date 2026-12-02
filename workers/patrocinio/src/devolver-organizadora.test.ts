/**
 * Devolver la inscripción de una campaña sin perder: antes de devolverla a mano, quien opera le pide al portero que quite los
 * sorteos sin usar que dio su acceso (`Altas.devolverOrganizadora` y `POST /v1/admin/campanas/devolver`). Los usados se descuentan
 * de lo que se devuelve, y el evento devuelto no vuelve a dar acceso aunque su pago siga a la vista en la red. Las cuentas son
 * inventadas.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { Administracion } from "./admin";
import { SECRETO_CUPON, T0, montarAltas } from "./altas-prueba";
import { DEVOLUCIONES_POR_DIA, DEVOLUCIONES_POR_DIA_EN_TOTAL } from "./servicio";

const EVENTO = "mi-campana-ab12-2026-12-05-1800";
const cuentaNueva = () => Keypair.random().publicKey();
const LIM = { maxSellos: 100, maxSorteos: 100, topeGeneral: 150_000_000, reservaSorteo: 82_000, porSorteos: true };
const D = { ronda: 33_939_006, huellaLista: "d".repeat(64), faltaban: 25, tope: DEVOLUCIONES_POR_DIA, topeGeneral: DEVOLUCIONES_POR_DIA_EN_TOTAL };
const SELLO = "e".repeat(64);
const OTRO_SELLO = "f".repeat(64);

function montar() {
  const m = montarAltas();
  const admin = new Administracion({ cfg: m.cfg, cupos: m.cupos, altas: m.altas, cuponSecreto: SECRETO_CUPON, red: m.red, reloj: m.hora });
  const acceso = (cuenta: string, evento = EVENTO) => m.puerta.organizadora({ cuenta, evento });
  const devolver = (cuenta: string, evento = EVENTO, ref = "devolucion-0001") => admin.atender("campanas-devolver", { cuenta, evento, ref });
  /** Gasta `n` sorteos del acceso de ese evento, como lo haría un sello. */
  const usar = (n: number, evento = EVENTO) => m.sql.exec("UPDATE derechos SET usados = usados + ? WHERE ref = ?", n, `campana:${evento}`);
  const quedan = (cuenta: string) => m.cupos.quedan({ cuenta }, m.hora()).quedan;
  /** Un sello de verdad: gasta un sorteo del acceso de la cuenta por el camino de siempre (`Cupos.reservar`), no un UPDATE. */
  const sellar = (cuenta: string, hash = SELLO) =>
    m.cupos.reservar({ hash, cuenta, metodo: "seal", estimado: 100_000, vence: Math.floor(m.hora() / 1000) + 240, ganadores: 1 }, m.hora(), LIM);
  return { ...m, admin, acceso, devolver, usar, quedan, sellar };
}

describe("devolver la inscripción de una campaña", () => {
  it("sin usar nada: quita los 3 sorteos, dice que se dieron 3 y se usaron 0", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    expect(m.quedan(cuenta)).toBe(3);
    expect(await m.devolver(cuenta)).toEqual({ estado: 200, cuerpo: { ok: true, repetido: false, dados: 3, usados: 0, quitados: 3 } });
    expect(m.quedan(cuenta)).toBe(0);
  });

  it("con sorteos ya usados: deja los usados y quita el resto", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    m.usar(2);
    expect(m.quedan(cuenta)).toBe(1);
    expect((await m.devolver(cuenta)).cuerpo).toEqual({ ok: true, repetido: false, dados: 3, usados: 2, quitados: 1 });
    expect(m.quedan(cuenta)).toBe(0);
  });

  it("con todos usados no quita nada y lo dice", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    m.usar(3);
    expect((await m.devolver(cuenta)).cuerpo).toEqual({ ok: true, repetido: false, dados: 3, usados: 3, quitados: 0 });
  });

  it("dos veces: la segunda es repetida, con los números de la primera, y no cambia nada", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    expect(m.sellar(cuenta)).toMatchObject({ ok: true });
    await m.devolver(cuenta);
    const antes = m.sql.exec("SELECT * FROM derechos").toArray();
    m.mover(1000);
    expect((await m.devolver(cuenta, EVENTO, "devolucion-0002")).cuerpo).toEqual({ ok: true, repetido: true, dados: 3, usados: 1, quitados: 2 });
    expect(m.sql.exec("SELECT ref FROM campanas_devueltas").toArray()).toEqual([{ ref: "devolucion-0001" }]);
    expect(m.sql.exec("SELECT * FROM derechos").toArray()).toEqual(antes);
  });

  it("un sello que entró tarde y se devuelve después (devolverSelloTardio) no revive el derecho vencido: su sorteo vuelve en uno nuevo de un día", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    // El sello gasta uno de los 3 sorteos del acceso de este evento y la red lo rechaza por la ronda muy cerca.
    expect(m.sellar(cuenta)).toMatchObject({ ok: true });
    m.cupos.cerrar(SELLO, "fallo", 6_000);
    expect((await m.devolver(cuenta)).cuerpo).toEqual({ ok: true, repetido: false, dados: 3, usados: 1, quitados: 2 });
    expect(m.quedan(cuenta)).toBe(0);
    m.mover(60_000);
    // El derecho de la inscripción ya venció: el sorteo no vuelve a él, vuelve en un derecho nuevo del mismo dueño que dura un día.
    expect(m.cupos.devolverSelloTardio(SELLO, m.hora(), D)).toEqual({ que: "devuelto", sorteos: 1, aNuevo: 1 });
    expect(m.quedan(cuenta)).toBe(1);
    const derechos = m.sql.exec("SELECT ref, sorteos, usados, vence FROM derechos ORDER BY id").toArray();
    expect(derechos[0]).toMatchObject({ ref: `campana:${EVENTO}`, sorteos: 1, usados: 1 });
    expect(Number(derechos[0]?.vence)).toBeLessThanOrEqual(m.hora());
    expect(derechos[1]).toMatchObject({ ref: `devuelto:${SELLO}:1`, sorteos: 1, usados: 0, vence: m.hora() + 24 * 3_600_000 });
    // Ese sorteo ya se descontó de lo que se devuelve (era uno de los usados): quien opera lo ve igual en la segunda corrida.
    expect((await m.devolver(cuenta, EVENTO, "devolucion-0002")).cuerpo).toEqual({ ok: true, repetido: true, dados: 3, usados: 1, quitados: 2 });
    expect(m.quedan(cuenta)).toBe(1);
  });

  it("un sello que la red rechazó sin entrar a ningún ledger (devolver) devuelve su sorteo al derecho vencido: no se puede usar", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    // Un sello en vuelo cuando se devolvió: ya contaba como usado.
    expect(m.sellar(cuenta, OTRO_SELLO)).toMatchObject({ ok: true });
    expect((await m.devolver(cuenta)).cuerpo).toEqual({ ok: true, repetido: false, dados: 3, usados: 1, quitados: 2 });
    m.mover(60_000);
    m.cupos.devolver(OTRO_SELLO, m.hora());
    expect(m.sql.exec("SELECT sorteos, usados FROM derechos WHERE ref = ?", `campana:${EVENTO}`).toArray()).toEqual([{ sorteos: 1, usados: 0 }]);
    // El derecho ya venció: ese sorteo no se puede sellar. Quien opera lo da a mano si hace falta.
    expect(m.quedan(cuenta)).toBe(0);
  });

  it("después de devolverla, el mismo evento no vuelve a dar acceso: 409 evento-devuelto y nada de sorteos", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    await m.devolver(cuenta);
    expect(await m.acceso(cuenta)).toEqual({ estado: 409, cuerpo: { motivo: "evento-devuelto" } });
    expect(m.quedan(cuenta)).toBe(0);
  });

  it("un evento que nunca dio acceso (pagado y sin activar) se devuelve con cero dados y ya no da acceso", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    expect((await m.devolver(cuenta)).cuerpo).toEqual({ ok: true, repetido: false, dados: 0, usados: 0, quitados: 0 });
    expect(await m.acceso(cuenta)).toEqual({ estado: 409, cuerpo: { motivo: "evento-devuelto" } });
    expect(m.cupos.estaEnElLibro(cuenta)).toBe(false);
  });

  it("otro evento de la misma cuenta, el del día nuevo, da sus 3 sorteos como siempre", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    m.usar(1);
    await m.devolver(cuenta);
    const nuevo = "mi-campana-ab12-2026-12-12-1800";
    expect(await m.acceso(cuenta, nuevo)).toEqual({ estado: 200, cuerpo: { ok: true, ya: false } });
    expect(m.quedan(cuenta)).toBe(3);
  });

  it("con otra cuenta que la del acceso es 409 otra-cuenta y no toca nada", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    expect(await m.devolver(cuentaNueva())).toEqual({ estado: 409, cuerpo: { motivo: "otra-cuenta" } });
    expect(m.quedan(cuenta)).toBe(3);
    expect(m.sql.exec("SELECT * FROM campanas_devueltas").toArray()).toEqual([]);
    // Y repetido con otra cuenta tampoco cambia la cuenta anotada.
    await m.devolver(cuenta);
    expect(await m.devolver(cuentaNueva())).toEqual({ estado: 409, cuerpo: { motivo: "otra-cuenta" } });
  });

  it("un pedido mal armado es 400 cuerpo", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    for (const malo of [
      { cuenta: "G-no", evento: EVENTO, ref: "r-1" },
      { cuenta, evento: "Con Mayúsculas", ref: "r-1" },
      { cuenta, evento: EVENTO, ref: "" },
      { cuenta, evento: EVENTO },
    ]) {
      expect(await m.admin.atender("campanas-devolver", malo), JSON.stringify(malo)).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    }
  });

  it("la inscripción de otro evento sigue intacta", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta, "otra-campana-cd34");
    await m.acceso(cuenta);
    await m.devolver(cuenta);
    expect(m.quedan(cuenta)).toBe(3);
    expect(m.hora()).toBeGreaterThanOrEqual(T0);
  });
});
