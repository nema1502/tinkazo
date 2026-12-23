import type { Lang } from "../../idioma";
import { cualPremio } from "../../premios-vivos/cual";
import type { Dibujo } from "../../premios-vivos/dibujos";
import { lugaresDeMeta } from "../../ui/lugares-de-meta";

/** Un premio como se ve: su dibujo, su nombre y cuántos hay. */
export interface PremioALaVista {
  readonly nombre: string;
  readonly cuantos: number;
  readonly dibujo: Dibujo;
}

/**
 * Lo que se sortea, leído del texto de los premios: uno por lugar, o el mismo para todos. Los iguales van juntos, con cuántos son.
 * Sin nada escrito no hay ninguno.
 */
export function premiosALaVista(texto: string, ganadores: number, lang: Lang): PremioALaVista[] {
  const sueltos = lugaresDeMeta(texto)?.map((l) => l.premio) ?? Array.from({ length: Math.max(1, ganadores) }, () => texto);
  const cuenta = new Map<string, number>();
  for (const s of sueltos) if (s.trim()) cuenta.set(s.trim(), (cuenta.get(s.trim()) ?? 0) + 1);
  return [...cuenta].map(([nombre, cuantos]) => ({ nombre, cuantos, dibujo: cualPremio(nombre, lang) }));
}
