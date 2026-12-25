/**
 * El viaje al compás de la música (#853), en números: cuándo se cambia de lugar, cuándo se asoma cada quien y cada cuánto se hamaca el
 * micro. No sabe qué suena: recibe cuándo empezó una frase, cuánto dura un pulso y cuántos trae cada frase. Sin música no se usa.
 */
import { POR_TRAMO, PRIMERO_S, SALUDO_S } from "./ruta";

export interface Compas {
  /** El principio de alguna frase, en el reloj de la página (`performance.now`). */
  readonly desde: number;
  readonly pulsoMs: number;
  readonly pulsosPorFrase: number;
}
export interface Ritmo {
  readonly desde: number;
  /** Cada cuánto se hamaca el micro: el pulso, o el doble o la mitad si la música es muy rápida o muy lenta. */
  readonly pulso: number;
  /** Cada cuánto se puede asomar alguien: el pulso, o su mitad si va lento. Con uno entero por medio, los cinco no entrarían en el tramo. */
  readonly saludo: number;
  readonly frase: number;
  /** Lo que tarda el paso de un lugar a otro: una frase, o la mitad o el doble si es muy larga o muy corta. */
  readonly paso: number;
}

/** Cuánto tarda el paso de un lugar a otro, sin música. */
export const PASO_MS = 3200;
/** Terminaron los saludos: el micro entero, sin nada encima. */
export const FOTO = POR_TRAMO;

const resto = (n: number, m: number): number => ((n % m) + m) % m;
/** A cuánto queda del múltiplo más cercano: dos horas que caen en el mismo pulso no están corridas. */
export const corrido = (n: number, m: number): number => Math.min(resto(n, m), m - resto(n, m));
/** El doble o la mitad, tantas veces como haga falta para que entre. Entre los dos bordes hay más del doble, así que siempre entra. */
function entre(ms: number, menos: number, mas: number): number {
  while (ms > mas) ms /= 2;
  while (ms < menos) ms *= 2;
  return ms;
}

export function ritmoDe(c: Compas | null | undefined): Ritmo | null {
  if (!c || !(c.pulsoMs > 40 && c.pulsosPorFrase >= 1 && Number.isFinite(c.desde + c.pulsoMs * c.pulsosPorFrase))) return null;
  const frase = c.pulsoMs * c.pulsosPorFrase, pulso = entre(c.pulsoMs, 340, 760);
  return { desde: c.desde, pulso, saludo: pulso > 520 ? pulso / 2 : pulso, frase, paso: entre(frase, 2100, 4400) };
}
/** Cuándo empezó la frase que suena. */
export const inicioDeLaFrase = (r: Ritmo, ahora: number): number => ahora - resto(ahora - r.desde, r.frase);
/** Cuánto falta para que toque algo: otro saludo, o la frase que sigue. */
export const hastaQueToque = (r: Ritmo, ahora: number): number => Math.min(...[r.saludo, r.frase].map((cada) => cada - resto(ahora - r.desde, cada)));

/**
 * El turno de saludar, con cada saludo cuando suena algo: del 0 al 4, -1 si todavía no empezó ninguno, o `FOTO`. `van` son los segundos que
 * van del tramo. El primero sale con el primer pulso desde su hora, y los demás a la distancia de siempre, en pulsos enteros.
 */
export function turnoEnPulso(r: Ritmo, ahora: number, van: number): number {
  const p = r.saludo / 1000, primero = PRIMERO_S + resto((r.desde - ahora) / 1000 + van - PRIMERO_S, p);
  return Math.max(-1, Math.min(FOTO, Math.floor((van - primero) / (Math.round(SALUDO_S / p) * p) + 1e-6)));
}
/** Un momento del tramo en que toca ese turno. */
export const vanDe = (turno: number): number => (turno < 0 ? 0 : PRIMERO_S + (turno + 0.01) * SALUDO_S);
