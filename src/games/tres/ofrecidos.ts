import type { Game } from "../../state";
import { tiene3D } from "./registro";

/**
 * Los juegos que se ven en 3D, siempre y sin interruptor (pedido 629), en todo aparato con WebGL (`permite3D`). Un juego entra acá cuando su versión en 3D está aprobada; hasta entonces su módulo (`<juego>-3d.ts`) existe
 * pero solo se abre con `?motor=3d`. Es la única lista: el motor no mira otra cosa. La ruleta fue la última del selector en
 * entrar (issue 633). Al final van las ediciones, que se dibujan con el 3D de su juego.
 */
export const JUEGOS_CON_3D: readonly Game[] = ["race", "trompo", "pinata", "toborochi", "sapo", "guajojo", "bolillas", "wheel", "salar"];

/** Juegos cuyo 3D no vive en el registro del kit, sino enchufado en el propio juego (la carrera: `llamas/carrera-3d`). */
const MODULO_APARTE: readonly Game[] = ["race", "salar"];

/**
 * `true` si este juego se ve en 3D: tiene versión en 3D y además está en la lista.
 * `tieneModulo` y `lista` se pueden cambiar para probar sin bajar nada.
 */
export function ofrece3D(juego: Game, tieneModulo: (juego: string) => boolean = tiene3D, lista: readonly Game[] = JUEGOS_CON_3D): boolean {
  if (!lista.includes(juego)) return false;
  return MODULO_APARTE.includes(juego) || tieneModulo(juego);
}
