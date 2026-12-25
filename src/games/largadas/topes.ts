import type { Game } from "../../state";

/**
 * Cuántas figuras dibuja la largada de cada juego, como mucho. Es el tope que usa cada una, copiado acá para saberlo sin bajar
 * su escena: `largadas.test.ts` los compara. La piñata no dibuja a la lista, solo a quien pega, y la ruleta tampoco: la lista va en los gajos.
 */
const TOPES: Partial<Record<Game, number>> = { race: 12, sapo: 12, trompo: 14, pinata: 0, guajojo: 12, toborochi: 40, bolillas: 12, wheel: 0, ...(import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? { salar: 12 } : {}) };

/**
 * Cuántas personas se ven en la largada de un juego con esta lista: con dos listas que dan lo mismo, la escena es la misma. 0 si
 * la lista está vacía (va gente de muestra) o si el juego no tiene largada.
 */
export const figurasPara = (juego: Game, personas: number): number => (personas < 2 ? 0 : Math.min(personas, TOPES[juego] ?? 0));

/** Los juegos cuya largada se arma otra vez si cambia un nombre de los que se ven. La carrera y el Guajojó cambian solo a la persona. */
const CON_PERSONAJES: readonly Game[] = ["trompo", "toborochi", "bolillas"];

/** Los nombres de quienes se ven en la largada, si el juego los dibuja con su personaje. Vacío si no. */
export const personajesPara = (juego: Game, nombres: readonly string[]): readonly string[] => (CON_PERSONAJES.includes(juego) ? nombres.slice(0, figurasPara(juego, nombres.length)) : []);

/** En el sapo, las que no entran en la mesa cantan desde la fuente: cuántas, como mucho. */
export const EN_LA_FUENTE = 40;

/**
 * Cuántas personas cambian lo que se ve en la largada: las figuras y, en el sapo, también las de la fuente. Las de la fuente entran y salen de la escena ya
 * armada (`Largada.gente`): sumar gente no la vuelve a armar.
 */
export const distintasPara = (juego: Game, personas: number): number =>
  personas < 2 ? 0 : juego === "sapo" ? Math.min(personas, figurasPara(juego, personas) + EN_LA_FUENTE) : figurasPara(juego, personas);
