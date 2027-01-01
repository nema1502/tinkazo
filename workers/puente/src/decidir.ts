/** Las cuentas del puente que no miran a nadie: cuándo sale un pase, de cuánto, qué comisión se firma y cuánto se espera. */
import type { Reglas } from "./config";

export type Decision = { sale: bigint } | { espera: "no-hay" | "junta-poco" | "tope-del-dia" };

/**
 * Sale cuando lo juntado llega a la junta, o cuando lleva las horas esperando y hay al menos el mínimo. Los topes recortan
 * el monto: lo que sobra espera el siguiente.
 */
export function decidir(o: { hay: bigint; vistoDesde: number | null; salidoHoy: bigint; ahora: number; reglas: Reglas }): Decision {
  const { hay, reglas: r } = o;
  if (hay < r.minimo) return { espera: hay > 0n ? "junta-poco" : "no-hay" };
  const esperoBastante = o.vistoDesde !== null && o.ahora - o.vistoDesde >= r.horasMs;
  if (hay < r.junta && !esperoBastante) return { espera: "junta-poco" };
  const quedaHoy = r.topeDia - o.salidoHoy;
  const sale = [hay, r.tope, quedaHoy].reduce((a, b) => (b < a ? b : a));
  return sale < r.minimo ? { espera: "tope-del-dia" } : { sale };
}

/** El tope por unidad de gas: la base de hoy con un cuarto de más, y la propina. Si la base sube más que eso, se reemplaza. */
export const topeDeHoy = (p: { base: bigint; propina: bigint }): bigint => (p.base * 5n) / 4n + p.propina;

/** Un octavo más, redondeado para arriba. La red pide al menos un décimo para cambiar una transacción por otra. */
export const subir = (x: bigint): bigint => (x * 9n + 7n) / 8n;

/** La comisión de un reemplazo: más que la anterior en las dos partes, y nunca menos que lo que pide la red hoy. */
export function masComision(antes: { propina: bigint; tope: bigint }, hoy: { base: bigint; propina: bigint }): { propina: bigint; tope: bigint } {
  const mayor = (a: bigint, b: bigint) => (a > b ? a : b);
  const propina = mayor(subir(antes.propina), hoy.propina);
  return { propina, tope: mayor(subir(antes.tope), topeDeHoy({ base: hoy.base, propina })) };
}

/** Cuánto esperar antes del intento que sigue: el doble cada vez, hasta un techo. */
export const esperaCreciente = (intentos: number, desdeMs: number, hastaMs: number): number => Math.min(hastaMs, desdeMs * 2 ** Math.min(intentos, 20));
