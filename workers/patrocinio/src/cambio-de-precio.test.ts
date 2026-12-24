import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { ORDEN_VIVE_MS, minimoDe, productoPorUnidad, usdcTexto } from "./cobros";
import { montarPagos } from "./cobros-prueba";
import { UNIDAD_MAXIMO, leerPrecios } from "./config";
import { PRECIOS_DE_HOY, UNIDAD_DE_HOY, comoHorizon } from "./precio-de-hoy-prueba";

/**
 * Cambiar el precio de un evento con órdenes a medio pagar. La orden guarda el precio con que nació: quien ya tenía los datos
 * para pagar paga ese monto y recibe lo suyo. Quien vuelve a pedirla sin haber pagado nada la ve al precio de hoy si bajó, con
 * la misma nota. Sin red: el Horizon y el Pollar son de mentira.
 */

/** El precio con el que nacieron las órdenes de antes del cambio. */
const ANTES = "sorteo:0.50:1:365";
const DE_ANTES = leerPrecios(ANTES)?.[0]?.monto as number;
const DE_HOY = UNIDAD_DE_HOY.monto;
const ANA = "usr_ana";
const CUENTA = Keypair.random().publicKey();

type M = ReturnType<typeof montarPagos>;
type Orden = { id: string; usdc: string; nota: string; sorteos: number };
const ordenDe = (r: { cuerpo: unknown }): Orden => (r.cuerpo as { orden: Orden }).orden;
const quedan = (m: M) => m.cupos.quedan({ usuario: ANA }, m.hora()).quedan;

/** El portero con unos precios. Con `sql`, el mismo objeto después de desplegar: lo guardado sigue y el código arranca de nuevo. */
function portero(precios: string, sql?: M["sql"]) {
  const m = montarPagos({ PRECIOS: precios }, { porUnidad: true, ...(sql ? { sql } : {}) });
  const { token } = m.persona(ANA, CUENTA);
  let op = sql ? 260_000_000_000_000_000n : 250_000_000_000_000_000n;
  /** Llega un pago con esa nota, y la persona mira si llegó. */
  const llega = async (o: Orden, monto: number) => {
    m.h.sumar({ monto: comoHorizon(monto), nota: o.nota, op: String((op += 4097n)) });
    return m.pago(token, o.id);
  };
  const pedir = async (cantidad: number): Promise<Orden> => {
    const r = await m.ordenPorUnidad(token, cantidad);
    expect(r.estado).toBe(200);
    return ordenDe(r);
  };
  return { m, token, llega, pedir };
}

/** Una orden de `cantidad` que nace al precio de antes, y el portero ya desplegado con `precios`. */
async function trasElCambio(cantidad: number, o: { precios?: string; pagado?: number } = {}) {
  const antes = portero(ANTES);
  const orden = await antes.pedir(cantidad);
  expect(orden.usdc).toBe(usdcTexto(DE_ANTES * cantidad));
  if (o.pagado) await antes.llega(orden, o.pagado);
  return { orden, ...portero(o.precios ?? PRECIOS_DE_HOY, antes.m.sql) };
}

describe("una orden de antes del cambio de precio", () => {
  it("el precio de hoy es otro que el de antes: si no, estas pruebas no dirían nada", () => {
    expect(DE_HOY).toBeLessThan(DE_ANTES);
  });

  it("se paga por el monto que la persona vio y se acredita entera, sin nada suelto", async () => {
    for (const n of [1, 5, 7, 50]) {
      const { m, orden, llega } = await trasElCambio(n);
      expect(m.cobros.orden(orden.id), String(n)).toMatchObject({ monto: DE_ANTES * n, pagada: null });
      expect(await llega(orden, DE_ANTES * n), String(n)).toMatchObject({ estado: 200, cuerpo: { pagada: true, sorteos: { quedan: n } } });
      expect(m.sueltos(), String(n)).toEqual([]);
    }
  });

  it("vencida, si el pago llega igual, también se acredita", async () => {
    const { m, orden, llega } = await trasElCambio(3);
    m.mover(ORDEN_VIVE_MS + 60_000);
    expect(await llega(orden, DE_ANTES * 3)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 3 } } });
    expect(m.sueltos()).toEqual([]);
  });

  it("pagada a medias, se completa con lo que faltaba de su precio: pedirla otra vez no se lo cambia", async () => {
    const { m, orden, llega, pedir } = await trasElCambio(3, { pagado: DE_ANTES * 2 });
    expect(quedan(m)).toBe(2);
    expect(await pedir(3)).toMatchObject({ id: orden.id, usdc: usdcTexto(DE_ANTES * 3) });
    expect(await llega(orden, DE_ANTES)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 3 } } });
    expect(m.sueltos()).toEqual([]);
  });

  it("sin nada pagado, al pedirla otra vez baja al precio de hoy, con la misma nota", async () => {
    const { m, orden, llega, pedir } = await trasElCambio(5);
    const hoy = await pedir(5);
    expect(hoy).toMatchObject({ id: orden.id, nota: orden.nota, sorteos: 5, usdc: usdcTexto(DE_HOY * 5) });
    expect(await llega(hoy, DE_HOY * 5)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 5 } } });
    expect(m.sueltos()).toEqual([]);
  });

  it("si bajó y la persona paga igual el monto de antes, recibe todo y la diferencia queda anotada para devolver", async () => {
    const { m, orden, llega, pedir } = await trasElCambio(1);
    await pedir(1);
    expect(await llega(orden, DE_ANTES)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: 1 } } });
    expect(m.sueltos()).toEqual([expect.objectContaining({ motivo: "sobrante", monto: DE_ANTES - DE_HOY, orden: orden.id })]);
  });

  it("un pago que ya estaba en camino cuando la pide otra vez se lee antes, y no nace ni cambia nada", async () => {
    const { m, orden, token } = await trasElCambio(2);
    m.h.sumar({ monto: comoHorizon(DE_ANTES), nota: orden.nota, op: "270000000000000001" });
    expect(ordenDe(await m.ordenPorUnidad(token, 2))).toMatchObject({ id: orden.id, usdc: usdcTexto(DE_ANTES * 2) });
    expect(quedan(m)).toBe(1);
  });

  it("si el precio sube, la orden sin pagar conserva el suyo", async () => {
    const { orden, pedir } = await trasElCambio(4, { precios: "sorteo:0.80:1:365" });
    expect(await pedir(4)).toMatchObject({ id: orden.id, usdc: usdcTexto(DE_ANTES * 4) });
  });

  it("la de una persona de la llave, lo mismo: baja sin nada pagado y nunca sube", () => {
    const { m } = portero(ANTES);
    const usuario = `v1:${"a".repeat(64)}`;
    const pedir = (precios: string) => {
      const producto = productoPorUnidad(leerPrecios(precios)?.[0] as NonNullable<ReturnType<typeof leerPrecios>>[number], 7);
      const r = m.cobros.crearOrden({ usuario, producto: producto as NonNullable<typeof producto> }, m.hora());
      if (!r.ok) throw new Error(r.motivo);
      return r.orden;
    };
    const { id } = pedir(ANTES);
    expect(pedir(PRECIOS_DE_HOY)).toMatchObject({ id, monto: DE_HOY * 7, sorteos: 7 });
    expect(pedir(ANTES)).toMatchObject({ id, monto: DE_HOY * 7, sorteos: 7 });
  });
});

describe("las cuentas justas al precio de hoy", () => {
  it("de 1 a 50, el total es el precio por la cantidad, se escribe exacto y desde ese monto queda pagada", () => {
    for (let n = 1; n <= UNIDAD_MAXIMO; n++) {
      const p = productoPorUnidad(UNIDAD_DE_HOY, n);
      const total = BigInt(DE_HOY) * BigInt(n);
      expect(p, String(n)).toMatchObject({ monto: Number(total), sorteos: n });
      const [entero, decimales = ""] = (p?.usdc ?? "").split(".");
      expect(BigInt(entero as string) * 10_000_000n + BigInt(decimales.padEnd(7, "0")), String(n)).toBe(total);
      // De centavos justos: se puede pagar desde cualquier app.
      expect(total % 100_000n, String(n)).toBe(0n);
      // El mínimo es el 95 % para arriba, y nunca pasa del total.
      expect(BigInt(minimoDe(Number(total))), String(n)).toBe((total * 95n + 99n) / 100n);
    }
  });

  it("1, 5, 7 y 50 eventos: el monto justo los da todos, sin que sobre ni falte", async () => {
    for (const n of [1, 5, 7, 50]) {
      const { m, llega, pedir } = portero(PRECIOS_DE_HOY);
      expect(await llega(await pedir(n), DE_HOY * n), String(n)).toMatchObject({ cuerpo: { pagada: true, sorteos: { quedan: n } } });
      expect(m.sueltos(), String(n)).toEqual([]);
    }
  });

  it("pagados de a uno, cada pago da el suyo", async () => {
    const { m, llega, pedir } = portero(PRECIOS_DE_HOY);
    const orden = await pedir(7);
    for (let i = 1; i <= 7; i++) {
      await llega(orden, DE_HOY);
      expect(quedan(m), String(i)).toBe(i);
    }
    expect(m.sueltos()).toEqual([]);
  });
});
