import { app } from "../state";
import { SIGUIENTE_PREMIO } from "./lo-que-sigue";
import { seTocoSellar } from "./logo-a-tiempo";
import { seEstaSellando } from "./sellando";
import { sorteoEnMarcha } from "./sorteo-en-marcha";
import { TAPA_LA_SALA } from "./tapa-la-sala";
import { hayToqueQueEspera } from "./toque-que-espera";

/**
 * Siguiente premio con el control de presentación (issue #714). Los controles inalámbricos para pasar diapositivas mandan la
 * flecha derecha y Avance de página: con esto, quien anima pasa al premio que sigue desde donde está, sin ir hasta la compu.
 *
 * Es la única excepción a que el momento del sorteo no se interrumpe (`docs/ux.md`, principio 9) y es angosta a propósito:
 *
 * - Solo esas dos teclas, sin otra apretada a la vez, y solo la pulsación: la repetición de una tecla que se queda apretada no
 *   cuenta. En la página, solo la flecha derecha (`TECLAS_EN_LA_PAGINA`): Avance de página sigue bajando la página, como
 *   siempre. Las dos valen en el resultado en grande mientras la lista de ganadores entra entera: si desborda y se puede
 *   bajar, Avance de página la baja (`desborda`, `correrLaLista`) y solo queda la flecha derecha.
 * - Solo cuando Siguiente premio, con lugares de este resultado por mostrar, está entero a la vista y se puede tocar: el de la
 *   pantalla grande con el resultado en grande abierto, o el de la página. La barra de lo que sigue no cuenta: si el botón quedó
 *   fuera de la pantalla, la persona está leyendo la página y la tecla es suya.
 * - Nunca durante el show ni durante el anuncio: recién `QUIETO_MS` después de que el cartel quedó quieto, es decir, del último
 *   cambio de lo que tapa la sala, del botón mismo o de la línea que dice cómo va la grabación del sorteo.
 * - Una pulsación es un paso: después de tocar, las teclas esperan a que empiece el show que sigue (o a que el botón cambie con
 *   el resultado nuevo) y otra vez a que el cartel quede quieto. Si el toque no arrancó nada, vuelven a servir `QUIETO_MS` después.
 * - Con un campo de texto enfocado, un control que usa las flechas, una ventana abierta encima o la ayuda abierta, las teclas
 *   hacen lo de siempre.
 *
 * No decide nada: toca el mismo botón que tocaría la persona, así que la lógica de Siguiente premio no se repite.
 */

/** Las teclas que mandan los controles de presentación para avanzar. */
export const TECLAS_DEL_PRESENTADOR = ["ArrowRight", "PageDown"] as const;

/** Las que valen en la página, que se desplaza: Avance de página es para bajarla. */
export const TECLAS_EN_LA_PAGINA = ["ArrowRight"] as const;

/** Cuánto tiene que estar quieto el cartel antes de que las teclas sirvan (ms). */
export const QUIETO_MS = 2_000;

/** Lo que es una ventana encima de la página (lo mismo que mira la guardia del momento). */
const VENTANAS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open], .modal-back';

/** Lo que no es una ventana pero usa las flechas a la vista: la ayuda pasa de tarjeta con ellas (`tutorial.ts`). */
const PANELES_CON_FLECHAS = "#como-panel";

/** Donde la flecha o Avance de página ya quieren decir algo: escribir, elegir, mover. */
const USA_LAS_TECLAS =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="slider"], [role="tablist"], [role="tab"], ' +
  '[role="radiogroup"], [role="radio"], [role="listbox"], [role="option"], [role="menu"], [role="menubar"], [role="menuitem"], [role="grid"], [role="tree"], ' +
  '[role="spinbutton"], [role="combobox"], [role="scrollbar"]';

/** Lo que está mirando la sala: el show (con lo que viene en camino), el resultado en grande, otra capa o la página. */
type Escena = "show" | "grande" | "otra" | "pagina";

/** Las marcas del cuerpo que dicen que el show corre (`marcarShow` en `freeze.ts`) o que el resultado en grande viene en camino. */
const MARCAS_DEL_SHOW = ["data-show", "data-sala-en-camino"];

function escena(): Escena {
  const estadio = document.getElementById("stadium");
  if (estadio?.style.display === "block" || document.querySelector(".espera, .game-card, .cortina")) return "show";
  if (MARCAS_DEL_SHOW.some((m) => document.body.hasAttribute(m))) return "show";
  if (document.querySelector(".sala.pantalla")) return "grande";
  if (document.querySelector(TAPA_LA_SALA)) return "otra";
  return "pagina";
}

/**
 * El momento del sorteo (`docs/ux.md`, principio 9): del toque de Sellar o Sortear a que se cierra el resultado en grande. Se pregunta por
 * el sorteo y no por lo que tapa la página: una capa que quedó colgada sin un sorteo detrás no cuenta, y ahí recargar es la salida.
 */
function enElMomento(): boolean {
  if (seTocoSellar() || hayToqueQueEspera() || seEstaSellando() || sorteoEnMarcha()) return true;
  if (!app.frozen) return false;
  return !app.drawn || MARCAS_DEL_SHOW.some((m) => document.body.hasAttribute(m)) || escena() === "grande";
}

/** Si el elemento se dibuja: está en la página y ni él ni nadie arriba está escondido o apagado. */
function seDibuja(el: Element): boolean {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && (e.hidden || e.inert || e.hasAttribute("inert"))) return false;
    if (e.getAttribute("aria-hidden") === "true") return false;
    const estilo = getComputedStyle(e);
    if (estilo.display === "none" || estilo.visibility === "hidden") return false;
  }
  return true;
}

/** Si el botón está entero dentro de la pantalla (con un píxel de gracia por el redondeo): asomado a medias no cuenta. */
function enLaPantalla(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
}

/**
 * Si el resultado en grande se puede desplazar: la lista de ganadores no entra y hay más para bajar. Un píxel de más por el
 * redondeo no cuenta. Ahí Avance de página es de la persona, que lee la lista (`.pantalla-body`, la pantalla entera o, con la cara nueva del
 * show, la lista de adentro).
 */
function desborda(): boolean {
  for (const el of document.querySelectorAll<HTMLElement>(".sala.pantalla :is(.pantalla-body, .sg-tabla, #winner-cards), .sala.pantalla")) {
    if (el.scrollHeight > el.clientHeight + 1) return true;
  }
  return false;
}

/** Cuánto de lo que se ve de la lista se corre con cada pulsación: queda un renglón de antes a la vista, para no perder el hilo. */
const PASO_DE_LA_LISTA = 0.9;

/**
 * Avance y Retroceso de página corren la lista de ganadores que no entra. El foco está en la pantalla grande, que no se desplaza: el
 * navegador solo no la movía (issue #727). La escena de quien ganó recorre la suya (`show/show.ts`). Con una ventana encima, la tecla
 * es de ella. Devuelve si algo se movió.
 */
function correrLaLista(e: KeyboardEvent): boolean {
  const hacia = e.key === "PageDown" ? 1 : e.key === "PageUp" ? -1 : 0;
  if (!hacia || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return false;
  const grande = document.querySelector<HTMLElement>(".sala.pantalla:not(.sg)");
  if (!grande || escena() !== "grande" || [...document.querySelectorAll(VENTANAS)].some((v) => v !== grande && seDibuja(v))) return false;
  for (const el of [grande.querySelector<HTMLElement>(".pantalla-body"), grande]) {
    if (!el || el.scrollHeight <= el.clientHeight + 1) continue;
    const antes = el.scrollTop;
    el.scrollTop += el.clientHeight * PASO_DE_LA_LISTA * hacia;
    if (el.scrollTop !== antes) return true;
  }
  return false;
}

const prendido = (b: HTMLButtonElement): boolean => !b.disabled && b.getAttribute("aria-disabled") !== "true";

/**
 * El Siguiente premio que las teclas tocarían ahora, sin mirar el reloj: el de la pantalla grande si está abierta, o el de la
 * página. `null` si no hay uno a la vista y prendido, si no quedan lugares de este resultado por mostrar (entonces el botón es
 * Otro sorteo) o si hay una ventana encima.
 */
export function botonDelPresentador(): HTMLButtonElement | null {
  if (typeof document === "undefined") return null;
  const ahora = escena();
  let boton: HTMLButtonElement | null = null;
  let suVentana: Element | null = null;
  if (ahora === "grande") {
    // Con lugares por mostrar, el de la pantalla grande es el principal (`pantalla.ts`, o el de la página si está ahí, `show/show.ts`); sin ellos es Otro sorteo y no lleva la marca.
    suVentana = document.querySelector(".sala.pantalla");
    boton = suVentana?.querySelector<HTMLButtonElement>(`button[data-siguiente].pantalla-sig, ${SIGUIENTE_PREMIO}, #sg-ver-todos`) ?? null;
    if (!boton || !seDibuja(boton) || !enLaPantalla(boton)) return null;
  } else if (ahora === "pagina") {
    // Con lugares por mostrar, Siguiente premio es la acción principal de la página (`showAgain` en `draw.ts`).
    // Con la pantalla del mundo lo dice su tecla, que toca ese mismo botón (`mundo/despues.ts`).
    boton = [...document.querySelectorAll<HTMLButtonElement>(`${SIGUIENTE_PREMIO}, #mundo-sigue[data-sigue]`)].find(seDibuja) ?? null;
    if (!boton || !seDibuja(boton) || !enLaPantalla(boton)) return null;
  } else return null;
  if (!prendido(boton)) return null;
  // Una ventana encima (la del QR para mirar en el celular, la de la cuenta, un aviso): las teclas son de ella.
  for (const v of document.querySelectorAll(VENTANAS)) {
    if (v === suVentana || v.contains(boton) || !seDibuja(v)) continue;
    return null;
  }
  // La ayuda abierta: sus flechas pasan de tarjeta.
  for (const p of document.querySelectorAll(PANELES_CON_FLECHAS)) if (seDibuja(p)) return null;
  return boton;
}

/** Si la tecla es una de las del control, sola y recién apretada. */
function esDelPresentador(e: KeyboardEvent): boolean {
  if (!(TECLAS_DEL_PRESENTADOR as readonly string[]).includes(e.key)) return false;
  return !e.repeat && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.defaultPrevented;
}

/** Si el foco o el destino de la tecla está donde la flecha ya quiere decir algo. */
function usaLasTeclas(e: KeyboardEvent): boolean {
  for (const el of [e.target, document.activeElement]) {
    if (!(el instanceof Element)) continue;
    if (el instanceof HTMLElement && el.isContentEditable) return true;
    if (el.closest(USA_LAS_TECLAS)) return true;
  }
  return false;
}

export interface OpcionesDeLasTeclas {
  /** El reloj, en ms. Las pruebas pasan el suyo. */
  ahora?: () => number;
}

/** La escucha puesta, para que llamar dos veces deje una sola. */
let quitarLaAnterior: (() => void) | null = null;

/**
 * Escucha las teclas del control de presentación en toda la página. Devuelve cómo dejar de escucharlas. Llamarla dos veces deja
 * una sola escucha.
 */
export function escucharTeclasDePresentacion(o: OpcionesDeLasTeclas = {}): () => void {
  quitarLaAnterior?.();
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return () => undefined;
  const reloj = o.ahora ?? (() => performance.now());
  let vista = escena();
  /** Desde cuándo está quieto lo que mira la sala y el botón. */
  let quietoDesde = reloj();
  /**
   * Si la próxima pulsación vale: se apaga al tocar y se vuelve a armar con el show que sigue o con el resultado nuevo. Si el
   * toque no arrancó nada (Siguiente premio no tenía cómo seguir), se vuelve a armar `QUIETO_MS` después: las teclas no quedan
   * muertas en el resultado.
   */
  let armado = true;
  let tocadoEn = Number.NEGATIVE_INFINITY;

  const boton = (): HTMLElement | null => document.getElementById("btn-again-sin");
  const anotar = (registros: MutationRecord[]): void => {
    if (!registros.length) return;
    const b = boton();
    // El botón de la página cambió: el resultado se volvió a pintar (`showAgain`).
    if (b && registros.some((r) => r.target === b || b.contains(r.target))) armado = true;
    lineaDeLaGrabacion();
    const nueva = escena();
    if (nueva !== vista) {
      vista = nueva;
      if (nueva === "show") armado = true;
    }
    quietoDesde = reloj();
  };
  const mo = new MutationObserver(anotar);
  // Lo que tapa la sala se cuelga del cuerpo; el estadio se muestra con su estilo. Sin mirar dentro del cuerpo entero: el show
  // cambia mucho por dentro y esto no tiene que despertarse con cada cuadro.
  mo.observe(document.body, { childList: true, attributes: true, attributeFilter: MARCAS_DEL_SHOW });
  const estadio = document.getElementById("stadium");
  if (estadio) mo.observe(estadio, { attributes: true, attributeFilter: ["style"] });
  const b = boton();
  if (b) mo.observe(b, { attributes: true, childList: true, characterData: true, subtree: true });
  const caja = document.getElementById("winner-box");
  if (caja) mo.observe(caja, { attributes: true, attributeFilter: ["style", "hidden", "class"] });
  // La línea que dice cómo va la grabación se escribe sola, un rato después del resultado: mientras cambia, el cartel no está
  // quieto. La de la pantalla grande se crea con ella: se engancha cuando aparece.
  const lineaDeLaGrabacion = (): void => {
    for (const l of document.querySelectorAll("#grab-estado, .pantalla-grab")) {
      mo.observe(l, { attributes: true, childList: true, characterData: true, subtree: true });
    }
  };
  lineaDeLaGrabacion();

  const alTeclear = (e: KeyboardEvent): void => {
    // El botón de presentar también manda F5 o Mayús + F5: en el momento no recargan. Con un código en grande la tecla llega igual (`qr-grande.ts`).
    if (e.key === "F5" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (enElMomento()) e.preventDefault();
      return;
    }
    if (usaLasTeclas(e)) return;
    if (correrLaLista(e)) return e.preventDefault();
    if (!esDelPresentador(e)) return;
    // Lo que cambió justo antes de la tecla, todavía sin anotar.
    anotar(mo.takeRecords());
    const ahora = escena();
    if (!armado && ahora !== "show" && reloj() - tocadoEn >= QUIETO_MS) armado = true;
    if (!armado || reloj() - quietoDesde < QUIETO_MS) return;
    // En la página, Avance de página es para bajarla: solo la flecha derecha.
    if (ahora === "pagina" && !(TECLAS_EN_LA_PAGINA as readonly string[]).includes(e.key)) return;
    // En el resultado en grande con la lista desbordada, Avance de página también la baja: solo queda la flecha derecha.
    if (ahora === "grande" && e.key === "PageDown" && desborda()) return;
    const objetivo = botonDelPresentador();
    if (!objetivo) return;
    e.preventDefault();
    armado = false;
    tocadoEn = reloj();
    objetivo.click();
    // Lo que el toque cambió en el momento cuenta como cambio, pero no vuelve a armar las teclas: salvo que el botón de la
    // página ya se haya vuelto a pintar (un show que se salteó), esperan al show que sigue.
    const registros = mo.takeRecords();
    vista = escena();
    quietoDesde = reloj();
    const pagina = boton();
    if (pagina && registros.some((r) => r.target === pagina || pagina.contains(r.target))) armado = true;
  };
  addEventListener("keydown", alTeclear);
  const quitar = (): void => {
    removeEventListener("keydown", alTeclear);
    mo.disconnect();
    if (quitarLaAnterior === quitar) quitarLaAnterior = null;
  };
  quitarLaAnterior = quitar;
  return quitar;
}
