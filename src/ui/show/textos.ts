import { getLang, t } from "../../i18n";
import { llenar } from "../mundo/textos";

/** Los textos propios de la pantalla del show (#773), en los dos idiomas. Lo que la página ya dice se lee de su diccionario. */
export const TEXTOS = {
  es: {
    gano: "Ganó",
    ganaste: "Ganaste",
    ganasteYa: "¡Ganaste!",
    salio: "Salió",
    cual: "{n} de {total}",
    ganaron: "Ganaron",
    salieron: "Salieron",
    verTodos: "Ver a todos",
    noEsta: "No está",
    quienNoEsta: "¿Quién no está?",
    enLugarDe: "En lugar de {nombre}",
    comprobalo: "Comprobalo",
    agrandar: "Agrandar el QR",
    volver: "Volver a la página",
    turno: "Turno {n}",
    sigue: "Sigue {premio}",
    quedan: "Premios que quedan",
    losQueFaltan: "Los {n} que faltan, en un solo juego",
    seguroJuntos: "Tocá otra vez y salen los {n} juntos",
    cartaSigue: "Se juega con {juego}. Cambiar de juego",
    cartaDelPremio: "{premio}: se juega con {juego}. Cambiar de juego",
    conQueJuego: "Con qué juego",
    ahoraCon: "Ahora con {juego}",
    sorprendeme: "Sorpren\u00addeme",
    verPremios: "Ver los premios",
  },
  en: {
    gano: "Wins",
    ganaste: "You won",
    ganasteYa: "You won!",
    salio: "Picked",
    cual: "{n} of {total}",
    ganaron: "The winners",
    salieron: "Picked",
    verTodos: "See everyone",
    noEsta: "Not here",
    quienNoEsta: "Who is not here?",
    enLugarDe: "Instead of {nombre}",
    comprobalo: "Check it",
    agrandar: "Make the QR bigger",
    volver: "Back to the page",
    turno: "Turn {n}",
    sigue: "Next: {premio}",
    quedan: "Prizes left",
    losQueFaltan: "The {n} left, all in one game",
    seguroJuntos: "Tap again to draw all {n} at once",
    cartaSigue: "Played with {juego}. Change the game",
    cartaDelPremio: "{premio}: played with {juego}. Change the game",
    conQueJuego: "Which game",
    ahoraCon: "Now with {juego}",
    sorprendeme: "Surprise me",
    verPremios: "See the prizes",
  },
} as const;

export type ClaveDelShow = keyof (typeof TEXTOS)["es"];

export const ts = (clave: ClaveDelShow, datos: Record<string, string | number> = {}): string => llenar(TEXTOS[getLang()][clave] ?? t(clave), datos);
