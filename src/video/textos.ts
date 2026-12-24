/** Lo que se lee en el video, en los dos idiomas. */

import type { Lang } from "../idioma";

interface Textos {
  /** El gancho: tres golpes, una palabra o dos en cada uno. */
  readonly quien: (premios: number) => readonly [string, string, string];
  /** Arriba de la pregunta: a quien le llega el video sin contexto, le dice qué está mirando. */
  readonly sorteo: string;
  readonly premios: (cuantos: number) => string;
  readonly entre: string;
  readonly personas: (cuantas: number) => string;
  readonly gano: string;
  readonly ganaron: string;
  readonly yMas: (cuantos: number) => string;
  readonly comprobalo: string;
  readonly sitio: string;
  readonly oficial: string;
  readonly prueba: string;
  readonly hola: (nombre: string) => string;
}

export const TEXTOS_DEL_VIDEO: Readonly<Record<Lang, Textos>> = {
  es: {
    quien: (n) => ["¿Quién", n > 1 ? "se los" : "se lo", "lleva?"],
    sorteo: "Sorteo en Tinkazo",
    premios: (n) => `${n} premios`,
    entre: "Entre",
    personas: (n) => (n === 1 ? "persona" : "personas"),
    gano: "Ganó",
    ganaron: "Ganaron",
    yMas: (n) => `y ${n} más`,
    comprobalo: "Comprobalo vos",
    sitio: "tinkazo.app",
    oficial: "Oficial",
    prueba: "Prueba",
    hola: (nombre) => `Hola, ${nombre}`,
  },
  en: {
    quien: (n) => ["Who", "takes", n > 1 ? "them home?" : "it home?"],
    sorteo: "Draw on Tinkazo",
    premios: (n) => `${n} prizes`,
    entre: "Among",
    personas: (n) => (n === 1 ? "person" : "people"),
    gano: "Winner",
    ganaron: "The winners",
    yMas: (n) => `and ${n} more`,
    comprobalo: "Check it yourself",
    sitio: "tinkazo.app",
    oficial: "Official",
    prueba: "Test",
    hola: (nombre) => `Hi, ${nombre}`,
  },
};
