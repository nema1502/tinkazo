import type { Game } from "../state";

/**
 * El juego del sorteo que se está armando, para guardarlo con la lista y que vuelva igual al recargar (#626): pasar de Oficial a
 * Prueba, o irse a entrar con Google, recarga la página, y sin esto el juego elegido se perdía y el sello ponía otro.
 *
 * El juego vive en `freeze.ts` y el borrador en `participants.ts`: ninguno de los dos importa al otro por esto. `freeze.ts` deja
 * acá cómo leerlo y cómo ponerlo. No decide quién gana: el juego es solo cómo se ve el sorteo.
 */

export interface JuegoDelBorrador {
  juego: Game;
  /** Se eligió a mano: el sello no lo cambia. */
  aMano: boolean;
  /** El juego del premio de antes, si lo hubo: el que sigue sale de la rotación. */
  anterior: Game | null;
}

interface DeDonde {
  leer: () => JuegoDelBorrador;
  poner: (j: JuegoDelBorrador) => void;
}

let deDonde: DeDonde | null = null;

export function conectarJuegoDelBorrador(d: DeDonde): void {
  deDonde = d;
}

/** Lo que se guarda: nada si no se eligió a mano ni hay un premio de antes, que es el juego de siempre para esa lista. */
export function juegoParaGuardar(): JuegoDelBorrador | null {
  const j = deDonde?.leer() ?? null;
  return j !== null && (j.aMano || j.anterior !== null) ? j : null;
}

/** Repone lo guardado. `valor` viene del almacenamiento: lo que no tiene la forma esperada no repone nada. */
export function reponerJuego(valor: unknown): void {
  if (typeof valor !== "object" || valor === null) return;
  const { juego, aMano, anterior } = valor as Record<string, unknown>;
  if (typeof juego !== "string") return;
  deDonde?.poner({ juego: juego as Game, aMano: aMano === true, anterior: typeof anterior === "string" ? (anterior as Game) : null });
}
