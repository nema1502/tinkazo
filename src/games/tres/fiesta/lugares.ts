import type { Pose3D } from "../camara";
import type { LoQueCae, MundoDeFiesta } from "../fiesta";

/**
 * Dónde va la fiesta en los mundos que todavía no lo dicen (`fiesta.ts`). Todos los juegos del motor común miden igual: la pantalla
 * entera, sin acercarse, son 24 unidades de alto. Cuando un juego dice lo suyo, su renglón de acá sobra y se borra.
 */
interface PorDefecto {
  /** Cuánto se corre la tarima hacia la cámara desde donde mira el juego, y su piso. */
  readonly z: number;
  readonly x?: number;
  readonly y?: number;
  readonly giro?: number;
  readonly alto: number;
  readonly elevacion?: number;
  readonly cae?: LoQueCae;
}
const DE: Readonly<Record<string, PorDefecto>> = {
  // Adelante de la copa: con mucha gente, las gradas de atrás quedaban metidas en las ramas.
  toborochi: { z: 14, alto: 4.6 },
  pinata: { z: 6, alto: 4.6, cae: "mistura" },
  // Pasando la meta, con la tribuna atrás.
  race: { x: 9, z: 3, alto: 3.2 },
  // En la mesa, delante del sapo.
  sapo: { z: 7, alto: 4.2 },
};
const OTRO: PorDefecto = { z: 6, alto: 4.6 };

/** `pose`: la cámara del juego en su primer cuadro, y en la carrera, que avanza, la del golpe: de ella sale el medio de la escena. */
export function lugarPorDefecto(juego: string, pose: Pose3D): MundoDeFiesta {
  const d = DE[juego] ?? OTRO, giro = d.giro ?? 0;
  return { lugar: { x: pose.mira[0] + (d.x ?? 0), y: d.y ?? 0, z: pose.mira[2] + d.z, giro, alto: d.alto }, ...(d.elevacion === undefined ? {} : { elevacion: d.elevacion }), ...(d.cae === undefined ? {} : { cae: d.cae }) };
}
