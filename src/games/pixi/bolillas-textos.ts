import { enStand } from "../../ensayo-modo";
import type { Textos } from "./kit";

/**
 * Lo que dice el relator de Bolillas, en los dos idiomas. Viven acá y no en
 * el diccionario del sitio para que el juego viaje solo. Una clave en un idioma
 * y no en el otro la atrapa la prueba del plan (`bolillas-plan.test.ts`).
 *
 * La regla del niño: seis palabras o menos, un nombre por línea y ningún número
 * (los números van en el marcador). Los nombres van pegados a las canicas, como
 * en la carrera de autos: el relator no los repite encima.
 *
 * El juego se llama Bolillas, que es como el Diccionario de americanismos
 * registra en Bolivia el juego de las bolitas de vidrio o de barro. Se juega a
 * sacar las canicas de un círculo de tiza; el relator no le pone otro nombre a
 * esa forma de jugar (la troya, que el diccionario registra en Chile, el norte
 * argentino y Uruguay, no en Bolivia). Nada de casino ni de palabras de casino,
 * nada técnico durante el show, y como en todos los juegos de quedar de pie
 * nadie queda eliminado ni pierde: la canica sale del círculo.
 *
 * En una ronda del stand nadie se lleva un premio: salen personas. La frase de
 * los varios premios se elige al decirla (un `get`), no al cargar el archivo,
 * porque el stand se prende y se apaga en la pestaña (como en El Toborochi).
 */
export const TEXTOS = {
  es: {
    intro: "¡Busquen su nombre!",
    canicas: "¡Cada quien saca su canica!",
    tanda: "Los primeros quedan afuera.",
    troya: "¡Empiezan los tiros!",
    fuera: "¡Afuera va una canica!",
    ultimo: "¡Último tiro!",
    casi: "¡Va a salir… y no sale!",
    ultima: "¡Una sola canica queda!",
    get ultimas() {
      return enStand() ? "¡Se quedan las últimas canicas!" : "¡Se quedan las de premio!";
    },
  },
  en: {
    intro: "Find your name!",
    canicas: "Everyone brings a marble!",
    tanda: "First names sit out.",
    troya: "Let the throws begin!",
    fuera: "Away goes a marble!",
    ultimo: "Last throw!",
    casi: "Almost out… and it stays!",
    ultima: "Only one marble stays!",
    get ultimas() {
      return enStand() ? "The last marbles stay!" : "The prize marbles stay!";
    },
  },
} satisfies Textos;
