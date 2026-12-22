import { getLang, t } from "../../i18n";
import { llenar } from "../mundo/textos";

/** Los textos propios de la pantalla del show (#773), en los dos idiomas. Lo que la página ya dice se lee de su diccionario. */
export const TEXTOS = {
  es: {
    gano: "Ganó",
    salio: "Salió",
    cual: "{n} de {total}",
    ganaron: "Ganaron",
    salieron: "Salieron",
    verTodos: "Ver a todos",
    noEsta: "No está",
    enLugarDe: "En lugar de {nombre}",
    comprobalo: "Comprobalo",
    agrandar: "Agrandar el QR para comprobarlo",
    achicar: "Achicar el QR",
    volver: "Volver a la página",
    turno: "Turno {n}",
  },
  en: {
    gano: "Wins",
    salio: "Picked",
    cual: "{n} of {total}",
    ganaron: "The winners",
    salieron: "Picked",
    verTodos: "See everyone",
    noEsta: "Not here",
    enLugarDe: "Instead of {nombre}",
    comprobalo: "Check it",
    agrandar: "Make the QR bigger to check it",
    achicar: "Make the QR smaller",
    volver: "Back to the page",
    turno: "Turn {n}",
  },
} as const;

export type ClaveDelShow = keyof (typeof TEXTOS)["es"];

export const ts = (clave: ClaveDelShow, datos: Record<string, string | number> = {}): string => llenar(TEXTOS[getLang()][clave] ?? t(clave), datos);
