import type { LoQueCae, MundoDeFiesta } from "../fiesta";

/**
 * Dónde va la fiesta en los mundos que todavía no lo dicen (`fiesta.ts`). Todos los juegos del motor común miden igual: la pantalla
 * entera, sin acercarse, son 24 unidades de alto. Cuando un juego dice lo suyo, su renglón de acá sobra y se borra.
 */
export interface MedioDelMundo {
  readonly x: number;
  readonly z: number;
}
interface PorDefecto {
  /** Cuánto se corre la tarima hacia la cámara desde el medio del mundo, y su piso. */
  readonly z: number;
  /** El medio de los mundos que no están armados alrededor del centro de la pantalla. */
  readonly medio?: Partial<MedioDelMundo>;
  readonly x?: number;
  readonly y?: number;
  readonly giro?: number;
  readonly alto: number;
  readonly elevacion?: number;
  readonly cae?: LoQueCae;
}
const DE: Readonly<Record<string, PorDefecto>> = {
  // Adelante de la copa: con mucha gente, las gradas de atrás quedaban metidas en las ramas.
  toborochi: { medio: { z: 0 }, z: 14, alto: 4.6 },
  // Entre el chico y la piñata.
  pinata: { medio: { z: 0 }, x: -2.5, z: 6, alto: 4.6, cae: "mistura" },
  wheel: { medio: { x: 0, z: 0 }, z: 6, alto: 4.6 },
  guajojo: { medio: { x: 0, z: -10 }, z: 6, alto: 4.6 },
  // El ruedo va un poco más abajo que el centro.
  trompo: { z: 7.9, alto: 4.6 },
  // En la mesa, delante del sapo.
  sapo: { z: 7, alto: 4.2 },
};
const OTRO: PorDefecto = { z: 6, alto: 4.6 };

/** `medio`: el del mundo del juego, sin mirar dónde está la cámara: quien entra tarde ve la tarima en el mismo lugar que la sala. */
export function lugarPorDefecto(juego: string, medio: MedioDelMundo): MundoDeFiesta {
  const d = DE[juego] ?? OTRO, giro = d.giro ?? 0, m = { ...medio, ...d.medio };
  return { lugar: { x: m.x + (d.x ?? 0), y: d.y ?? 0, z: m.z + d.z, giro, alto: d.alto }, ...(d.elevacion === undefined ? {} : { elevacion: d.elevacion }), ...(d.cae === undefined ? {} : { cae: d.cae }) };
}
