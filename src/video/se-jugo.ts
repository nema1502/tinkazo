/**
 * Lo que de verdad jugó la sala, para volver a jugarlo igual (`juego.ts`).
 *
 * Con los premios de a uno, cada show corona a una sola persona y quienes ya habían ganado no están. El video de esa noche cuenta a
 * todos en el final, y el juego que muestra sigue siendo uno de los que se vieron.
 */

import type { FiguraDelJuego } from "../games/para-el-video";
import type { SorteoDelVideo } from "./tipos";

export interface LoQueSeJugo {
  /** Los nombres del juego, sin quienes no estaban. */
  readonly participantes: readonly string[];
  /** Quiénes ganaron ese juego, por su puesto en esa lista. */
  readonly ganadores: readonly number[];
  /** El puesto en la lista entera de quien va en el puesto `i` del juego. */
  persona(i: number): number;
  /** La misma sala del juego, con cada figura por su puesto en la lista entera. */
  enLaLista<T extends { figuras(): readonly FiguraDelJuego[] }>(sala: T): T;
}

export function loQueSeJugo(s: Pick<SorteoDelVideo, "participantes" | "ganaron" | "seJugo">): LoQueSeJugo {
  const ganan = s.seJugo?.ganan ?? s.ganaron.map((g) => g.persona), afuera = new Set(s.seJugo?.afuera ?? []);
  const estan = s.participantes.flatMap((_, i) => (afuera.has(i) && !ganan.includes(i) ? [] : [i])), puesto = new Map(estan.map((p, i) => [p, i]));
  const persona = (i: number): number => estan[i] ?? i;
  return {
    participantes: estan.map((i) => s.participantes[i] ?? ""),
    ganadores: ganan.flatMap((p) => puesto.get(p) ?? []),
    persona,
    // Con todos jugando los puestos son los mismos y no hay nada que cambiar.
    enLaLista: (sala) => (estan.length === s.participantes.length ? sala : { ...sala, figuras: () => sala.figuras().map((f) => ({ ...f, persona: persona(f.persona) })) }),
  };
}
