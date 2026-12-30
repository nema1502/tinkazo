import type { Lang } from "../idioma";
import { cualPremio } from "../premios-vivos/cual";
import { premioSvg } from "../premios-vivos/svg";

/** Las piezas con que se escribe la página de un evento. Todo lo que vino del enlace entra como texto y nunca como HTML. */

export type Hijo = Node | string;

export function nodo<T extends keyof HTMLElementTagNameMap>(etiqueta: T, atributos: Readonly<Record<string, string>> = {}, ...hijos: Hijo[]): HTMLElementTagNameMap[T] {
  const el = document.createElement(etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) el.setAttribute(nombre, valor);
  el.append(...hijos);
  return el;
}

export function boton(texto: string, clase: string, alTocar: (ev: Event) => void): HTMLButtonElement {
  const b = nodo("button", { type: "button", class: clase }, texto);
  b.addEventListener("click", alTocar);
  return b;
}

/** Un enlace a otro sitio, con forma de botón. Se abre aparte, así la página sigue acá. `aclara` es para quien no ve de qué está al lado. */
export const enlace = (texto: string, direccion: string, aclara: string): HTMLAnchorElement =>
  nodo("a", { class: "ghost", href: direccion, target: "_blank", rel: "noopener" }, texto, nodo("span", { class: "sr-only" }, `, ${aclara}`));

/** El dibujo de un premio. Sale entero de los dibujos de la casa: el nombre solo elige cuál, y no viaja adentro. */
export function premio(nombre: string, idioma: Lang): HTMLElement {
  const caja = nodo("span", { class: "ev3-dibujo", "aria-hidden": "true" });
  caja.innerHTML = premioSvg(cualPremio(nombre, idioma));
  return caja;
}
