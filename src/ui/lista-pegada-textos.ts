import { getLang } from "../i18n";
import type { Motivo } from "./csv";

/** Lo que dice la ventana de importar de un chat o de un texto que no es una lista (`lista-pegada.ts`), en los dos idiomas. */
const TEXTOS = {
  es: {
    chat: "De un chat",
    texto: "Tu lista",
    aparte: (n: number): string => (n ? `Dejamos ${n} aparte` : "Ya no queda nadie aparte"),
    grupo: "Aparte",
    sumar: (n: number, telefonos: boolean): string => (telefonos ? (n === 1 ? "Sumar el teléfono" : `Sumar los ${n} teléfonos`) : n === 1 ? "Sumar a quien escribió" : `Sumar a las ${n} personas`),
    aLaVista: { telefono: "Todos van a ver el número completo.", correo: "Todos van a ver el correo completo." },
    dejar: "Dejar aparte",
    falta: "Marcá al menos uno.",
    ajustes: "Ajustes",
    otraPersona: "Es otra persona",
    varias: "Son varias personas",
    soloAntes: (nombre: string): string => `Solo ${nombre}`,
    soloLosPrimeros: "Solo los primeros",
    sumarAnteriores: (n: number): string => (n === 1 ? "Sumar a quien estaba antes" : `Sumar a los ${n} que estaban antes`),
    sonPersonas: (n: number): string => `¿Son ${n} personas?`,
    noSon: (n: number): string => (n === 1 ? "No, es 1" : `No, son ${n}`),
    quedan: (nombre: string, entran: number, afuera: number): string => `${nombre ? `Entra solo ${nombre}.` : `Entran ${entran}.`} ${afuera === 1 ? "Queda 1 afuera." : `Quedan ${afuera} afuera.`}`,
    sacamos: (que: string): string => `Sacamos ${que}.`,
    unaSola: "Entra como 1 persona.",
    respondeColumnas: "Falta responder arriba.",
    motivo: { frase: "no parece un nombre", telefono: "teléfono", correo: "correo", autor: "solo escribió", mensaje: "de un mensaje", anterior: "estaba en una lista anterior", otraLista: "de otra lista" } satisfies Record<Motivo, string>,
  },
  en: {
    chat: "From a chat",
    texto: "Your list",
    aparte: (n: number): string => (n ? `We set ${n} aside` : "No one is set aside now"),
    grupo: "Set aside",
    sumar: (n: number, telefonos: boolean): string => (telefonos ? (n === 1 ? "Add the phone number" : `Add the ${n} phone numbers`) : n === 1 ? "Add the person who wrote" : `Add the ${n} people`),
    aLaVista: { telefono: "Everyone will see the full number.", correo: "Everyone will see the full email." },
    dejar: "Leave aside",
    falta: "Select at least one.",
    ajustes: "Settings",
    otraPersona: "Another person",
    varias: "Several people",
    soloAntes: (nombre: string): string => `Just ${nombre}`,
    soloLosPrimeros: "Just the first ones",
    sumarAnteriores: (n: number): string => (n === 1 ? "Add the person from before" : `Add the ${n} from before`),
    sonPersonas: (n: number): string => `Are these ${n} people?`,
    noSon: (n: number): string => (n === 1 ? "No, just 1" : `No, just ${n}`),
    quedan: (nombre: string, entran: number, afuera: number): string => `${nombre ? `Only ${nombre} is in.` : `${entran} are in.`} ${afuera === 1 ? "1 is left out." : `${afuera} are left out.`}`,
    sacamos: (que: string): string => `We took out ${que}.`,
    unaSola: "It goes in as 1 person.",
    respondeColumnas: "Answer the question above.",
    motivo: { frase: "does not look like a name", telefono: "phone number", correo: "email", autor: "only wrote", mensaje: "from a message", anterior: "was on an earlier list", otraLista: "from another list" } satisfies Record<Motivo, string>,
  },
};

export type TextosDeListaPegada = (typeof TEXTOS)["es"];
export const textosDeListaPegada = (lengua: "es" | "en" = getLang()): TextosDeListaPegada => TEXTOS[lengua];
