import { getLang, pick } from "../i18n";

/** Lo que dice solo la tómbola, en los dos idiomas: baja con el juego, así la herramienta no lo lleva. Lo que marca un momento sigue en `i18n.ts`. */
const TEXTOS: Record<"es" | "en", { dice: Record<string, string | string[]>; cTomCount: (n: number) => string }> = {
  es: {
    cTomCount: (n) => (n === 1 ? "¡Una bola, una sola!" : `¡${n} bolas, una por cabeza!`),
    dice: {
      cTomDrop: ["¡Adentro todas las bolas!", "¡Cada uno con su número!", "¡Se llena la tómbola!"],
      cTomSpin1: ["¡Primera vuelta!", "¡Gira la tómbola!", "¡A mezclar!"],
      cTomSpin2: ["¡Otra vuelta!", "¡Más fuerte!", "¡Que se mezclen bien!"],
      cTomSpin3: ["¡LA ÚLTIMA VUELTA!", "¡A TODA MÁQUINA!", "¡Nadie la toca!"],
      cTomStop: ["Se frena…", "Silencio…", "Ya casi…"],
      cTomRoll: ["¡Baja, baja!", "¡Viene rodando!", "¡No se detiene!"],
      cTomAlmost: ["¡Casi, casi!", "¡Se tambalea!", "¿Cae o no cae?"],
      cTomNum: "N.º",
      cTomBalls: "BOLAS",
      cTomWho: "¿CUÁL ES TU BOLA?",
      cTomIn: ["¡ADENTRO!", "¡AL VASO!", "¡CAYÓ!"],
    },
  },
  en: {
    cTomCount: (n) => (n === 1 ? "One ball, just one!" : `${n} balls, one each!`),
    dice: {
      cTomDrop: ["In go all the balls!", "Everyone gets a number!", "The drum is filling up!"],
      cTomSpin1: ["First spin!", "Round it goes!", "Mix it up!"],
      cTomSpin2: ["Another spin!", "Harder!", "Mix them well!"],
      cTomSpin3: ["LAST SPIN!", "FULL SPEED!", "Hands off!"],
      cTomStop: ["It's slowing…", "Quiet, people…", "Almost…"],
      cTomRoll: ["Down it goes!", "Rolling, rolling!", "It won't stop!"],
      cTomAlmost: ["Almost, almost!", "It's wobbling!", "In or out?"],
      cTomNum: "No.",
      cTomBalls: "BALLS",
      cTomWho: "WHICH BALL IS YOURS?",
      cTomIn: ["IN!", "IN THE CUP!", "IT'S IN!"],
    },
  },
};

/** Como `t`: de varias maneras de decirlo elige una, con el mismo azar del relator. */
export const textoDeTombola = (clave: string): string => {
  const v = TEXTOS[getLang()].dice[clave] ?? clave;
  return typeof v === "string" ? v : pick(v);
};
export const bolasAdentro = (n: number): string => TEXTOS[getLang()].cTomCount(n);
