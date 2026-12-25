import type { Language } from "./language";

/** Lo que dice el botón por su cuenta, sin haber bajado nada más. */
const es = {
  open: "Comprobalo",
  parts: ["La lista se guardó antes", "El número es público", "La cuenta da estos nombres", "La red lo tiene"],
  looking: "Mirando",
  wait: "Estoy mirando",
  marks: { yes: "Confirmado", no: "No coincide" },
  failed: { title: "No pude mirar", text: "Algo no cargó. Eso no dice nada malo del sorteo ni de quien lo hizo." },
  notLooked: "Sin mirar.",
  draw: "Sorteo:",
  alternates: "Suplentes, según el texto del sorteo:",
  again: "Probar de nuevo",
  close: "Cerrar",
  footer: "Con Tinkazo",
};

const en: typeof es = {
  open: "Check it",
  parts: ["The list was saved before", "The number is public", "The math gives these names", "The network has it"],
  looking: "Looking",
  wait: "I am looking",
  marks: { yes: "Confirmed", no: "Does not match" },
  failed: { title: "I could not look", text: "Something did not load. That says nothing bad about the draw or about whoever ran it." },
  notLooked: "Not looked at.",
  draw: "Draw:",
  alternates: "Alternates, by the text of the draw:",
  again: "Try again",
  close: "Close",
  footer: "With Tinkazo",
};

export const BUTTON_WORDS: Record<Language, typeof es> = { es, en };
