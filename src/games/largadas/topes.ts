import type { Game } from "../../state";

/**
 * Cuántas figuras dibuja la largada de cada juego, como mucho. Es el tope que usa cada una, copiado acá para saberlo sin bajar
 * su escena: `largadas.test.ts` los compara. La piñata no dibuja a nadie: la gente son los caramelos de adentro.
 */
const TOPES: Partial<Record<Game, number>> = { race: 12, sapo: 12, trompo: 14, pinata: 0, guajojo: 12, toborochi: 40 };

/**
 * Cuántas personas se ven en la largada de un juego con esta lista: con dos listas que dan lo mismo, la escena es la misma. 0 si
 * la lista está vacía (va gente de muestra) o si el juego no tiene largada.
 */
export const figurasPara = (juego: Game, personas: number): number => (personas < 2 ? 0 : Math.min(personas, TOPES[juego] ?? 0));
