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

const EVENTO = "mi-campana-ab12-2026-12-05-1800";
const cuentaNueva = () => Keypair.random().publicKey();

function montar() {
  const m = montarAltas();
  const admin = new Administracion({ cfg: m.cfg, cupos: m.cupos, altas: m.altas, cuponSecreto: SECRETO_CUPON, red: m.red, reloj: m.hora });
  const acceso = (cuenta: string, evento = EVENTO) => m.puerta.organizadora({ cuenta, evento });
  const devolver = (cuenta: string, evento = EVENTO, ref = "devolucion-0001") => admin.atender("campanas-devolver", { cuenta, evento, ref });
  /** Gasta `n` sorteos del acceso de ese evento, como lo haría un sello. */
  const usar = (n: number, evento = EVENTO) => m.sql.exec("UPDATE derechos SET usados = usados + ? WHERE ref = ?", n, `campana:${evento}`);
  const quedan = (cuenta: string) => m.cupos.quedan({ cuenta }, m.hora()).quedan;
  return { ...m, admin, acceso, devolver, usar, quedan };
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

  it("dos veces: la segunda es repetida, con los números de la primera, aunque después se haya devuelto un sorteo al derecho", async () => {
    const m = montar();
    const cuenta = cuentaNueva();
    await m.acceso(cuenta);
    m.usar(1);
    await m.devolver(cuenta);
    // Un sello tardío que devuelve su sorteo no lo revive: lo que queda del derecho ya venció.
    m.sql.exec("UPDATE derechos SET usados = MAX(0, usados - 1) WHERE ref = ?", `campana:${EVENTO}`);
    m.mover(1000);
    expect(m.quedan(cuenta)).toBe(0);
    expect((await m.devolver(cuenta, EVENTO, "devolucion-0002")).cuerpo).toEqual({ ok: true, repetido: true, dados: 3, usados: 1, quitados: 2 });
    expect(m.sql.exec("SELECT ref FROM campanas_devueltas").toArray()).toEqual([{ ref: "devolucion-0001" }]);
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
