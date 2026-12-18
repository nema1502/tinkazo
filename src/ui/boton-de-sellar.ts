import { t } from "../i18n";

/**
 * Lo que dice la tecla de la ficha (16 de diciembre de 2026).
 *
 * Prendida dice cuántos y qué son: Sellar los 25 nombres, los 25 turnos, los 25 amigos. Apagada dice qué falta: Poné 2 nombres, Falta 1 nombre. La cuenta la lleva
 * quien cuenta los nombres (`participants.ts`, `anotarLaCuenta`), y los otros que escriben la tecla (`freeze.ts` y `red.ts`)
 * piden el texto acá. Mientras falten nombres no hay otra cosa que decir ahí, y la respetan.
 */
export type ClaveDeFalta = "freezeHint" | "freezeHintUno" | "freezeHintPersonas";

/** Qué son los renglones de la lista: lo que se cuenta en la tecla. */
export type ClaseDeLista = "nombres" | "participaciones" | "turnos" | "equipos" | "amigos";

let cuenta: { lineas: number; clase: ClaseDeLista } = { lineas: 0, clase: "nombres" };

/** Cuántos renglones se van a sellar y qué son. La llama `renderNames` antes de escribir la tecla. */
export function anotarLaCuenta(lineas: number, clase: ClaseDeLista): void {
  cuenta = { lineas, clase };
}

const TEXTOS: Readonly<Record<ClaseDeLista, string>> = {
  nombres: "teclaNombres",
  participaciones: "teclaParticipaciones",
  turnos: "teclaTurnos",
  equipos: "teclaEquipos",
  amigos: "teclaAmigos",
};

/** El texto de la tecla para una clave: con la lista lista, dice cuántos. Cualquier otra clave va como está en el diccionario. */
export function textoDeLaTecla(clave: string): string {
  if (cuenta.lineas < 2) return t(clave);
  // Sin cuenta dice lo mismo: la ventana de entrar explica su paso cuando aparece.
  const con = clave === "freeze" || clave === "sigEntrarSellar" ? TEXTOS[cuenta.clase] : null;
  return con ? t(con).replace("{n}", String(cuenta.lineas)) : t(clave);
}

/** Lo que falta para sellar: con el cuadro vacío, dos nombres. Con uno, uno. Con varios renglones de una sola persona, otra persona. */
export const claveDeLoQueFalta = (lineas: number): ClaveDeFalta => (lineas <= 0 ? "freezeHint" : lineas === 1 ? "freezeHintUno" : "freezeHintPersonas");

/** El botón está diciendo que faltan nombres. */
export const diceLoQueFalta = (boton: HTMLElement): boolean => /^freezeHint/.test(boton.dataset.i ?? "");

/** Ya alcanzan los nombres: quien sabe qué dice el botón (`freeze.ts`) lo vuelve a escribir. */
export const AVISO_ALCANZAN = "tinkazo:alcanzan";
