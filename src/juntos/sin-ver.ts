import { getLang } from "../i18n";

/**
 * Lo que se lee de un sorteo o de un premio que la sala ya mostró y en este celular no se vio (#955). Va con el celular y no en el diccionario:
 * la herramienta no lo dice nunca, y así no lo baja.
 */
const DICE = {
  ver: ["Ver el show", "Watch the show"],
  /** Solo a quien ganó en un sorteo que acá no se vio, con el que sigue ya en marcha: lo toca cuando quiere, y no dice qué es. Entra donde va ¡Ganaste!. */
  algo: ["Tocá acá", "Tap here"],
  /** El mismo botón para el lector de pantalla, y lo que oye cuando aparece. */
  algoEntero: ["Tocá acá, hay algo para vos", "Tap here, there is something for you"],
  algoAviso: ["Hay algo para vos. Está arriba, en el botón Tocá acá.", "There is something for you. It is at the top, in the Tap here button."],
  /** Para el lector de pantalla, al lado de la sombra de quien ganó. */
  cerrado: ["Todavía no lo viste", "You haven't watched this one yet"],
} as const;

export const deSinVer = (que: keyof typeof DICE): string => DICE[que][getLang() === "es" ? 0 : 1];
