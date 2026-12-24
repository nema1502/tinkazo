/** Vive aparte de `modo-ui.ts` porque lo mira la música (`musica/acompanar.ts`), que no necesita nada más de los modos. */

/** Se está sellando ahora (`freeze.ts`): el sello todavía no entró, pero la recarga del cambio de modo lo cortaría. */
let sellandoAhora = false;

/** `freeze.ts` avisa cuando empieza a mandar el sello y cuando termina, bien o mal. */
export function marcarSellandoAhora(v: boolean): void {
  sellandoAhora = v;
}
/** Si el sello va camino a la red ahora mismo (`logo-a-tiempo.ts`). */
export const seEstaSellando = (): boolean => sellandoAhora;
