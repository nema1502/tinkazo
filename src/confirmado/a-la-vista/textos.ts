/**
 * Lo que se lee de quien organiza y del sello Firmado con Tinkazo (#849), en los dos idiomas. Las mismas reglas que `../textos.ts`, y aparte: lo usan
 * las páginas, que no bajan el diccionario de la herramienta.
 *
 * El sello dice lo que se comprueba: qué se cerró primero y que el número no lo elige nadie. Nunca que el premio existe o que se entrega: eso lo promete quien organiza.
 */
import { getLang, type Lang } from "../../idioma";

export const L = {
  organizo: ["Quién lo organizó", "Who ran it"],
  organiza: ["Quién organiza", "Who runs it"],
  hizo: ["Quién hizo este sorteo", "Who ran this draw"],
  hicieron: ["Quién hizo estos sorteos", "Who ran these draws"],
  verificada: ["Cuenta verificada: {n}", "Verified account: {n}"],
  desde: ["Desde el {f}", "Since {f}"],
  firmado: ["Firmado con Tinkazo", "Signed with Tinkazo"],
  queEs: ["La lista se cerró antes de salir el número que decide, que nadie elige. Cualquiera lo comprueba.", "The list closed before the deciding number came out, and nobody picks that number. Anyone can check it."],
  prueba: ["Sorteo de prueba", "Test draw"],
  esPrueba: ["Es un sorteo de prueba y lo guardado se borra cada tanto.", "It's a test draw, and what it saved gets wiped from time to time."],
  historial: ["Se comprobó con el historial público.", "It was checked with the public history."],
  mandar: ["Mandar el sello", "Send the seal"],
  cierra: ["Este sorteo está firmado con Tinkazo. Comprobalo acá:", "This draw is signed with Tinkazo. Check it here:"],
  cierraPrueba: ["Este sorteo de prueba está firmado con Tinkazo. Comprobalo acá:", "This test draw is signed with Tinkazo. Check it here:"],
  sorteo: ["Sorteo", "Draw"],
} as const;

export const ta = (clave: keyof typeof L, lang: Lang = getLang()): string => L[clave][lang === "en" ? 1 : 0];

/** `24 de diciembre de 2026`, `December 24, 2026`. El día llega en la hora de Bolivia y no se corre con la del aparato. */
export const diaEscrito = (dia: string, lang: Lang = getLang()): string =>
  new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${dia}T00:00:00Z`));
