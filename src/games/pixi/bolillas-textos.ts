import type { Textos } from "./kit";

/**
 * Lo que dice el relator de Bolillas, en los dos idiomas. Viven acá y no en el diccionario del sitio para que el juego viaje solo. Una
 * clave en un idioma y no en el otro la atrapa la prueba del plan (`bolillas-plan.test.ts`).
 *
 * La historia: cada canica guarda un color, y la última en el círculo se lleva el último sol. Quien sale no pierde nada: su canica
 * vuelve a su mano y pinta la sal. Por eso acá nadie queda afuera ni eliminado.
 *
 * Pocas palabras, un nombre como mucho y ningún número (los números van en el marcador). Nada de casino. Desde el último choque no se
 * nombra a nadie: las dos canicas van hacia la tiza y una se queda.
 */
type Fuera = (nombre: string, color: string, k: number) => string;

export const TEXTOS = {
  es: {
    intro: "¡Busquen su nombre!",
    canicas: "¡Cada canica guarda un color!",
    tanda: "¡Pinten su lugar en la sal!",
    troya: "¡La última pinta todo el Salar!",
    todas: "¡Se quedan todas!",
    fuera: ((nombre, color, k) => [`¡${nombre} pinta de ${color}!`, `¡Vuelve con ${nombre}!`, `¡${nombre} suma su color!`][k % 3] as string) satisfies Fuera,
    orilla: "¡Las dos van a la orilla!",
    ultimo: "¡Último tiro!",
    casi: "¿Se va... o se queda?",
    ultima: "¡El último rayo de sol!",
  },
  en: {
    intro: "Find your name!",
    canicas: "Every marble holds a color!",
    tanda: "Paint your spot on the salt!",
    troya: "The last one paints it all!",
    todas: "They all stay!",
    fuera: ((nombre, color, k) => [`${nombre} paints it ${color}!`, `Back to ${nombre}!`, `${nombre} adds a color!`][k % 3] as string) satisfies Fuera,
    orilla: "Both roll to the edge!",
    ultimo: "Last throw!",
    casi: "Does it go... or stay?",
    ultima: "The last ray of sun!",
  },
} satisfies Textos;
