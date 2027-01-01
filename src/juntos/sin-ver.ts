import { getLang } from "../i18n";

/**
 * Lo que se lee de un sorteo o de un premio que la sala ya mostró y en este celular no se vio (#955). Va con el celular y no en el diccionario:
 * la herramienta no lo dice nunca, y así no lo baja.
 */
const DICE = {
  ver: ["Ver el show", "Watch the show"],
  /** Solo a quien ganó en un sorteo que acá no se vio, con el que sigue ya en marcha: lo toca cuando quiere, y no dice qué es. */
  algo: ["Para vos", "For you"],
  /** Para el lector de pantalla, al lado de la sombra de quien ganó. */
  cerrado: ["Todavía no lo viste", "You haven't watched this one yet"],
} as const;

export const deSinVer = (que: keyof typeof DICE): string => DICE[que][getLang() === "es" ? 0 : 1];
