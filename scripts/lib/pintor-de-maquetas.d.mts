import type { Luz } from "../../src/games/tres/lugares/lugares";
import type { Maqueta } from "../../src/games/tres/lugares/maqueta";
export const SUBE: number;
export const ANCHO: number;
export const ALTO: number;
export function pintar(
  maqueta: Maqueta,
  luz: Luz,
  k: number,
  como?: { readonly pasadas?: number; readonly rayos?: number; readonly soles?: number; readonly ancho?: number; readonly alto?: number; readonly suelta?: boolean },
): { rgba: Uint8ClampedArray; ancho: number; alto: number };
