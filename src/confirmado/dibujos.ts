/**
 * Los dibujos de verificar la cuenta (#849). Son adorno: van escondidos para el lector de pantalla, y ningún texto de afuera
 * entra en ellos. La gente y la llama son las de la casa. Ningún dibujo muestra un documento con una foto: asusta, y no hace falta.
 */
import type { Clave } from "../personajes/clave";
import { pedirRetratos } from "../personajes/retrato";
import { copiar, ponerPersona } from "../ui/mundo/retratos";
import fondo from "./noche-fondo.webp";
import prendedor from "./prendedor.webp";

/** Un elemento con su clase y lo que lleva adentro. Los textos entran como textos. */
export function h<K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", ...adentro: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const x = document.createElement(etiqueta);
  if (clase) x.className = clase;
  x.append(...adentro.filter((a): a is Node | string => a !== null));
  return x;
}
export function boton(clase: string, texto: Node | string, alTocar: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const b = h("button", clase, texto);
  b.type = "button";
  b.addEventListener("click", () => alTocar(b));
  return b;
}
export function foto(src: string, clase = ""): HTMLImageElement {
  const i = h("img", clase);
  i.src = src;
  i.alt = "";
  i.decoding = "async";
  return i;
}
/** Un dibujo que no se lee. */
export function adorno(clase: string, ...adentro: (Node | string | null)[]): HTMLElement {
  const x = h("div", clase, ...adentro);
  x.setAttribute("aria-hidden", "true");
  return x;
}
const svg = (clase: string, dentro: string): HTMLElement => {
  const x = adorno(clase);
  x.innerHTML = dentro;
  return x;
};

export const pin = (): HTMLImageElement => foto(prendedor, "cf-pin");
/** Un dibujo de vinilo de la casa: la imagen trae sus ojos cerrados más abajo, y ahí se corta. */
export const vinilo = (src: string): HTMLElement => adorno("cf-vin", foto(src));
export const llama = (cual: "anima" | "espera" | "festeja" | "preocupa" | "saluda", clase = "cf-lla"): HTMLImageElement => foto(`/llama/${cual}.webp`, clase);

export const equis = (): HTMLElement => svg("cf-eq", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>');
export const tilde = (): HTMLElement => svg("cf-tilde", '<svg viewBox="0 0 24 24" fill="none" stroke="#10131f" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5L19.5 7"/></svg>');
const OVILLO = '<svg class="cf-ovillo" viewBox="0 0 100 80"><path d="M44 46Q104 74 98 20Q94-20 84-74" fill="none" stroke="#0b8b7e" stroke-width="6" stroke-linecap="round"/><path d="M44 45Q104 73 98 19Q94-21 84-75" fill="none" stroke="#3fe0cf" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="46" r="29" fill="#087065"/><circle cx="34" cy="44" r="28.5" fill="#17c3b2"/><g fill="none" stroke="#0b8b7e" stroke-width="2.6" stroke-linecap="round"><path d="M9 34q24-20 50 0M6 44q28-20 56 0M8 55q26-20 52 0"/><path d="M20 20q22 20 14 52M34 16q22 24 12 54" stroke="#7ff5e6"/></g></svg>';

/** El prendedor a medio tejer: el hueco, y encima lo que ya está. */
export const aMedioTejer = (): HTMLElement => adorno("cf-medio", pin());

/** Tu personaje, de la cabeza a los hombros. Primero el que ya está hecho, o su sombra, y después el nítido. */
export function persona(de: Clave | null, clase = "cf-yo", pose: "quieto" | "saluda" = "quieto", lado = 288): HTMLElement {
  const caja = adorno(clase);
  ponerPersona(caja, de, { lado: 96 });
  if (de) void pedirRetratos([de], { pose, lado, ya: true }).then(([r]) => r && caja.replaceChildren(copiar(r, lado))).catch(() => undefined);
  return caja;
}

/** Un papelito de los de la casa. Con un cartel encima, si lleva. */
export const papelito = (cartel = ""): HTMLElement => adorno("cf-papel", foto("/cosas/lista.webp"), cartel ? h("span", "", cartel) : null);

/** Un cuadro con su dibujo. De noche, el Salar atrás. */
export function cuadro(o: { noche?: boolean; llama?: Parameters<typeof llama>[0]; sola?: boolean; dentro?: Node; clase?: string }): HTMLElement {
  return adorno(`cf-cuadro ${o.clase ?? ""}`, o.noche ? foto(fondo, "cf-fo") : null, o.dentro ?? null, o.llama ? llama(o.llama, o.sola ? "cf-lla cf-sola" : "cf-lla") : null);
}
/** Mientras se espera: el prendedor se teje y se desteje, y la llama lo mira. */
export const telar = (): HTMLElement => cuadro({ noche: true, llama: "espera", clase: "cf-telar", dentro: adorno("cf-teje", svg("cf-hilo", OVILLO), aMedioTejer()) });
