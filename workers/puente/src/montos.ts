/**
 * Los montos. Cada red cuenta el dólar distinto: con seis decimales en la de origen (y en los mensajes de Circle) y con
 * siete en Stellar. Todo son enteros grandes: un monto nunca pasa por un número con coma.
 */

/** Un dólar en la red de origen. */
export const DOLAR = 1_000_000n;
/** Lo más que entra en un saldo de Stellar, que es un entero de 64 bits con signo. */
const MAXIMO_EN_STELLAR = (1n << 63n) - 1n;

/** La única cuenta que convierte: de seis decimales a los siete de Stellar, exacta, como la hace Circle al acuñar. */
export function enStellar(monto: bigint): bigint {
  const r = monto * 10n;
  if (monto < 0n || r > MAXIMO_EN_STELLAR) throw new RangeError("monto-fuera-de-rango");
  return r;
}

/** Dólares escritos con punto y hasta seis decimales (`300`, `0.5`), en la unidad de la red de origen. Lo demás es null. */
export function leerDolares(texto: string): bigint | null {
  const m = /^(\d{1,9})(?:\.(\d{1,6}))?$/.exec(texto.trim());
  return m ? BigInt(m[1] as string) * DOLAR + BigInt((m[2] ?? "").padEnd(6, "0")) : null;
}
