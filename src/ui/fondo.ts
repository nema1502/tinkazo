/**
 * Tocar el fondo cierra la ventana, y el segundo clic de un doble clic no (#793).
 *
 * Quien hace doble clic en todo tocaba Entrar, la ventana se abría con el primer clic y el segundo caía en el fondo: la veía aparecer
 * y desaparecer. Todas las ventanas que se cierran tocando el fondo usan esta función.
 *
 * El segundo clic se reconoce de dos formas, porque cada navegador cuenta los clics a su manera:
 * - el propio clic lo dice (`detail` de 2 o más);
 * - llega con la mano (`detail` de 1) apenas se abrió la ventana. Firefox y Safari vuelven a contar desde uno cuando el clic cae en
 *   otra cosa. Se mira la hora del toque y no la de su aviso: con la compu ocupada en pintar la ventana, el aviso llega después. Un
 *   doble clic cae dos veces en el mismo lugar: un toque en otra parte es a propósito y cierra en el acto.
 *
 * Un toque que empezó adentro (elegir un texto con el mouse y soltar afuera), o que empezó afuera y terminó adentro, tampoco cierra.
 */

/** Cuánto después de abrirse un clic todavía puede ser el segundo del que la abrió. Un doble clic lento dura medio segundo. */
export const MARGEN_DEL_DOBLE_CLIC_MS = 700;

/** Hasta dónde se corre la mano entre los dos clics de un doble clic, en píxeles. Los sistemas cuentan unos pocos. */
const CERCA_PX = 30;

/** Dónde empezó el último toque en la página: al abrirse una ventana, el que la abrió. */
let ultimo: { x: number; y: number } | null = null;
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("pointerdown", (e) => void (ultimo = { x: e.clientX, y: e.clientY }), { capture: true, passive: true });
}

export interface OpcionesDelFondo {
  /** Si el toque cayó en el fondo. Sin decirlo, cuando el toque es en `ventana` misma y no en algo de adentro. */
  esFondo?: (e: MouseEvent) => boolean;
  /** Cierra solo si el toque empezó en el fondo: un clic sin toque (el de un programa) no cierra. Para la que tiene trabajo sin guardar. */
  soloConToque?: boolean;
  /** El reloj de la página, el mismo de `timeStamp`. Solo lo cambian las pruebas. */
  reloj?: () => number;
}

/** El fondo de un `<dialog>` es lo que queda fuera de su panel: un toque en su borde también cae en el propio `<dialog>`. */
export const fueraDelPanel =
  (panel: HTMLElement) =>
  (e: MouseEvent): boolean => {
    if (e.target !== panel) return false;
    const r = panel.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

/**
 * Pone la escucha en `ventana`. Se llama al abrirla. Una ventana que se arma una vez y se vuelve a mostrar llama a lo que devuelve
 * cada vez que se abre.
 */
export function cerrarAlTocarElFondo(ventana: HTMLElement, cerrar: () => void, o: OpcionesDelFondo = {}): () => void {
  const reloj = o.reloj ?? (() => performance.now());
  const esFondo = o.esFondo ?? ((e: MouseEvent) => e.target === ventana);
  let abierta = reloj();
  let desde = ultimo;
  let empezo: EventTarget | null = null;
  let termino: EventTarget | null = null;
  ventana.addEventListener("pointerdown", (e) => {
    empezo = e.target;
    termino = null;
  });
  // Un toque que el navegador se lleva para desplazar no termina en un clic: no cuenta para el que sigue.
  ventana.addEventListener("pointercancel", () => void (empezo = termino = null));
  // De un arrastre que termina adentro, el clic llega como si fuera del fondo.
  ventana.addEventListener("pointerup", (e) => void (termino = e.target), true);
  /** En otra parte que el toque que la abrió. Sin saber dónde fue, no. */
  const enOtraParte = (e: MouseEvent): boolean => desde !== null && Math.hypot(e.clientX - desde.x, e.clientY - desde.y) > CERCA_PX;
  ventana.addEventListener("click", (e) => {
    const deAdentro = [empezo, termino].some((donde) => donde !== null && donde !== ventana);
    const sinToque = empezo === null;
    empezo = termino = null;
    if (!esFondo(e) || deAdentro || e.detail > 1 || (sinToque && o.soloConToque)) return;
    if (e.detail === 1 && !enOtraParte(e) && Math.min(e.timeStamp, reloj()) - abierta < MARGEN_DEL_DOBLE_CLIC_MS) return;
    cerrar();
  });
  return () => {
    abierta = reloj();
    desde = ultimo;
    empezo = termino = null;
  };
}

/**
 * Lo mismo para los botones de una ventana que se abre debajo del dedo: el segundo toque de un doble toque no aprieta el que quedó
 * ahí. Se llama al abrirla, y a lo que devuelve cuando los botones cambian con un toque.
 */
export function frenarElSegundoToque(botones: HTMLElement): () => void {
  let abierta = performance.now();
  let desde = ultimo;
  botones.addEventListener("click", (e) => {
    const cerca = desde === null || Math.hypot(e.clientX - desde.x, e.clientY - desde.y) <= CERCA_PX;
    const recien = Math.min(e.timeStamp, performance.now()) - abierta < MARGEN_DEL_DOBLE_CLIC_MS;
    if (e.detail < 2 && !(e.detail === 1 && cerca && recien)) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  return () => {
    abierta = performance.now();
    desde = ultimo;
  };
}
