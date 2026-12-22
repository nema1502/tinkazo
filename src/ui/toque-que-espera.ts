/**
 * Un toque de Sellar que todavía espera para seguir solo: la tecla dice Revisando mientras baja lo de la llave o se mira el
 * aparato. `freeze` ya volvió y `seTocoSellar` (`logo-a-tiempo.ts`) dice que no, pero la persona ya tocó y sigue siendo el
 * momento del sorteo (docs/ux.md, principio 9). Lo anotan `freeze.ts` y `llave-sello.ts`, y lo mira la vitrina de juegos, que
 * hasta que ese toque termine no baja ni monta nada. Pasado su tope, se suelta solo.
 */
let hasta = 0;
let reloj: ReturnType<typeof setTimeout> | undefined;
const oyentes = new Set<() => void>();

/** Anota hasta cuándo espera un toque, o con null que ya no espera. Avisa solo cuando cambia si hay uno. */
export function marcarToqueQueEspera(tope: number | null): void {
  const habia = hasta !== 0;
  clearTimeout(reloj);
  reloj = undefined;
  hasta = tope !== null && tope > Date.now() ? tope : 0;
  if (hasta !== 0) reloj = setTimeout(() => marcarToqueQueEspera(null), hasta - Date.now());
  if (habia !== (hasta !== 0)) for (const fn of [...oyentes]) fn();
}

/** Si hay un toque de Sellar esperando para seguir solo. */
export const hayToqueQueEspera = (): boolean => hasta !== 0;

/** Avisa cuando empieza o termina esa espera. Devuelve con qué dejar de oír. */
export function alCambiarLaEsperaDelToque(fn: () => void): () => void {
  oyentes.add(fn);
  return () => void oyentes.delete(fn);
}
