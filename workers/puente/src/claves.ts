/** Las dos claves del servicio: la de leer deja ver el estado, y la de operar, además, pausar, pasar ahora y reintentar. */
import type { EntornoDelPuente } from "./config";

const MINIMA = 32;

/** Si `dado` es `clave`, comparando las huellas de los dos byte por byte sin cortar antes. */
export async function claveIgual(dado: string, clave: string): Promise<boolean> {
  const huella = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([huella(dado), huella(clave)]);
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= (a[i] as number) ^ (b[i] as number);
  return diferencia === 0 && clave.length >= MINIMA;
}

/** Qué deja hacer la clave que vino en la cabecera. Null si no es ninguna de las dos. */
export async function permisoDe(cabecera: string | null, env: EntornoDelPuente): Promise<"leer" | "operar" | null> {
  const dado = /^Bearer (\S{1,512})$/.exec(cabecera ?? "")?.[1];
  if (!dado) return null;
  const [leer, operar] = [(env.PUENTE_CLAVE_LEER ?? "").trim(), (env.PUENTE_CLAVE_OPERAR ?? "").trim()];
  // Siempre las dos, así lo que tarda no dice cuál era.
  const [esLeer, esOperar] = await Promise.all([claveIgual(dado, leer), claveIgual(dado, operar)]);
  // Si alguien puso la misma en las dos, vale como la que menos puede.
  return esLeer ? "leer" : esOperar ? "operar" : null;
}
