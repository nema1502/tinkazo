import { ERRORS, type ErrorName } from "../../protocol/v3/constantes";
import { textoDelError } from "../errores";

/**
 * Los errores del contrato v3 (docs/protocolo-v3.md §12), con lo que se le dice a la persona. Sin la librería de Stellar.
 *
 * Del 1 al 9 son los de la v2, con el mismo número y la misma frase (`errAnchor` en `i18n.ts`): acá están los nuevos y uno
 * más, que no es del contrato: el de una autorización que ya se usó.
 */

type DeLaV2 = "NotFound" | "AlreadyDrawn" | "TooFewEntries" | "BadWinnerCount" | "RoundTooSoon" | "RoundTooFar" | "RoundNotReady" | "InvalidSignature" | "MetaTooLong";

/**
 * La red rechaza una autorización firmada que ya se usó: `Error(Auth, ExistingValue)`. Es lo que contesta al reenviar un
 * pedido firmado con la llave que ya había entrado, así que no quiere decir que haya fallado.
 */
export const AUTORIZACION_REPETIDA = "AutorizacionRepetida";

export type ErrorNuevo = Exclude<ErrorName, DeLaV2> | typeof AUTORIZACION_REPETIDA;
export type ErrorV3 = ErrorName | typeof AUTORIZACION_REPETIDA;

const NOMBRES = new Map<number, ErrorName>((Object.entries(ERRORS) as [ErrorName, number][]).map(([nombre, numero]) => [numero, nombre]));

/** Qué error del contrato v3 es, o `null` si es otra cosa (la red, la billetera): eso lo dice `errorKey`. */
export function errorV3(e: unknown): ErrorV3 | null {
  const texto = textoDelError(e);
  if (/Error\(Auth,\s*ExistingValue\)/.test(texto)) return AUTORIZACION_REPETIDA;
  const m = /Error\(Contract,\s*#(\d+)\)/.exec(texto);
  return m ? (NOMBRES.get(Number(m[1])) ?? null) : null;
}

const FRASES: { readonly [E in ErrorNuevo]: { readonly es: string; readonly en: string } } = {
  EventExists: {
    es: "Este evento ya está abierto. Volvé a abrir la página para seguirlo.",
    en: "This event is already open. Open the page again to continue it.",
  },
  NotOperator: {
    es: "Esta cuenta no puede sortear en este evento. Entrá con la cuenta que lo abrió.",
    en: "This account cannot draw in this event. Sign in with the account that opened it.",
  },
  EventClosed: {
    es: "Este evento ya terminó. Empezá otro para seguir sorteando.",
    en: "This event is over. Start another one to keep drawing.",
  },
  WrongBatch: {
    es: "Este evento ya avanzó, quizás desde otro aparato. Volvé a abrir la página para ver cómo quedó.",
    en: "This event already moved on, maybe from another device. Open the page again to see where it stands.",
  },
  PreviousRoundPending: {
    es: "Todavía no salió el resultado del sorteo anterior. Esperá unos segundos y probá de nuevo.",
    en: "The result of the previous draw is not out yet. Wait a few seconds and try again.",
  },
  PreviousNotDrawn: {
    es: "Falta guardar el resultado del sorteo anterior. Esperá unos segundos y probá de nuevo.",
    en: "The result of the previous draw is not saved yet. Wait a few seconds and try again.",
  },
  RequestExpired: {
    es: "Pasó demasiado tiempo y la lista no se cerró. Probá de nuevo.",
    en: "It took too long and the list was not closed. Try again.",
  },
  OutsideWindow: {
    es: "Este evento está fuera de su horario. Empezá otro para seguir sorteando.",
    en: "This event is outside its hours. Start another one to keep drawing.",
  },
  ListMismatch: {
    es: "La lista no coincide con la de este evento. Revisá los nombres y probá de nuevo.",
    en: "The list does not match the one in this event. Check the names and try again.",
  },
  BadDeclaration: {
    es: "Hay un cambio en quiénes no estaban o salieron de la lista que no cuadra. Revisalo y probá de nuevo.",
    en: "Something does not add up in who was missing or left the list. Check it and try again.",
  },
  NotEnoughEligible: {
    es: "No quedan personas suficientes para estos premios. Sumá gente o sacá premios.",
    en: "There are not enough people left for these prizes. Add people or remove prizes.",
  },
  BadArguments: {
    es: "Este sorteo no se preparó bien. Volvé a abrir la página y probá de nuevo.",
    en: "This draw was not set up correctly. Open the page again and try once more.",
  },
  LimitExceeded: {
    es: "Este evento llegó a su máximo. Empezá otro para seguir sorteando.",
    en: "This event reached its limit. Start another one to keep drawing.",
  },
  AutorizacionRepetida: {
    es: "Este pedido ya se había mandado. Volvé a abrir la página para ver cómo quedó el sorteo.",
    en: "This request was already sent. Open the page again to see how the draw ended up.",
  },
};

/** La frase de un error nuevo de la v3, o `null` si no es uno: los de la v2 y los de la red siguen con la suya. */
export function fraseDeErrorV3(e: unknown, idioma: "es" | "en"): string | null {
  const error = errorV3(e);
  return error !== null && Object.prototype.hasOwnProperty.call(FRASES, error) ? FRASES[error as ErrorNuevo][idioma] : null;
}
