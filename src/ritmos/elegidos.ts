/** Los ocho ritmos que se escuchan en la página de escucha (`escucha.html`) y se pueden prender en un juego. */
export const RITMOS = ["caporal", "taquirari", "morenada", "kullawada", "cueca", "saya", "cumbia", "marinera"] as const;
export type RitmoId = (typeof RITMOS)[number];

/**
 * Qué ritmo suena en cada juego. Mientras diga `hoy`, ese juego suena como siempre: ningún ritmo se prende sin que alguien lo
 * escuche y lo elija en la página de escucha. La chovena no está porque lleva la suya: sus bailarines pisan en ese compás.
 */
export const ELEGIDOS: Readonly<Record<string, RitmoId | "hoy">> = {
  race: "hoy",
  sapo: "hoy",
  trompo: "hoy",
  pinata: "hoy",
  wheel: "hoy",
  guajojo: "hoy",
  toborochi: "hoy",
  bolillas: "hoy",
};

/**
 * Los que alguien escuchó y dijo que no van. Se suman a mano, con los votos que manda la página de escucha. Con uno alcanza: el que está acá
 * no suena en ningún sorteo, aunque esté elegido arriba.
 */
export const NO_VAN: readonly RitmoId[] = [];
