/**
 * Si el sorteo en pantalla todavía tiene lugares que la sala no vio (issue #641).
 *
 * Mis sorteos (`history.ts`) y el panel de la cuenta (`account.ts`) anotan el sorteo con todos sus ganadores apenas sale
 * el número, por si la pestaña se cierra. Mientras la sala va mostrando los premios de a uno, la fila de ese sorteo no
 * nombra a nadie ni ofrece Compartir, el comprobante o el registro: todos nombran también a quien gana el premio mayor,
 * que se muestra al final. Lo sabe `draw.ts`, que lo cuenta acá; Mis sorteos solo pregunta. Vive en la memoria de la
 * página: después de recargar el sorteo ya no está en pantalla y la fila se ve completa.
 */

type Pregunta = (listHash: string, round: number) => boolean;

let faltan: Pregunta = () => false;

/** `draw.ts` dice cómo saber si el sorteo de esta lista y esta ronda está en pantalla con lugares por mostrar. */
export function contarLugaresPorVer(pregunta: Pregunta): void {
  faltan = pregunta;
}

/** El sorteo de esta fila está en pantalla y la sala todavía no vio todos sus lugares. */
export function faltanLugaresDe(e: { listHash: string; round: number }): boolean {
  return faltan(e.listHash, e.round);
}
