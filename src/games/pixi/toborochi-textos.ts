import { enStand } from "../../ensayo-modo";
import type { Textos } from "./kit";

/**
 * Lo que dice el relator de El Toborochi, en los dos idiomas. Viven acá y no en
 * el diccionario del sitio para que el juego viaje solo. Una clave en un idioma
 * y no en el otro la atrapa la prueba del plan (`toborochi-plan.test.ts`).
 *
 * La regla del niño: seis palabras o menos, un nombre por línea y ningún número
 * (los números van en el marcador). El ritmo lo llevan el cuerpo y el sonido.
 *
 * En pantalla, «surazo» (en inglés, «the south wind»). Solo exclamaciones y nunca
 * eliminado, perdió, suerte ni el nombre de la leyenda: la leyenda no se cuenta
 * durante el show, va en la tarjeta de después.
 *
 * En una ronda del stand nadie gana nada: salen personas. Las frases que hablan de ganar se
 * eligen al decirlas (una función), no al cargar el archivo, porque el stand se prende y se apaga
 * en la pestaña.
 */
export const TEXTOS = {
  es: {
    intro: "¡Florece el toborochi!",
    busquen: "¡Buscate en tu flor!",
    ya: "¿Ya viste la tuya?",
    cada: "¡Cada flor, un nombre!",
    ahiVa: "¡Allá van, volando!",
    nadie: "¡Nadie se soltó!",
    sopla: "¡Sopla el surazo!",
    soplaOtra: "¡Otra vez el surazo!",
    aguanta: "¡Agarrate de tu flor!",
    asoma: "¡El colibrí busca su flor!",
    paso: "¡Qué lindo aterrizaje!",
    hilo: (n: string) => `¡${n} cuelga de un pétalo!`,
    engancha: (n: string) => `¡${n} se agarró más abajo!`,
    quedanDos: "¡Quedan las dos últimas!",
    ganan: () => (enStand() ? "¡Salen quienes siguen arriba!" : "¡Ganan quienes siguen arriba!"),
    colibri: "¡Vuela el colibrí!",
    visita: (n: string) => `¿Será ${n}?`,
    visitaSin: "¿Será esta flor?",
    visitaOtra: "¿O será la otra?",
    gana: (n: string) => (enStand() ? `¡Sale ${n}!` : `¡Gana ${n}!`),
    primero: () => (enStand() ? "¡Y la última flor!" : "¡Y el primer lugar!"),
    ultima: "¿Cuál será su flor?",
    ultimaDos: "¡Va de flor en flor!",
  },
  en: {
    intro: "The toborochi blooms!",
    busquen: "Find yourself up there!",
    ya: "Did you spot yours?",
    cada: "Every flower, a name!",
    ahiVa: "There they go, floating!",
    nadie: "Nobody let go!",
    sopla: "The south wind blows!",
    soplaOtra: "The south wind again!",
    aguanta: "Hold on to your flower!",
    asoma: "The hummingbird seeks its flower!",
    paso: "What a lovely landing!",
    hilo: (n: string) => `${n} dangles from a petal!`,
    engancha: (n: string) => `${n} caught on lower down!`,
    quedanDos: "The last two remain!",
    ganan: () => (enStand() ? "Everyone still up there is picked!" : "Everyone still up there wins!"),
    colibri: "The hummingbird takes off!",
    visita: (n: string) => `Is it ${n}?`,
    visitaSin: "Is it this flower?",
    visitaOtra: "Or is it the other?",
    gana: (n: string) => (enStand() ? `${n} is picked!` : `${n} wins!`),
    primero: () => (enStand() ? "And the last flower!" : "And first place!"),
    ultima: "Which flower is it?",
    ultimaDos: "From flower to flower!",
  },
} satisfies Textos;
