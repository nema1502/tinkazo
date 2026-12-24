import { enStand } from "../../ensayo-modo";
import type { Textos } from "./kit";

/**
 * Lo que dice el relator del Guajojó, en los dos idiomas. Viven acá y no en el
 * diccionario del sitio para que el juego viaje solo. Una clave en un idioma y
 * no en el otro la atrapa la prueba del plan (`guajojo-plan.test.ts`).
 *
 * La historia: cada quien tiene su vela y hay que quedarse en vela. El canto da
 * sueño. A quien se le cierran los ojos se le apaga la vela y duerme en su hoja;
 * la última persona en vela ve volar al guajojó. Es una historia de Tinkazo, no
 * una tradición: por eso ninguna línea dice «dicen que».
 *
 * La regla del niño: seis palabras o menos, un nombre por línea y ningún número
 * (los números van en el marcador). El ritmo lo llevan el cuerpo y el sonido.
 *
 * Nunca: eliminado, perdió, muerte ni agüero. Quien se duerme no pierde: descansa.
 * De nadie se dice dormido ni dormida: «se durmió» le queda bien a cualquier nombre.
 *
 * En una ronda del stand nadie se lleva un premio: quien se duerme último también sale. La frase se elige al
 * decirla (un `get`), no al cargar el archivo, porque el stand se prende y se apaga en la pestaña.
 */
export const TEXTOS = {
  es: {
    intro: "¡Cae la noche en el curichi!",
    lista: "¡Cada quien con su vela!",
    busquen: "¡Busquen su nombre!",
    canta: "¡Canta, y su canto da sueño!",
    cantaOtra: "¡Otra vez! ¡No se duerman!",
    cantaMas: "Ese canto da un sueñito...",
    /** La palabra de la sala, cada vez que calla el ave: se ve grande en la escena. */
    despiertos: "¡DESPIERTOS!",
    ultimos: "¡Quedan dos en vela!",
    ultimosVarios: "¡Quedan los últimos en vela!",
    enUnPie: () => "¡Alguien cabecea!",
    aguanta: () => "¡Casi se duerme, y aguanta!",
    alguien: "¿Quién se queda en vela?",
    /**
     * Cuando la mirada se clava en quien sale. Sin su nombre, que está en grande en la escena: el relator solo nombra a quien ya se durmió.
     * Si nombrara a alguien que sigue en vela, la sala aprendería que a quien nombra nunca gana.
     */
    seLeCierran: "¡Se le cierran los ojos!",
    seLesCierran: "¡Se les cierran los ojos!",
    duerme: (n: string) => `Shhh... ¡${n} se durmió!`,
    varios: "Shhh... ¡se durmieron varios!",
    get conPremio() {
      return enStand() ? "¡Se duerme, y también sale!" : "¡Se duerme, pero con premio!";
    },
    amanece: "¡Amanece! ¡Alza vuelo el guajojó!",
  },
  en: {
    intro: "Night falls on the pond!",
    lista: "Everyone brings a candle!",
    busquen: "Find your name!",
    canta: "It sings, and you get sleepy!",
    cantaOtra: "Again! Don't fall asleep!",
    cantaMas: "That song is so cozy...",
    despiertos: "STAY AWAKE!",
    ultimos: "Only two are still awake!",
    ultimosVarios: "The last ones still awake!",
    enUnPie: () => "Someone is nodding off!",
    aguanta: () => "Almost asleep, but still awake!",
    alguien: "Who will stay awake?",
    seLeCierran: "Those eyes are closing!",
    seLesCierran: "So many eyes are closing!",
    duerme: (n: string) => `Shhh... ${n} fell asleep!`,
    varios: "Shhh... several fell asleep!",
    get conPremio() {
      return enStand() ? "Falls asleep, and is picked too!" : "Falls asleep, but with a prize!";
    },
    amanece: "Dawn! The Guajojo takes flight!",
  },
} satisfies Textos;
