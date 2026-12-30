import { texto } from "../idioma";

/** El cartel también tiene botones y progreso. Solo el resultado llega a la región viva, de una vez. */
export function anunciarVeredicto(): void {
  const zona = document.getElementById("s-anuncio");
  if (!zona) return;
  const titulo = document.querySelector(".verdict h1")?.textContent;
  const detalle = document.querySelector(".verdict .lead")?.textContent;
  const frase = [titulo, detalle].filter(Boolean).join(". ");
  if (zona.textContent !== frase) zona.textContent = frase;
}

const claves = { ok: "sBien", bad: "sMal", pending: "sFalta", working: "sRevisando" };

/** Fuera del rótulo de la comprobación: se usa tal cual para armar las tres marcas. */
export function decirEstado(lugar: Element | null, estado: keyof typeof claves): void {
  // Las de un evento con varios sorteos ya traen escrito cómo salieron (`verify-v3.ts`), al final: no se dice dos veces.
  if (!lugar || lugar.querySelector(":scope > .sr-only")) return;
  const voz = document.createElement("i");
  voz.className = "sr-only";
  voz.dataset.i = claves[estado];
  voz.textContent = texto(claves[estado]);
  lugar.prepend(voz, " ");
}
