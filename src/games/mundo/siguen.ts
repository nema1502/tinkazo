import type { Forma } from "../pixi/kit/respuestas";

/**
 * Quiénes siguen en juego en este instante, según el plan del juego que corre. El juego lo anota al armarse, y lo lee el mundo
 * sin WebGL si le toca seguir el show a la mitad (`relevo.ts`): así nadie que ya salió vuelve a aparecer. Solo lee.
 * `faltan`: los segundos de juego que faltan para coronar. En una carrera `quienes` es quién va adelante, y `siguen` (`Plan.siguen`),
 * quiénes no salieron todavía. `pinta`: el color de cada persona, si en ese juego quien sale se queda y pinta (`Ronda.pinta`).
 */
export type QuienesSiguen = () => { forma: Forma; quienes: readonly number[]; siguen?: readonly number[]; sinContador?: boolean; faltan?: number; pinta?: (persona: number) => string };

/** En los últimos segundos de una carrera no se señala a quien va adelante, como en el 3D: no es quien más gana. */
export const SIN_SENALAR_S = 3;

let fuente: QuienesSiguen | null = null;

export function anotarQuienesSiguen(fn: QuienesSiguen | null): void {
  fuente = fn;
}

export const quienesSiguen = (): ReturnType<QuienesSiguen> | null => fuente?.() ?? null;
