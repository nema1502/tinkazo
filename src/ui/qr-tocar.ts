import { type Lang, getLang, onLangChange } from "../idioma";
import { conSalida, conSusEstilos } from "../carga-con-salida";
import { cargaOpcional } from "../carga-opcional";
import { loQueDice } from "./qr-dicho";

/**
 * Un código que se toca y se abre a pantalla completa, para mostrárselo a alguien o acercarle otro celular (#854). Es una línea en cada
 * lugar que dibuja uno: `seAgranda(img, "comprobar")`. Lo que se abre vive aparte (`qr-grande.ts`) y baja al acercarse.
 *
 * Solo no se abre nunca: hace falta el toque de la persona.
 */

/**
 * Para qué se escanea. De acá salen su nombre para el lector de pantalla y la frase del grande. `pase` es para anotarse con un enlace que
 * vence: dice lo mismo que `anotarse` y no ofrece Mandar, que en su lugar de siempre va con la hora hasta la que sirve. `banco` es una
 * imagen que llega hecha: su `enlace` es la dirección de la imagen, y el grande la muestra tal cual.
 */
export type ParaQueEs = "comprobar" | "seguir" | "lista" | "anotarse" | "pase" | "pagar" | "banco" | "cuenta" | "ejemplo";
export type LoQueDiceElCodigo = Exclude<ParaQueEs, "pase">;
export const comoSeDice = (para: ParaQueEs): LoQueDiceElCodigo => (para === "pase" ? "anotarse" : para);

const NOMBRES: Record<Lang, Record<LoQueDiceElCodigo, string>> = {
  es: {
    comprobar: "Código QR para comprobar el sorteo. Agrandar",
    seguir: "Código QR para seguir el sorteo. Agrandar",
    lista: "Código QR para buscarse en la lista. Agrandar",
    anotarse: "Código QR para anotarse. Agrandar",
    pagar: "Código QR para pagar. Agrandar",
    banco: "Código QR para pagar con tu banco. Agrandar",
    cuenta: "Código QR de tu cuenta. Agrandar",
    ejemplo: "Código QR que abre un sorteo de ejemplo. Agrandar",
  },
  en: {
    comprobar: "QR code to check the draw. Make it bigger",
    seguir: "QR code to follow the draw. Make it bigger",
    lista: "QR code to find your name on the list. Make it bigger",
    anotarse: "QR code to sign up. Make it bigger",
    pagar: "QR code to pay. Make it bigger",
    banco: "QR code to pay with your bank. Make it bigger",
    cuenta: "QR code for your account. Make it bigger",
    ejemplo: "QR code that opens a sample draw. Make it bigger",
  },
};

interface Marcado {
  para: ParaQueEs;
  /** La imagen que lleva el dibujo: el botón mismo, o la de adentro. */
  dibujo: Element;
  enlace: string | undefined;
}
const marcados = new WeakMap<Element, Marcado>();
/** Lo que se anotó de un código, para quien lo agranda: si la página lo vuelve a armar, sigue con el que tomó su lugar. */
export const loMarcado = (e: Element): Marcado | undefined => marcados.get(e);
/** Hay uno agrandado: Escape, o salir de la pantalla completa, lo cierra a él y no a lo que está abajo. */
export const hayUnCodigoEnGrande = (): boolean => document.querySelector("dialog.qr-grande") !== null;

/** La tecla es del grande mientras está abierto. Lo pone él (`qr-grande.ts`). */
type Teclas = (e: KeyboardEvent) => void;
let delGrande: Teclas | null = null;
export const darleElTeclado = (fn: Teclas | null): void => void (delGrande = fn);

/** Si lo que se pidió con un toque todavía se puede abrir. En la herramienta lo pone `juntos/a-tiempo.ts`: en las demás páginas no se sella nada. */
let siguePudiendo: () => () => boolean = () => () => true;
export const cuidarElMomento = (f: typeof siguePudiendo): void => void (siguePudiendo = f);
/** Se tocó Sellar: el grande se cierra (`qr-grande.ts`). */
export const SE_TOCO_SELLAR = "tinkazo:toco-sellar";

/** Baja antes de que haga falta. Si no bajó, el toque la pide otra vez. */
const bajar = (): void => void cargaOpcional(import("./qr-grande"));
let pidiendo = false;

function abrir(e: Element): void {
  const m = marcados.get(e), enlace = m?.enlace ?? (m && loQueDice.get(m.dibujo));
  if (!m || !enlace || pidiendo) return;
  pidiendo = true;
  const listo = (): void => void (pidiendo = false), aTiempo = siguePudiendo();
  void conSalida(conSusEstilos(import("./qr-grande")), (g) => (listo(), aTiempo() && g.abrirEnGrande({ desde: e as HTMLElement, para: m.para, dibujo: m.dibujo, enlace })), listo);
}

/**
 * Deja que `e` se toque para agrandarse. `e` es el dibujo, o un botón que lo tiene adentro. Se puede llamar cada vez que se pinta: la
 * segunda vez solo cambia para qué es. `enlace`: el de un código que no dibujó `qr.ts`.
 */
export function seAgranda(e: HTMLElement | SVGElement | null | undefined, para: ParaQueEs, enlace?: string): void {
  if (!e) return;
  const nuevo = !marcados.has(e);
  marcados.set(e, { para, dibujo: e.matches("img, svg") ? e : (e.querySelector("img") ?? e), enlace });
  const suyo = e instanceof HTMLButtonElement;
  // El de la portada ya lleva su nombre en el diccionario, también en portugués.
  if (!suyo && !e.dataset.iAria) e.setAttribute("aria-label", NOMBRES[getLang()][comoSeDice(para)]);
  e.dataset.qrTocar = para;
  if (!nuevo) return;
  if (!suyo) {
    e.setAttribute("role", "button");
    e.setAttribute("tabindex", "0");
  }
  e.style.cursor = "zoom-in";
  e.addEventListener("click", () => abrir(e));
  // Baja con la página quieta, para que se abra también si después se cae la red. Si no bajó, al acercarse, y si no, con el toque.
  if (typeof requestIdleCallback === "function") requestIdleCallback(bajar);
  else setTimeout(bajar, 2_000);
  for (const cerca of ["pointerenter", "focus"]) e.addEventListener(cerca, bajar, { once: true });
}

if (typeof window !== "undefined") {
  // Está desde que arranca la página, así que oye antes que las pantallas de abajo: con el grande abierto, Escape cierra el grande y no
  // el resultado que está debajo, y la flecha del control remoto no pasa de premio.
  addEventListener("keydown", (e) => {
    if (delGrande) return delGrande(e);
    const b = e.target instanceof Element && !(e.target instanceof HTMLButtonElement) && marcados.has(e.target) ? e.target : null;
    if (!b || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) abrir(b);
  }, true);
  onLangChange((l) => {
    for (const e of document.querySelectorAll("[data-qr-tocar]:not(button):not([data-i-aria])")) e.setAttribute("aria-label", NOMBRES[l][comoSeDice(marcados.get(e)?.para ?? "seguir")]);
  });
}
