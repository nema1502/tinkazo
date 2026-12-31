import { getLang } from "../i18n";

/** Lo que dice la ventana de Rearmar un comprobante (`rebuild.ts`), en los dos idiomas. Baja con ella, así la herramienta no lo lleva. */
const TEXTOS = {
  es: {
    histRebuildTitle: "Rearmá el comprobante",
    histRebuildNote:
      "Los nombres nunca se publicaron. Solo quedó un código de la lista. " +
      "Pegá la lista de ese sorteo o elegí el archivo y, si es la misma, el código coincide y el comprobante vuelve a salir.",
    histRebuildLabel: "La lista de ese sorteo",
    histRebuildFile: "Elegir el archivo",
    histRebuildFileBad: "No pudimos leer ese archivo.",
    histRebuildFail: "No pudimos rearmar el comprobante. Probá de nuevo.",
    histRebuildGo: "Rearmar",
    histRebuildOk: "Listo:",
    histRebuildBad: "Esa no es la lista que se selló.",
    /** Cuántos nombres tiene la lista traída (`n`) y cuántos tenía el sorteo (`m`), con el singular cuando es uno. */
    histRebuildCount: (n: number, m: number): string => `Esa lista tiene ${n === 1 ? "1 nombre" : `${n} nombres`} y ese sorteo tenía ${m}.`,
    histRebuildNoSe: "No pudimos comprobar si esta es la lista que se selló. Probá pegando los nombres como quedaron al sellar.",
    histRebuildBuscando: "Buscando la lista que se selló…",
  },
  en: {
    histRebuildTitle: "Rebuild the receipt",
    histRebuildNote:
      "The names were never published. Only a code for the list was kept. " +
      "Paste that draw's list or choose the file and, if it is the same one, the code matches and the receipt comes back.",
    histRebuildLabel: "That draw's list",
    histRebuildFile: "Choose the file",
    histRebuildFileBad: "We couldn't read that file.",
    histRebuildFail: "We couldn't rebuild the receipt. Try again.",
    histRebuildGo: "Rebuild",
    histRebuildOk: "Done:",
    histRebuildBad: "That is not the list that was sealed.",
    histRebuildCount: (n: number, m: number): string => `That list has ${n === 1 ? "1 name" : `${n} names`} and that draw had ${m}.`,
    histRebuildNoSe: "We could not check if this is the list that was sealed. Try pasting the names as they were when you sealed.",
    histRebuildBuscando: "Looking for the list that was sealed...",
  },
};

export type TextosDeRearmar = (typeof TEXTOS)["es"];
export const textosDeRearmar = (lengua: "es" | "en" = getLang()): TextosDeRearmar => TEXTOS[lengua];
