import { t } from "../../i18n";
import { tx } from "./textos";

/** Lo chico que usan todas las piezas del mundo (#773): armar un nodo, moverlo un instante y saber si hay que quedarse quieto. */

/** Un nodo con su clase. Lo que escribió una persona entra siempre como texto. */
export function nodo<K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", texto = ""): HTMLElementTagNameMap[K] {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto) el.textContent = texto;
  return el;
}

/** Los textos de cada pieza, para volver a escribirlos al cambiar de idioma. */
const escritos = new Map<Element, () => void>();

/** Escribe el texto de un nodo (o su nombre para el lector) y lo recuerda para el otro idioma. */
export function decir<E extends HTMLElement>(el: E, clave: string, como: "texto" | "aria" | "sitio" = "texto"): E {
  const poner = (): void => {
    const dice = tx(clave);
    if (como === "texto") el.textContent = dice;
    else if (como === "sitio") el.setAttribute("placeholder", dice);
    else if (el instanceof HTMLButtonElement) nombrar(el, dice);
    else el.setAttribute("aria-label", dice);
  };
  const antes = escritos.get(el);
  escritos.set(el, antes ? (): void => { antes(); poner(); } : poner);
  poner();
  return el;
}

export function volverAEscribir(): void {
  for (const f of escritos.values()) f();
}

export const olvidarLosTextos = (): void => escritos.clear();

/** Un botón, con su dibujo y su id. El nombre se lo pone quien lo usa. */
export function boton(clase: string, ico = "", id = ""): HTMLButtonElement {
  const b = nodo("button", clase);
  b.type = "button";
  if (ico) b.dataset.ico = ico;
  if (id) b.id = id;
  return b;
}

/** El nombre de un botón que va solo con su dibujo: lo oye el lector y sale al pasar el mouse. */
export function nombrar(b: HTMLElement, nombre: string): void {
  b.setAttribute("aria-label", nombre);
  b.title = nombre;
}

/** Una línea que dice lo que pasó, con Deshacer al lado cuando se puede volver. */
export function lineaConVuelta(id: string): { linea: HTMLElement; volver: HTMLButtonElement; avisar: (dice: string, conVuelta?: boolean) => void } {
  const linea = nodo("p", "mu-linea"), texto = nodo("span"), volver = boton("mu-chip", "volver", id);
  linea.setAttribute("role", "status");
  volver.hidden = true;
  linea.append(texto, volver);
  return {
    linea,
    volver,
    avisar(dice, conVuelta = false) {
      texto.textContent = dice;
      volver.hidden = !conVuelta;
      if (conVuelta) volver.textContent = t("standDeshacer");
    },
  };
}

/** Lo que oye el lector sin mover el foco, en la región de siempre. */
export function anunciar(dice: string): void {
  const aviso = document.getElementById("sig-aviso");
  if (aviso) aviso.textContent = dice;
}

/** No vale: un sacudón corto. */
export const sacudir = (el: Element): void => void animar(el, [0, -6, 6, 0].map((x) => ({ transform: `translateX(${x}px)` })), 220);

/** Pone un dibujo del módulo de personas o del de premios. Solo dibujos nuestros: nunca texto que vino de afuera. */
export function dibujar(el: HTMLElement, svg: string): void {
  el.innerHTML = svg;
}

const pide = (q: string): boolean => typeof matchMedia === "function" && matchMedia(q).matches;
/** Se pidió menos movimiento, o la página va sin animaciones. */
export const quieto = (): boolean => pide("(prefers-reduced-motion: reduce)") || document.documentElement.dataset.mov === "apagado";
/** La compu: tu gente va siempre a la vista, a la izquierda. */
export const ANCHA = "(min-width: 1100px)";
export const enLaCompu = (): boolean => pide(ANCHA);
export const conElDedo = (): boolean => pide("(pointer: coarse)");

export const REBOTE = "cubic-bezier(.34, 1.56, .64, 1)";
export const LLEGA = "cubic-bezier(.2, .8, .2, 1)";

/** Mueve algo un instante. Quieto, no se mueve y sigue enseguida. */
export function animar(el: Element | null | undefined, cuadros: Keyframe[], dura: number, mas: KeyframeAnimationOptions = {}): Promise<unknown> {
  if (!el || quieto() || typeof el.animate !== "function") return Promise.resolve();
  return el.animate(cuadros, { duration: dura, easing: LLEGA, fill: "backwards", ...mas }).finished.catch(() => undefined);
}

/** El golpecito de lo que cambió. */
export const pum = (el: Element | null | undefined): void => void animar(el, [{ transform: "none" }, { transform: "scale(1.3)", offset: 0.45 }, { transform: "none" }], 260, { easing: REBOTE });

export const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Azar de adorno, siempre el mismo: cuándo parpadea cada quien. Nunca decide nada del sorteo. */
let semilla = 7;
export const azar = (): number => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
