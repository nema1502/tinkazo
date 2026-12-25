/**
 * El paso de un lugar a otro (#853): un solo viaje. El cielo cambia de color de a poco, lo de adelante de un lugar se va detrás de un cerro
 * del camino, y por el otro lado asoma lo del que sigue. La calle y las ruedas van más rápido en ese tramo y vuelven a su paso, así el
 * micro no frena nunca.
 *
 * Los dos lugares están puestos a la vez y sus piezas van intercaladas por capas (`micro.css`): los cielos, lo lejano, lo de adelante, el
 * cerro y la calle. Se mueven solo `translate`, `rotate` y `opacity`, que el navegador hace fuera del hilo de la página, y se suman a lo
 * que cada pieza ya venía haciendo. Un aparato muy justo hace el mismo paso con un fundido, sin que nada cruce la pantalla.
 */
import { vaDespacio } from "./red";

/** Lo que cada lugar tiene de más a cada costado de la pantalla, en unidades del paisaje. Es el mismo número de `micro.css`. */
export const MARGEN = 46;
/** Lo que hay entre un lugar y el otro, y lo que mide el cerro que lo tapa. */
const HUECO = 28, CERRO = 2 * MARGEN + HUECO;
/** Cuántas rayas de la calle se adelantan, y cuántas vueltas dan las ruedas: es la misma distancia, y al terminar todo quedó en su lugar. */
const RAYAS = 12, RAYA = 28, VUELTAS = 6;
/** Arranca y llega de a poco: es la misma curva para todo lo que avanza. */
const AVANZA = "cubic-bezier(.4,0,.52,1)";

/** El cerro con su arboleda, en su maqueta de vinilo: su imagen la saca `scripts/camino-a-imagen.mjs`, con su huella en la dirección. */
export const CAMINO = "/lugares/camino.webp?v=ca186c";
let cerro: HTMLImageElement | null = null;
/** Trae el cerro sin sacarle red al juego. Mientras no llegó, y si no llega, el paso es un fundido. La que falla se vuelve a pedir en el lugar que sigue. */
export function traerElCerro(): void {
  if (cerro || vaDespacio()) return;
  const img = new Image();
  cerro = img;
  img.className = "mi-camino";
  img.fetchPriority = "low";
  img.onerror = () => (cerro = null);
  img.src = CAMINO;
}

/** Mueve algo durante todo el paso, y lo suelta al final. */
export type Mover = (el: Element | null | undefined, cuadros: Keyframe[]) => void;
/**
 * De una punta a la otra entre dos partes del paso, y quieto antes y después. Lo que se mueve en un paso dura el paso entero, con su demora
 * adentro: cada cosa que arranca o termina por su cuenta le cuesta al navegador entre tres y cinco cuadros más, y en cada uno vuelve a
 * calcular todo lo que se está moviendo (#854).
 */
export const entre = (de: Keyframe, a: Keyframe, desde: number, hasta: number, easing = "linear"): Keyframe[] => [de, { ...de, offset: desde, easing }, { ...a, offset: hasta }, a];
/** Aparece o se va entre dos partes del paso. */
export const fundido = (de: number, a: number, desde = 0, hasta = 1, easing?: string): Keyframe[] => entre({ opacity: de }, { opacity: a }, desde, hasta, easing);

export interface Medidas {
  /** El de la pantalla, en píxeles. */
  readonly ancho: number;
  /** Las unidades del micro y del paisaje, en píxeles. */
  readonly u: number;
  readonly e: number;
  /** Sin nada que cruce la pantalla. */
  readonly simple: boolean;
}

/**
 * Pasa de un lugar al otro, los dos ya puestos en la página. Devuelve cómo dejarlo terminado: se llama al final, o antes si cambió el
 * tamaño de la pantalla. Lo del lugar que se va lo saca quien lo puso.
 */
export function pasar(lugares: HTMLElement, viejo: HTMLElement, nuevo: HTMLElement, ruedas: Iterable<Element>, { ancho, u, e, simple }: Medidas, mover: Mover): () => void {
  const corre = (el: Element | null, de: number, a: number): void => mover(el, [de, a].map((x) => ({ translate: `${x}px 0px`, easing: AVANZA })));
  const funde = (el: Element | null, ...como: Parameters<typeof fundido>): void => mover(el, fundido(...como));
  const pieza = (de: HTMLElement, cual: string): Element | null => de.querySelector(`.mi-${cual}`);

  funde(pieza(nuevo, "cielo"), 0, 1, 0.08, 0.92);
  // Lo lejano no cruza la pantalla: el de antes se queda entero hasta que el nuevo está, así entre los dos no se ve un hueco.
  funde(pieza(nuevo, "lejos"), 0, 1, 0.26, 0.64);
  funde(pieza(viejo, "lejos"), 1, 0, 0.5, 0.84);
  funde(pieza(nuevo, "calle"), 0, 1, 0.2, 0.8);
  // Hasta lo mismo que dice `micro.css`.
  funde(pieza(nuevo, "rayas"), 0, 0.75, 0.2, 0.8);
  // El ancho se sabe apenas empieza a bajar: a medio bajar, el cerro no tapa nada.
  const tapa = !simple && cerro?.complete && cerro.naturalWidth ? cerro : null;
  if (!tapa) {
    funde(pieza(nuevo, "cerca"), 0, 1, 0.26, 0.64);
    funde(pieza(viejo, "cerca"), 1, 0, 0.5, 0.84);
  } else {
    const lejos = MARGEN * e, todo = ancho + CERRO * e;
    corre(pieza(viejo, "lejos"), 0, -lejos);
    corre(pieza(nuevo, "lejos"), lejos, 0);
    corre(pieza(viejo, "cerca"), 0, -todo);
    corre(pieza(nuevo, "cerca"), todo, 0);
    lugares.prepend(tapa);
    corre(tapa, 0, -todo);
    for (const l of [viejo, nuevo]) corre(pieza(l, "rayas"), 0, -RAYAS * RAYA * u);
    for (const r of ruedas) mover(r, [{ rotate: "0deg", easing: AVANZA }, { rotate: `${VUELTAS * 360}deg` }]);
  }
  return () => tapa?.remove();
}
