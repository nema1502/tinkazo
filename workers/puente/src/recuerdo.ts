/**
 * Lo que la parte de afuera del Worker recuerda entre pedidos, y los tiempos de la alarma. Va aparte de `index.ts` porque
 * Cloudflare no arranca un Worker cuyo archivo de entrada exporta algo que no sea una clase o una función.
 */

/** Cuánto espera la alarma de respaldo, la que queda puesta mientras se trabaja. */
export const RESPALDO_MS = 2 * 60_000;
/** Cuánto se recuerda lo que ve cualquiera: una lluvia de pedidos no llega al objeto. */
export const RECORDAR_MS = 10_000;

let recordado: { cuerpo: unknown; hasta: number } | null = null;

export const olvidar = (): void => void (recordado = null);

/** Lo recordado, si todavía vale. Si no, lo pide y lo recuerda. */
export async function recordar(pedir: () => Promise<unknown>): Promise<unknown> {
  if (!recordado || recordado.hasta <= Date.now()) recordado = { cuerpo: await pedir(), hasta: Date.now() + RECORDAR_MS };
  return recordado.cuerpo;
}
