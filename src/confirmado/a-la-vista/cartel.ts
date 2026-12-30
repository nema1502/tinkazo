/**
 * El cartel de quien organiza (#849): el prendedor, su cuenta verificada y desde cuándo. Es uno solo: el que muestra la ventana al elegir cómo se ve
 * el nombre es este mismo, así lo que se promete es lo que se ve. El nombre entra como texto, nunca como código.
 */
import "./cartel.css";
import prendedor from "../prendedor.webp";
import type { QuienOrganiza } from "./quien";
import { diaEscrito, type L, ta } from "./textos";

function con<K extends "div" | "small" | "b" | "span">(etiqueta: K, ...adentro: (Node | string)[]): HTMLElementTagNameMap[K] {
  const x = document.createElement(etiqueta);
  x.append(...adentro);
  return x;
}

/** `que`: qué hizo esa persona. De un evento se dice de los sorteos y no del evento, que lo arma quien comparte el enlace. */
export function cartel({ nombre, desde }: QuienOrganiza, que: Extract<keyof typeof L, "organizo" | "organiza" | "hizo" | "hicieron"> = "organizo"): HTMLElement {
  const pin = document.createElement("img"), caja = con("div", pin, con("div", con("small", ta(que)), con("b", ta("verificada").replace("{n}", () => nombre)), con("span", ta("desde").replace("{f}", diaEscrito(desde)))));
  Object.assign(pin, { src: prendedor, alt: "", width: 42, height: 42 });
  caja.className = "quien-org";
  return caja;
}
