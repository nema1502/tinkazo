/**
 * Animaciones de atención: decoración para que la página avise por dónde
 * empezar y qué se puede tocar. Ninguna decide nada del sorteo —el resultado lo
 * fija el protocolo antes de que exista ninguna de estas clases— y ninguna
 * corre con movimiento reducido: ahí ni se arman sus temporizadores, y el CSS
 * (`styles.css`, bloque "Animaciones de atención") apaga las animaciones.
 *
 * Las piezas:
 * - `iniciarTemblorHero` (en `estilos-atencion-temblor.ts`, que importa solo la
 *   portada: así no viaja a las páginas de lectura ni a la del celular, que
 *   importan este archivo por `pagina.ts`): el botón principal de la portada (y
 *   el par del cierre) tiembla sutilmente tras ~8 s sin interactuar, pocas veces
 *   por página, solo si se ve y nunca en la demo; cualquier interacción corta el
 *   ciclo y lo rearma.
 * - `iniciarDestelloPie`: cada ~4 s un brillo cruza el badge del pie de la
 *   página (el «sello» de la marca), en ~0,8 s, y se apaga solo.
 * - `iniciarHoverVivo`: la captura de la tarjeta bajo el mouse se mueve suave
 *   dentro de su marco (Ken Burns) mientras el hover dura; en pantalla táctil
 *   no hay hover, y no aplica.
 * - `animarEntradaIngreso` / `animarSalidaIngreso`: la ventana de ingreso entra
 *   con fade y el panel sube; al cerrar, sale más corto antes de quitar el
 *   nodo. Las dos clases las conecta `wallet-ui.ts` (al abrir y en `shut`).
 * - `destrabarCtas`: muestra el texto de sesión del botón grande de la portada
 *   recién cuando el JS lo decidió (contra el FOUC de la recarga); la regla que
 *   lo escondía hasta entonces está apagada (ver `styles.css`, interruptor
 *   `data-cta-espera`).
 *
 * El pase, el temblor, el destello y el hover vivo tienen su interruptor en
 * `ATENCION_PRENDIDA`: las cuatro corren desde que se arreglaron. El pase y el
 * temblor (issue 71) y el destello y el hover vivo (issue 70).
 */

/* -------------------------------------------------- los interruptores */

/** Las piezas que se mueven solas, cada una con su interruptor. */
export type PiezaDeAtencion = "pase" | "temblor" | "destello" | "hoverVivo";

/**
 * Qué piezas corren en el sitio. Entraron apagadas el 13 de noviembre de 2026,
 * la víspera del primer evento con sorteos en la red principal, por lo que se
 * vio a tamaño real:
 * - pase (`ui/espera.ts`): en Mostrar en grande, frente a la sala, la tarjeta
 *   elegida se apagaba a la mitad cada vuelta y parecía que el juego cambió
 *   solo. Arreglado (issue 71): ninguna tarjeta se apaga ni se achica, y el
 *   pase da una sola vuelta y espera el próximo toque. Prendido.
 * - temblor (`estilos-atencion-temblor.ts`): volvía cada 8,6 s sin fin, también
 *   en el recuadro del final de la demo y sobre la portada oculta, y una
 *   sacudida se lee como un error. Arreglado (issue 71): `TEMBLOR_VECES` por
 *   página, solo si el botón se ve y la pestaña está adelante, y nunca en la
 *   demo. Prendido.
 * - destello: en el tema claro era una mancha gris sobre el texto del pie, y
 *   corría cada 4 s en todas las páginas, también tapado por el show.
 *   Arreglado (issue 70): el brillo es amarillo de la marca y va detrás de las
 *   letras, y no cruza mientras el body lleva `data-show`. Prendido.
 * - hoverVivo: al crecer la captura, su borde de abajo bajaba y engordaba, en
 *   la portada se comía el aire del marco, y al salir volvía de golpe.
 *   Arreglado (issue 70): el borde lo pone el marco, la captura se recorta a su
 *   caja y el movimiento es una transición, que al salir vuelve suave. Prendido.
 * Si una vuelve a fallar, se apaga aquí y se arregla lo que dice su renglón.
 */
export const ATENCION_PRENDIDA: Readonly<Record<PiezaDeAtencion, boolean>> = {
  pase: true,
  temblor: true,
  destello: true,
  hoverVivo: true,
};

const forzadas: Partial<Record<PiezaDeAtencion, boolean>> = {};

/** Para las pruebas: `true` prende la pieza, `false` la apaga y `null` la devuelve a lo que trae el sitio. */
export function forzarAtencion(pieza: PiezaDeAtencion, valor: boolean | null): void {
  if (valor === null) delete forzadas[pieza];
  else forzadas[pieza] = valor;
}

/** ¿Corre hoy esta pieza? */
export function atencionPrendida(pieza: PiezaDeAtencion): boolean {
  return forzadas[pieza] ?? ATENCION_PRENDIDA[pieza];
}

/** ¿Pide el navegador poco movimiento? Sin `matchMedia` (pruebas sin stub) no anima. También lo mira el temblor de la portada. */
export function movimientoReducido(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** ¿Hay hover de verdad (mouse)? En pantalla táctil el hover vivo no aplica. */
function conHover(): boolean {
  return !(typeof matchMedia === "function") || matchMedia("(hover: hover)").matches;
}

/* -------------------------------------------------- el destello del pie */

/** Cada cuánto vuelve a cruzar el brillo del pie. */
export const DESTELLO_CADA_MS = 4000;
/** Cuánto se ve el brillo cada vez: el cruce dura ~0,8 s; el movimiento lo manda el CSS. */
export const DESTELLO_BRILLO_MS = 800;
/** El badge del pie de todas las páginas, donde hoy vive el sello de la marca. */
export const SELECTOR_PIE = 'footer [data-i="footR"]';

/**
 * ¿Está el show a la vista? `marcarShow` (`ui/freeze.ts`) marca el body mientras
 * corre, y el show tapa el pie: ahí el destello no se ve.
 */
function showALaVista(): boolean {
  return typeof document !== "undefined" && document.body?.hasAttribute("data-show") === true;
}

/**
 * Cada ~4 s un brillo cruza el badge del pie en ~0,8 s y se apaga solo: una
 * clase con temporizador limpio, no un glow permanente. No cruza con el show a
 * la vista, con la pestaña de fondo, con el pie fuera de pantalla ni con
 * movimiento reducido (se mira en cada cruce), y no se arma sin hover, igual
 * que el hover vivo. Devuelve la limpieza.
 */
export function iniciarDestelloPie(selector: string = SELECTOR_PIE, raiz: ParentNode = document): () => void {
  if (!atencionPrendida("destello") || movimientoReducido() || !conHover()) return () => undefined;
  const pendientes = new Set<number>();
  const pies = [...raiz.querySelectorAll<HTMLElement>(selector)];
  // Sin IntersectionObserver (pruebas) se da por visto: lo demás igual frena.
  const vistos = new Set<HTMLElement>(typeof IntersectionObserver === "function" ? [] : pies);
  const ojo =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entradas) => {
          for (const e of entradas) e.isIntersecting ? vistos.add(e.target as HTMLElement) : vistos.delete(e.target as HTMLElement);
        })
      : null;
  for (const el of pies) ojo?.observe(el);
  const cruzar = (): void => {
    if (showALaVista() || document.visibilityState !== "visible" || movimientoReducido()) return;
    for (const el of pies) {
      if (!vistos.has(el)) continue;
      el.classList.add("destello");
      const quitar = window.setTimeout(() => {
        pendientes.delete(quitar);
        el.classList.remove("destello");
      }, DESTELLO_BRILLO_MS);
      pendientes.add(quitar);
    }
  };
  const id = setInterval(cruzar, DESTELLO_CADA_MS);
  return () => {
    clearInterval(id);
    ojo?.disconnect();
    for (const t of pendientes) clearTimeout(t);
    pendientes.clear();
    for (const el of pies) el.classList.remove("destello");
  };
}

/* -------------------------------------------------- el hover vivo */

/**
 * La captura de la tarjeta bajo el mouse crece despacio mientras el hover dura
 * (la clase `hover-vivo` engancha el movimiento del CSS) y al salir vuelve
 * suave. En pantalla táctil no hay hover: no aplica. Devuelve la limpieza.
 */
export function iniciarHoverVivo(selector: string, raiz: ParentNode = document): () => void {
  if (!atencionPrendida("hoverVivo") || movimientoReducido() || !conHover()) return () => undefined;
  const sueltos: { el: HTMLElement; entra: () => void; sale: () => void }[] = [];
  for (const el of raiz.querySelectorAll<HTMLElement>(selector)) {
    const entra = (): void => el.classList.add("hover-vivo");
    const sale = (): void => el.classList.remove("hover-vivo");
    el.addEventListener("pointerenter", entra);
    el.addEventListener("pointerleave", sale);
    sueltos.push({ el, entra, sale });
  }
  return () => {
    for (const { el, entra, sale } of sueltos) {
      el.removeEventListener("pointerenter", entra);
      el.removeEventListener("pointerleave", sale);
      el.classList.remove("hover-vivo");
    }
  };
}

/* ------------------------------------------ la ventana de ingreso */

/** Cuánto tarda en entrar el panel (~220 ms) y en salir (~150 ms): la espera al quitar el nodo; el movimiento lo manda el CSS. */
export const INGRESO_ENTRA_MS = 220;
export const INGRESO_SALE_MS = 150;
const ENTRA = "ingreso-entra";
const SALE = "ingreso-sale";

/**
 * La ventana de ingreso se abre: el fondo hace fade y el panel sube (las
 * animaciones están en `styles.css`, enganchadas a esta clase). El módulo
 * llama esto apenas agrega la capa al documento.
 */
export function animarEntradaIngreso(back: HTMLElement): void {
  if (movimientoReducido()) return;
  back.classList.remove(SALE);
  back.classList.add(ENTRA);
}

/**
 * La ventana de ingreso se cierra: sale más corto y después se quita el nodo.
 * Llámalo en vez de `back.remove()`: la clase prende la salida del CSS y el
 * temporizador limpia la capa; una segunda llamada mientras sale no duplica la
 * espera, y una capa ya quitada se quita sin drama.
 */
export function animarSalidaIngreso(back: HTMLElement): void {
  if (movimientoReducido() || !back.isConnected) {
    back.remove();
    return;
  }
  if (back.classList.contains(SALE)) return;
  back.classList.remove(ENTRA);
  back.classList.add(SALE);
  window.setTimeout(() => back.remove(), INGRESO_SALE_MS);
}

/* -------------------------------------------------- el FOUC de la portada */

/**
 * El texto de sesión del botón grande («Entrar con Google y sortear» / «Ir a
 * sortear») no se ve hasta que el JS lo decidió: sin flash de texto equivocado
 * al recargar. El CSS lo esconde mientras falte esta marca, y `pintarCta` la
 * pone después de pintar el estado de verdad.
 */
export function destrabarCtas(raiz: ParentNode = document): void {
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-cta-entrar]")) el.setAttribute("data-cta-listo", "");
}
