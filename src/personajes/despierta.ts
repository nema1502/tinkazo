import type { Clave } from "./clave";
import { semilla } from "./semilla";

/**
 * A qué hora de su pose alguien tiene los ojos abiertos, con lugar por delante para un gesto entero. Cada quien parpadea a su ritmo, que
 * sale de su clave (`src/games/tres/gente/poses.ts`): con la misma hora para todos, a alguno se lo retrataba justo con los ojos cerrados.
 */
export function ritmoDe(clave: Clave): { readonly f: number; readonly parpadeo: number } {
  const s = (semilla(`paso ${clave}`) % 997) / 997;
  return { f: s * 40, parpadeo: 2.6 + 2.2 * s };
}

export function despierta(clave: Clave): number {
  const { f, parpadeo } = ritmoDe(clave);
  return ((((0.3 - f) % parpadeo) + parpadeo) % parpadeo) + parpadeo;
}
