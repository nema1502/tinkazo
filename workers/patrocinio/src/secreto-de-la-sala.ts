/** El secreto que comparten el portero y la sala de las campañas (`SALA_SECRETO`): cada uno lo manda en `x-sala-secreto` y el otro lo compara acá. */

/** Lo más corto que se acepta de `SALA_SECRETO`. */
export const SALA_SECRETO_MINIMO = 32;

/**
 * Si `dado` es el secreto, en tiempo constante: se comparan las huellas SHA-256 de los dos (siempre de 32 bytes, así no importa cuánto del
 * texto coincide) juntando todas las diferencias en lugar de cortar en la primera. No usa `timingSafeEqual` de Cloudflare para que se
 * pueda probar en Node. Sin secreto cargado (o corto) o sin dato, siempre false.
 */
export async function esLaSala(dado: string | null, secreto: string | undefined): Promise<boolean> {
  if (!dado || !secreto || secreto.length < SALA_SECRETO_MINIMO) return false;
  const huella = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([huella(dado), huella(secreto)]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diferencia = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diferencia |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diferencia === 0;
}
