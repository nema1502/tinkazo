/** Lo que se lee en el video, en los dos idiomas. */

import type { Lang } from "../idioma";

interface Textos {
  /** Qué se sortea y entre cuántas personas. */
  readonly seSortea: (premios: number, personas: number) => string;
  readonly gano: string;
  readonly ganaron: string;
  readonly yMas: (cuantos: number) => string;
  readonly comprobalo: string;
  readonly apunta: string;
  readonly enElSitio: string;
  readonly oficial: string;
  readonly prueba: string;
  readonly hola: (nombre: string) => string;
}

export const TEXTOS_DEL_VIDEO: Readonly<Record<Lang, Textos>> = {
  es: {
    seSortea: (premios, n) => `${premios > 1 ? `${premios} premios` : "Se sortea"} entre ${n} ${n === 1 ? "persona" : "personas"}`,
    gano: "Ganó",
    ganaron: "Ganaron",
    yMas: (n) => `y ${n} más`,
    comprobalo: "Comprobalo vos",
    apunta: "Apuntá la cámara acá",
    enElSitio: "En tinkazo.app",
    oficial: "Oficial",
    prueba: "Prueba",
    hola: (nombre) => `Hola, ${nombre}`,
  },
  en: {
    seSortea: (premios, n) => `${premios > 1 ? `${premios} prizes` : "One prize"} among ${n} ${n === 1 ? "person" : "people"}`,
    gano: "Won",
    ganaron: "The winners",
    yMas: (n) => `and ${n} more`,
    comprobalo: "Check it yourself",
    apunta: "Point your camera here",
    enElSitio: "At tinkazo.app",
    oficial: "Official",
    prueba: "Test",
    hola: (nombre) => `Hi, ${nombre}`,
  },
};
