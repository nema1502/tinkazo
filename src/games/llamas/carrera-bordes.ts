import type { Datos } from "./carrera-show";
import { bordesDeLaRecta, cercaDelCorral, type Bordes, type FilasDeLlamas } from "./carrera-subfilas";
import { ALTO_CON_OREJAS, TAM3D } from "./carrera-3d-mapa";

/**
 * Por dónde puede ir lo que rodea a la carrera sin tocar a nadie, de la largada a la meta: la cerca y la pirca del corral, los postes del arco,
 * la fila de piedras blancas, la soga con banderines, la paja y el alto de los dos arcos. Puro: lo usan la escena y la prueba que recorre todo
 * el camino (`carrera-nada-toca.test.ts`).
 */
export interface BordesDelMundo {
  bordeCorral: Bordes;
  bordeMeta: Bordes;
  /** Los de todo el camino: los del corral, los de la recta y lo más que la ráfaga corre a la de cada orilla. */
  bordePista: Bordes;
  /** El alto de la llama más grande que corre en esta ronda, en píxeles del mundo 2D: por encima van las vigas de los arcos. */
  altoLlama: number;
  /** Cuánto se escala el dibujo de las que salen juntas: a esa altura mira la cámara en la largada. */
  escGrupo: number;
}

export interface CaminoDeLaRonda {
  d: Pick<Datos, "final" | "lanes">;
  grupo: FilasDeLlamas;
  /** Lo más que se aparta una del grupo de la línea de su fila: su subfila o lo que se abre la que se echa. */
  corre: number;
  /** La que corre atrás del portón, si hay tandas. */
  tanda: FilasDeLlamas | null;
  carr: { n: number; esc: number; altoFila: number; yPie(carril: number): number };
  Xs: number;
  u: number;
}

/** Cada cuánto de la recta se mira cuánto corre la ráfaga a cada una. */
const PASO = 0.005;

export function bordesDelMundo(o: CaminoDeLaRonda): BordesDelMundo {
  const bordeCorral = cercaDelCorral(o), bordeMeta = bordesDeLaRecta(o.carr, o.grupo, o.u);
  let sube = 0, baja = 0;
  const lateral = o.d.final.lateral;
  if (lateral) for (let k = 0; k < o.d.lanes.length; k++) for (let q = 0; q <= 1; q += PASO) {
    // Lo que sale de la orilla: la del segundo carril puede correrse más que la del primero, pero parte de más adentro.
    const y = o.carr.yPie(k) + lateral(k, q) * o.carr.altoFila;
    sube = Math.max(sube, o.carr.yPie(0) - y);
    baja = Math.max(baja, y - o.carr.yPie(o.carr.n - 1));
  }
  return {
    bordeCorral, bordeMeta,
    bordePista: { arriba: Math.min(bordeCorral.arriba, bordeMeta.arriba - sube), abajo: Math.max(bordeCorral.abajo, bordeMeta.abajo + baja) },
    altoLlama: ALTO_CON_OREJAS * TAM3D * Math.max(o.grupo.esc, o.carr.esc, o.tanda?.esc ?? 0),
    escGrupo: o.grupo.esc,
  };
}
