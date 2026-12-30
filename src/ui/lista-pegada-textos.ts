import { getLang } from "../i18n";

/** Lo que se dice debajo del cuadro de una lista recién pegada (`lista-pegada.ts`), en los dos idiomas. Lo de la ventana está en `importer-textos.ts`. */
const TEXTOS = {
  es: {
    varias: "Son varias personas",
    soloAntes: (nombre: string): string => `Solo ${nombre}`,
    soloLosPrimeros: "Solo los primeros",
    quedan: (nombre: string, entran: number, afuera: number): string => `${nombre ? `Entra solo ${nombre}.` : `Entran ${entran}.`} ${afuera === 1 ? "Queda 1 afuera." : `Quedan ${afuera} afuera.`}`,
    sacamos: (que: string): string => `Sacamos ${que}.`,
    unaSola: "Entra como 1 persona.",
  },
  en: {
    varias: "Several people",
    soloAntes: (nombre: string): string => `Just ${nombre}`,
    soloLosPrimeros: "Just the first ones",
    quedan: (nombre: string, entran: number, afuera: number): string => `${nombre ? `Only ${nombre} is in.` : `${entran} are in.`} ${afuera === 1 ? "1 is left out." : `${afuera} are left out.`}`,
    sacamos: (que: string): string => `We took out ${que}.`,
    unaSola: "It goes in as 1 person.",
  },
};

export type TextosDeListaPegada = (typeof TEXTOS)["es"];
export const textosDeListaPegada = (lengua: "es" | "en" = getLang()): TextosDeListaPegada => TEXTOS[lengua];
