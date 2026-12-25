import type { Game } from "../state";

/**
 * De qué juego es cada edición (`llamas/carrera-edicion.ts`). Una edición es el mismo juego vestido de otra manera: tiene las mismas reglas, los mismos
 * topes de gente y de premios, y dura lo mismo. Lo que no es una edición es de sí mismo.
 *
 * Solo estos renglones: los leen páginas que no bajan ningún juego.
 */
export const juegoBase = (g: Game): Game => (g === "salar" ? "race" : g);

/**
 * Cómo viaja el juego a otro aparato, en el enlace de quien mira (`ui/espectador-enlace.ts`) y en la noche en vivo (`juntos/pizarra.ts`): `g` es
 * siempre el juego y `s` dice con qué edición, si es una. Una página guardada de antes no conoce la edición, no mira `s` y muestra la carrera de
 * siempre, que para la misma ronda cuenta lo mismo y dura lo mismo.
 */
export const paraElViaje = (g: Game): { g: Game; s?: Game } => (juegoBase(g) === g ? { g } : { g: juegoBase(g), s: g });

/** Lo que llegó: la edición, si es una que esta página conoce y es de ese juego. Si no, el juego. */
export const delViaje = (g: string, s: unknown): Game => (typeof s === "string" && juegoBase(s as Game) === g ? s : g) as Game;
