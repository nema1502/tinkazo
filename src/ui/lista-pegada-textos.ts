import { getLang } from "../i18n";
import type { Motivo } from "./csv";

/** Lo que dice la ventana de importar de un chat o de un texto que no es una lista (`lista-pegada.ts`), en los dos idiomas. */
const TEXTOS = {
  es: {
    chat: "De un chat",
    texto: "Tu lista",
    aparte: (n: number): string => `Dejamos ${n} aparte`,
    grupo: "Aparte",
    sumar: (n: number, telefonos: boolean): string => (telefonos ? (n === 1 ? "Sumar el teléfono" : `Sumar los ${n} teléfonos`) : n === 1 ? "Sumar a quien escribió" : `Sumar a las ${n} personas`),
    aLaVista: { telefono: "Todos van a ver el número completo.", correo: "Todos van a ver el correo completo." },
    dejar: "Dejar aparte",
    falta: "Marcá al menos uno.",
    ajustes: "Ajustes",
    otraPersona: "Es otra persona",
    varias: "Son varias personas",
    porColumna: "¿Hay una persona en cada columna?",
    respondeColumnas: "Falta responder arriba.",
    motivo: { frase: "no parece un nombre", telefono: "teléfono", correo: "correo", autor: "solo escribió", mensaje: "de un mensaje", otraLista: "de otra lista" } satisfies Record<Motivo, string>,
  },
  en: {
    chat: "From a chat",
    texto: "Your list",
    aparte: (n: number): string => `We set ${n} aside`,
    grupo: "Set aside",
    sumar: (n: number, telefonos: boolean): string => (telefonos ? (n === 1 ? "Add the phone number" : `Add the ${n} phone numbers`) : n === 1 ? "Add the person who wrote" : `Add the ${n} people`),
    aLaVista: { telefono: "Everyone will see the full number.", correo: "Everyone will see the full email." },
    dejar: "Leave aside",
    falta: "Select at least one.",
    ajustes: "Settings",
    otraPersona: "Another person",
    varias: "Several people",
    porColumna: "Is there a person in each column?",
    respondeColumnas: "Answer the question above.",
    motivo: { frase: "does not look like a name", telefono: "phone number", correo: "email", autor: "only wrote", mensaje: "from a message", otraLista: "from another list" } satisfies Record<Motivo, string>,
  },
};

export type TextosDeListaPegada = (typeof TEXTOS)["es"];
export const textosDeListaPegada = (lengua: "es" | "en" = getLang()): TextosDeListaPegada => TEXTOS[lengua];
