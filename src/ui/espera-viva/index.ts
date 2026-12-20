/**
 * La espera antes del juego, animada (#626): lo que usan el botón de la herramienta (`freeze.ts`), la pantalla grande
 * (`espera.ts`), la cortina del show (`draw.ts` y `gamecard.ts`) y el celular de quien mira (`espectador.ts`).
 *
 * Sin una versión elegida (`eleccion.ts`) no cambia nada: `puntosDeEspera` devuelve los tres puntos de siempre, letra
 * por letra, y `pintarEspera` no toca la caja. Con una versión, el texto sigue ahí (es lo que lee el lector de pantalla)
 * y la animación va al lado, con `aria-hidden` y sin una letra adentro: el texto de la caja es el mismo de siempre.
 *
 * Los dibujos y su hoja de estilos viven en `dibujos.ts`, que se baja aparte y solo cuando hay una versión elegida.
 * Hasta que llega, la animación es un lugar vacío que se llena al llegar. Todo se mueve con CSS: nada de intervalos ni
 * `requestAnimationFrame`, así que cuando la espera se cierra y sus nodos se van, no queda nada corriendo.
 */

import { esperaElegida, type VersionDeEspera } from "./eleccion";

export { esperaElegida, type VersionDeEspera } from "./eleccion";

/** Los tres puntos que saltan de la espera de siempre: lo que se ve sin una versión elegida. */
export const PUNTOS_DE_SIEMPRE = `<span class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></span>`;

/** En qué momento de la espera está: Falta un momento, o Ya casi. */
export type FaseDeEspera = "momento" | "casi";

/** Dónde va: dentro del botón, debajo de la frase grande, o en lugar de los tres puntos. */
export type LugarDeEspera = "boton" | "reloj" | "linea";

type Dibujos = typeof import("./dibujos");

let dibujos: Dibujos | null = null;
let cargando: Promise<void> | null = null;

/** Baja los dibujos y su hoja de estilos (una vez) y llena los lugares que quedaron vacíos mientras tanto. */
export function cargarEsperaViva(): Promise<void> {
  if (dibujos) return Promise.resolve();
  cargando ??= import("./dibujos")
    .then((m) => {
      dibujos = m;
      if (typeof document !== "undefined") {
        for (const el of document.querySelectorAll<HTMLElement>(".espera-viva[data-vacia]")) llenar(el);
      }
    })
    .catch(() => {
      // Sin los dibujos queda el texto, que es lo que importa. Se puede volver a probar.
      cargando = null;
    });
  return cargando;
}

/** Corre `hacer` cuando los dibujos ya están (enseguida si ya llegaron). Sin una versión elegida, nunca. */
export function alLlegarLaEspera(hacer: () => void): void {
  if (!esperaElegida()) return;
  if (dibujos) {
    hacer();
    return;
  }
  void cargarEsperaViva().then(() => {
    if (dibujos) hacer();
  });
}

/** Con el movimiento reducido, la animación es un cuadro quieto. */
const quieta = (): boolean => typeof matchMedia === "function" && !!matchMedia("(prefers-reduced-motion: reduce)")?.matches;

function llenar(el: HTMLElement): void {
  if (!dibujos) return;
  const version = el.dataset.version as VersionDeEspera;
  el.innerHTML = dibujos.dibujo(version, (el.dataset.lugar as LugarDeEspera) ?? "linea");
  delete el.dataset.vacia;
}

/** Los atributos de la animación: versión, momento, lugar y si va quieta. */
const atributos = (version: VersionDeEspera, fase: FaseDeEspera, lugar: LugarDeEspera): string =>
  `class="espera-viva" data-version="${version}" data-fase="${fase}" data-lugar="${lugar}"${quieta() ? " data-quieta" : ""} aria-hidden="true"`;

/** La animación como texto de HTML, para los lugares que se arman así (la cortina, la tarjeta del juego, el celular). */
function animacionHtml(version: VersionDeEspera, fase: FaseDeEspera, lugar: LugarDeEspera): string {
  if (!dibujos) {
    void cargarEsperaViva();
    return `<span ${atributos(version, fase, lugar)} data-vacia></span>`;
  }
  return `<span ${atributos(version, fase, lugar)}>${dibujos.dibujo(version, lugar)}</span>`;
}

/**
 * Lo que va debajo de Ya casi mientras llega el número: los tres puntos de siempre o, con una versión elegida, su
 * animación en el remate. La usan la cortina del show, la tarjeta del juego, la pantalla grande y el celular.
 */
export function puntosDeEspera(): string {
  const version = esperaElegida();
  return version ? animacionHtml(version, "casi", "linea") : PUNTOS_DE_SIEMPRE;
}

/** Arma el nodo de la animación. */
function crearAnimacion(version: VersionDeEspera, fase: FaseDeEspera, lugar: LugarDeEspera): HTMLElement {
  const molde = document.createElement("template");
  molde.innerHTML = animacionHtml(version, fase, lugar);
  return molde.content.firstElementChild as HTMLElement;
}

/**
 * Escribe la frase de la espera en `caja` (el botón o la frase grande) con la animación al lado. Devuelve `false` sin
 * una versión elegida y sin animación puesta: entonces no tocó nada y la caja se escribe como siempre.
 *
 * La caja queda con dos hijos: la animación (sin texto) y la frase en un `span`. Así su `textContent` es la frase,
 * como antes. Cuando pasa de Falta un momento a Ya casi, cambia la frase y el momento de la misma animación, que no
 * vuelve a empezar. Si alguien escribió la caja por su cuenta (otro texto, otro idioma), se rearma.
 */
export function pintarEspera(caja: HTMLElement, texto: string, clave: "espMomento" | "cortinaNumero", lugar: "boton" | "reloj"): boolean {
  const version = esperaElegida();
  const puesta = caja.querySelector<HTMLElement>(":scope > .espera-viva");
  if (!version) {
    // Se apagó con la espera a la vista: vuelve a ser solo la frase.
    if (!puesta) return false;
    caja.textContent = texto;
    return true;
  }
  const fase: FaseDeEspera = clave === "cortinaNumero" ? "casi" : "momento";
  const frase = caja.querySelector<HTMLElement>(":scope > .espera-viva-texto");
  if (puesta && frase && caja.childNodes.length === 2 && puesta.dataset.version === version) {
    if (frase.textContent !== texto) frase.textContent = texto;
    if (puesta.dataset.fase !== fase) puesta.dataset.fase = fase;
    return true;
  }
  const anim = crearAnimacion(version, fase, lugar);
  const span = document.createElement("span");
  span.className = "espera-viva-texto";
  span.textContent = texto;
  // En el botón la animación va antes de la frase; en la pantalla grande, debajo.
  if (lugar === "boton") caja.replaceChildren(anim, span);
  else caja.replaceChildren(span, anim);
  return true;
}
