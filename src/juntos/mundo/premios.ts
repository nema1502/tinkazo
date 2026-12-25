import type { Lang } from "../../idioma";
import { cualPremio } from "../../premios-vivos/cual";
import type { Dibujo } from "../../premios-vivos/dibujos";
import { losSinNombre, lugaresDeMeta } from "../../ui/lugares-de-meta";
import { ordenDeMuestra } from "../../ui/orden-de-premios";

/** Un premio como se ve: su dibujo, su nombre y cuántos hay. */
export interface PremioALaVista {
  readonly nombre: string;
  readonly cuantos: number;
  readonly dibujo: Dibujo;
}

/** Cuántos premios más hay de los que se ven: los que no entran y los que quedaron sin nombre en lo sellado, que también se sortean. */
export const cuantosMas = (que: readonly PremioALaVista[], entran: number, texto: string): number =>
  que.length ? Math.max(0, que.length - entran) + losSinNombre(texto) : 0;

/**
 * Lo que se sortea, leído del texto de los premios: uno por lugar, o el mismo para todos. Van en el orden en que salen, como en la espera,
 * y los iguales juntos, con cuántos son. Sin nada escrito no hay ninguno.
 */
export function premiosALaVista(texto: string, ganadores: number, lang: Lang): PremioALaVista[] {
  const lugares = lugaresDeMeta(texto);
  const sueltos = lugares ? ordenDeMuestra(lugares.length, texto).map((k) => lugares[k]?.premio ?? "") : Array.from({ length: Math.max(1, ganadores) }, () => texto);
  const cuenta = new Map<string, number>();
  for (const s of sueltos) if (s.trim()) cuenta.set(s.trim(), (cuenta.get(s.trim()) ?? 0) + 1);
  return [...cuenta].map(([nombre, cuantos]) => ({ nombre, cuantos, dibujo: cualPremio(nombre, lang) }));
}
