import { enStand } from "../../ensayo-modo";
import { esResultadoDeTurnos } from "../../modos/turnos";
import type { Textos } from "./kit";

/**
 * Lo que dice el relator de Bolillas, en los dos idiomas. Viven acá y no en el diccionario del sitio para que el juego viaje solo. Una
 * clave en un idioma y no en el otro la atrapa la prueba del plan (`bolillas-plan.test.ts`).
 *
 * Seis palabras o menos, un nombre como mucho y ningún número. Cada frase cuenta algo que ya pasó: ninguna sale solo en las rondas donde
 * después gana alguien. Quien se va se lleva su bolilla: nadie se queda con la de otro.
 */
type DeAlguien = (nombre: string) => string;
/** En un stand y en un orden de turnos quien se va también se lleva algo o tiene su lugar: ahí no se lo despide, va su nombre. */
export const seLlevaAlgo = (): boolean => enStand() || esResultadoDeTurnos();

export const TEXTOS = {
  es: {
    intro: "¡A embocar!",
    practica: "¡De práctica!",
    tanda: "¡Tiran todos juntos!",
    siguen: "¡Siguen las del hoyo!",
    deAUna: "¡Ahora, de a una!",
    vaGanando: ((nombre) => (seLlevaAlgo() ? `¡${nombre} va adelante!` : `¡${nombre} va ganando!`)) satisfies DeAlguien,
    llenas: "¡El hoyo está lleno!",
    chau: ((nombre) => (seLlevaAlgo() ? `¡${nombre}!` : `¡Chau, ${nombre}!`)) satisfies DeAlguien,
    // Está anotado otra vez y le queda otra: no se despide.
    sale: ((nombre) => `¡${nombre} sigue con otra!`) satisfies DeAlguien,
    nadieSaca: ((nombre) => `¡Nadie saca a ${nombre}!`) satisfies DeAlguien,
    quedanDos: "¡Quedan dos!",
    ultimo: "¡El último tiro!",
    todas: "¡Entran todas!",
  },
  en: {
    intro: "Into the hole!",
    practica: "Practice shots!",
    tanda: "Everyone shoots together!",
    siguen: "Marbles in the hole stay!",
    deAUna: "Now, one by one!",
    vaGanando: ((nombre) => (seLlevaAlgo() ? `${nombre} is ahead!` : `${nombre} is winning!`)) satisfies DeAlguien,
    llenas: "The hole is full!",
    chau: ((nombre) => (seLlevaAlgo() ? `${nombre}!` : `Bye, ${nombre}!`)) satisfies DeAlguien,
    sale: ((nombre) => `${nombre} still has one!`) satisfies DeAlguien,
    nadieSaca: ((nombre) => `No one moves ${nombre}!`) satisfies DeAlguien,
    quedanDos: "Two left!",
    ultimo: "The last shot!",
    todas: "They all go in!",
  },
} satisfies Textos;
