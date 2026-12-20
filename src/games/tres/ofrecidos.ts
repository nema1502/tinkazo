import type { Game } from "../../state";
import { tiene3D } from "./registro";

/**
 * Los juegos que se ven en 3D, siempre y sin interruptor (pedido 629): el 2D queda solo de respaldo donde el equipo no puede
 * (`permite3D`). Un juego entra acá cuando su versión en 3D está aprobada; hasta entonces su módulo (`<juego>-3d.ts`) existe
 * pero solo se abre con `?motor=3d`. Es la única lista: el motor no mira otra cosa. La ruleta sigue en 2D por ahora: entra
 * con el pedido 631, cuando su auditor de identificación la pueda leer en 3D, los gajos lleven la cara como en el 2D y sirva
 * desde el segundo premio.
 */
export const JUEGOS_CON_3D: readonly Game[] = ["race", "trompo", "pinata", "toborochi", "sapo", "guajojo", "bolillas"];

/** Juegos cuyo 3D no vive en el registro del kit, sino enchufado en el propio juego (la carrera: `llamas/carrera-3d`). */
const MODULO_APARTE: readonly Game[] = ["race"];

/**
 * `true` si este juego se ve en 3D: tiene versión en 3D y además está en la lista.
 * `tieneModulo` y `lista` se pueden cambiar para probar sin bajar nada.
 */
export function ofrece3D(juego: Game, tieneModulo: (juego: string) => boolean = tiene3D, lista: readonly Game[] = JUEGOS_CON_3D): boolean {
  if (!lista.includes(juego)) return false;
  return MODULO_APARTE.includes(juego) || tieneModulo(juego);
}
