import { conLargo } from "../../dom";
import { sinGrabar } from "../../ensayo-modo";
import { t } from "../../i18n";
import { app } from "../../state";
import { tx } from "./textos";

/** Lo chico que usan todas las piezas del mundo (#773): armar un nodo, moverlo un instante y saber si hay que quedarse quieto. */

/** Un nodo con su clase. Lo que escribió una persona entra siempre como texto. */
export function nodo<K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", texto = ""): HTMLElementTagNameMap[K] {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto) el.textContent = texto;
  return el;
}

/** Lo que ocupa el renglón más largo si el texto entero va en dos, en letras: una mayúscula ocupa un cuarto más. */
function letrasEnDosRenglones(dice: string): number {
  const palabras = dice.trim().split(/\s+/), ancho = (p: string[]): number => p.join(" ").length + (p.join("").match(/\p{Lu}/gu)?.length ?? 0) / 4;
  return Math.min(...palabras.map((_, i) => Math.max(ancho(palabras.slice(0, i)), ancho(palabras.slice(i)))));
}

/**
 * Un premio en un cartel angosto: ahí uno largo se corta, y los que solo cambian al final («por 100 Bs» y «por 50 Bs») se leían todos
 * iguales. Va cómo empieza y, aparte y enteras, sus últimas palabras: lo que se corta es el medio. El lector oye el nombre del botón, con el
 * premio entero. `--renglon` y `data-entero`: para donde la hoja le da el lugar de leerse entero en dos renglones.
 */
export function enDosPartes(clase: string, premio: string, angosto = true): HTMLElement {
  const caja = partido(clase, premio, angosto);
  caja.style.setProperty("--renglon", String(letrasEnDosRenglones(premio)));
  return caja;
}

function partido(clase: string, premio: string, angosto: boolean): HTMLElement {
  const [, final] = (angosto && premio.length > 24 && /\s(\S.{0,11})$/.exec(premio)) || [];
  if (!final) return conLargo(nodo("span", clase, premio));
  // Los puntos van en el texto: los que ponía la hoja se salían del cartel y corrían el renglón.
  const empieza = premio.slice(0, -final.length).trim(), caja = nodo("span", `${clase} mu-partido`);
  caja.dataset.entero = premio;
  caja.append(nodo("span", "", empieza.length > 20 ? `${empieza.slice(0, 21).replace(/\s+\S*$/, "")}…` : empieza), " ", nodo("span", "", final));
  return conLargo(caja);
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

/** Un cuadro para tocar, con su dibujo y su palabra. Sin dibujo, uno chico. */
export function unCuadro(id: string, ico: string, alTocar: () => void, dice = ""): HTMLButtonElement {
  const b = boton(ico ? "mu-azulejo" : "", ico, id);
  b.append(nodo("b", "", dice));
  b.addEventListener("click", alTocar);
  return b;
}

/** Los enlaces del pie de la página, copiados: en el mundo el pie no se ve. */
export const delPie = (...claves: string[]): Node[] => claves.flatMap((k) => document.querySelector(`footer [data-i="${k}"]`)?.cloneNode(true) ?? []);

/** Un campo donde se escribe algo para sumar: lo que dice vacío, y su nombre para el lector. */
export function campoDe(id: string, sitio: string, aria = sitio): HTMLInputElement {
  const c = nodo("input");
  c.id = id;
  c.autocomplete = "off";
  c.setAttribute("enterkeyhint", "done");
  return decir(decir(c, sitio, "sitio"), aria, "aria");
}

/** El nombre de un botón que va solo con su dibujo: lo oye el lector y sale al pasar el mouse. */
export function nombrar(b: HTMLElement, nombre: string): void {
  b.setAttribute("aria-label", nombre);
  b.title = nombre;
}

/**
 * La imagen de un juego en los dos temas. La del tema que no se ve no se baja. `de`: su dirección con el final de cada tema. `ya`: el tema
 * que se está viendo, si esa imagen es lo primero que se ve: baja antes que todo lo demás, sin esperar a que el navegador mida la página.
 */
export const enLosDosTemas = (de: (tema: string) => string, ya?: string): HTMLImageElement[] =>
  ["", "-light"].map((tema) => {
    const img = nodo("img", tema ? "mu-cla" : "mu-osc");
    img.alt = "";
    if (tema === ya) img.fetchPriority = "high";
    else img.loading = "lazy";
    img.decoding = "async";
    // Con el mouse se desliza el mundo, no se arrastra la imagen.
    img.draggable = false;
    img.src = de(tema);
    return img;
  });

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
      // Solo si cambió: el lugar mira lo que pasa acá, y sin esto se volvía a pintar sin parar.
      if (texto.textContent !== dice) texto.textContent = dice;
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

/** Lo que se recuerda en la pestaña, o nada. En el ensayo y sin almacenamiento dura lo que la pantalla. */
export function recordado(clave: string): string {
  try {
    return sinGrabar() ? "" : (sessionStorage.getItem(clave) ?? "");
  } catch {
    return "";
  }
}
export function recordar(clave: string, dice: string): void {
  try {
    if (dice && !sinGrabar()) sessionStorage.setItem(clave, dice);
    else sessionStorage.removeItem(clave);
  } catch {
    /* sin almacenamiento no se recuerda */
  }
}

/**
 * Lo que quedó escrito sin sumar no se pierde al ir a Mis sorteos ni al entrar con la cuenta, que se llevan el campo: se repone acá y
 * se guarda con lo que devuelve. Sellado, el que sigue es otro sorteo.
 */
export function reponerLoEscrito(campo: HTMLInputElement): (vale?: boolean) => void {
  const clave = `tinkazo.${campo.id}`;
  campo.value = recordado(clave);
  return (vale = true) => recordar(clave, vale && !app.frozen && campo.value.trim() ? campo.value : "");
}

/** Corre `f` cuando la página se va, y cuando queda atrás: el celular la puede cerrar ahí sin avisar. */
export function alIrse(f: () => void, en: AddEventListenerOptions): void {
  addEventListener("pagehide", f, en);
  document.addEventListener("visibilitychange", () => { if (document.hidden) f(); }, en);
}

export const pide = (q: string): boolean => typeof matchMedia === "function" && matchMedia(q).matches;
/** Se pidió menos movimiento, o la página va sin animaciones. */
export const quieto = (): boolean => pide("(prefers-reduced-motion: reduce)") || document.documentElement.dataset.mov === "apagado";
/** La compu: tu gente va siempre a la vista, a la izquierda. */
export const ANCHA = "(min-width: 1100px)";
export const enLaCompu = (): boolean => pide(ANCHA);
/** El modo stand (`../stand.ts`): el mismo lugar, con su QR (`stand.ts`). */
export const enElStand = (): boolean => document.body.dataset.stand === "1";
export const conElDedo = (): boolean => pide("(pointer: coarse)");
/** La pantalla es más alta que ancha: un celular o una tablet parados. */
export const parada = (): boolean => pide("(orientation: portrait)");
/** Un celular o una tableta de pantalla fina. Parada, la misma cuenta que hace la portada para su foto (`FINA`, `src/sitio/piezas.ts`). */
export const pantallaFina = (): boolean => pide("(max-width: 1100px) and (min-resolution: 1.5dppx)");
/** Una compu o una tableta: también como la portada (`GRANDE`). */
export const monitorGrande = (): boolean => pide("(min-width: 761px)");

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
