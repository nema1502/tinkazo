import "./cara-de-persona.css";
import { avatar, avatarTinta } from "../avatar";
import { esc } from "../dom";
import { conMundo } from "./espera-viva/eleccion";

/**
 * La cara de una persona al lado de su nombre, en los lugares de la página que no son la pantalla del mundo (#542). Con la cara nueva es
 * el mismo personaje que juega (`../quien-es-quien.ts`): acá solo queda su lugar, y `vestirCaras` lo llena cuando está por verse. Sin la
 * cara nueva es el emblema de siempre, letra por letra.
 */
const hueco = (nombre: string): string => `<span class="vn-cara cara-persona" data-cara="${esc(nombre)}" aria-hidden="true"></span>`;

/** ¿Va la persona en vez del emblema? */
export const conPersonas = (): boolean => conMundo();

/**
 * Para un texto de HTML. `mas`: lo que el emblema lleva además. `quien`: cómo se la leyó en el juego, si lo que está escrito al lado dice
 * algo más (un equipo con el comienzo de su cuenta). De ahí sale su personaje.
 */
export const caraHtml = (nombre: string, lado: number, mas = " /", quien = nombre): string => (conMundo() ? hueco(quien) : `<img src="${avatar(nombre, lado)}" alt=""${mas}>`);

/** Lo mismo como elemento, a la medida de un renglón. */
export function caraDeRenglon(nombre: string, quien = nombre): HTMLElement {
  const img = document.createElement(conMundo() ? "span" : "img");
  if (img instanceof HTMLImageElement) {
    img.src = avatar(nombre, 56);
    img.alt = "";
  } else ponerNombre(img, quien);
  return img;
}

/** El lugar del dibujo en un renglón de la hoja: su emblema en tinta, o su personaje. */
export function dibujoDeLaHoja(nombre: string): HTMLElement {
  const lugar = document.createElement("span");
  if (conMundo()) ponerNombre(lugar, nombre);
  else {
    lugar.className = "columna-dibujo";
    lugar.append(avatarTinta(nombre));
  }
  return lugar;
}

function ponerNombre(cara: HTMLElement, nombre: string): void {
  cara.className = "vn-cara cara-persona";
  cara.dataset.cara = nombre;
  cara.setAttribute("aria-hidden", "true");
}

/**
 * Llena los lugares que haya adentro de `donde`. `lineas` es la lista entera de la que salen, en su orden: de ella sale quién es quién.
 * Los dibujos bajan aparte y se hacen cuando el lugar está por verse, así una lista larga o escondida no cuesta nada. Si no llegan, el lugar
 * muestra a una persona neutra (`cara-de-persona.css`).
 */
export function vestirCaras(donde: Element | null, lineas: () => readonly string[]): void {
  if (!donde || !conMundo()) return;
  void import("./caras-puestas").then((m) => m.ponerCaras(donde, lineas)).catch((e: unknown) => console.warn("[caras] sin los dibujos", e));
}
