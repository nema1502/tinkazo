/**
 * Las imágenes del micro (#773): cuáles van, de qué tamaño y cuándo se bajan. Son una hoja por color y una para todos (`HOJA`).
 *
 * Se piden de a una, con la página quieta y con prioridad baja, así nunca le sacan red al juego: el primer color y lo de todos al abrir la
 * herramienta, y los demás mientras se arma la lista, solo los que esa lista usa. Al tocar Sellar o Sortear ya están. Mientras una no llega,
 * o si no llega nunca, se ve la silueta del micro en su lugar (`siluetaSvg`), del mismo tamaño y con sus ventanillas.
 */
import { HUELLA } from "./huella";
import { ANCHO_MICRO, PINTURAS } from "./medidas";
import { menosMovimiento, vaDespacio } from "./red";
import { caravanaDe } from "./ruta";

/** El número de un color, `comun` o `placas`. */
export type Hoja = number | "comun" | "placas";

/** Hasta cuántos píxeles de la pantalla se ve bien la hoja chica. En un celular los puntos son tan finos que alcanza con dos por píxel. */
const ALCANZA = 920;
/** Lo que una hoja puede demorar a las que siguen. Si llega después, sirve igual. */
export const TURNO_MS = 5_000;
/** Con este tiempo sin respuesta se la da por perdida y se la puede volver a pedir. Antes no: con una red lenta, cortarla sería empezar de nuevo. */
export const PERDIDA_MS = 20_000;
/** Lo que tarda el navegador en soltar una descarga que se cortó. */
const CORTA_MS = 60;

/** Por lo que el micro mide ahora en esta pantalla. Con poca red, o cuidando los datos, siempre la chica. */
export function vaLaGrande(ancho = innerWidth, alto = innerHeight, puntos = devicePixelRatio || 1): boolean {
  const u = alto > ancho ? (ancho * 0.95) / ANCHO_MICRO : Math.min(alto * 0.0068, ancho * 0.0043);
  return !vaDespacio() && u * ANCHO_MICRO * Math.min(2, puntos) > ALCANZA;
}
export const imagenDelMicro = (hoja: Hoja, grande: boolean): string => `/micro/${hoja}${grande ? "-g" : ""}.webp?v=${HUELLA}`;

interface Pedida {
  readonly img: HTMLImageElement;
  readonly grande: boolean;
  /** Tardó tanto que se la da por perdida. Si igual llega antes de volver a pedirla, sirve. */
  perdida: boolean;
}
/** Las que están en camino. */
const pedidas = new Map<Hoja, Pedida>();
/** Las que ya se ven, y si es la grande. */
const puestas = new Map<Hoja, boolean>();
let turno: Promise<void> = Promise.resolve();

/**
 * Pide una hoja, detrás de las que ya se pidieron. Cuando llegó entera aparece en todos los micros que la esperan. Si estaba la chica y ahora
 * la pantalla es grande (la laptop se enchufó a una tele), pide la grande, que toma su lugar recién cuando llegó. La que falló, o la que
 * nunca contestó, se vuelve a pedir la próxima vez que haga falta.
 */
export function pedirHoja(hoja: Hoja): void {
  const grande = vaLaGrande(), va = pedidas.get(hoja), puesta = puestas.get(hoja);
  if (puesta !== undefined && (puesta || !grande)) return;
  if (va && !va.perdida && (va.grande || !grande)) return;
  // A la colgada se la corta, y recién después sale la nueva: con la misma dirección, el navegador seguiría esperando la misma respuesta.
  if (va?.perdida) {
    va.img.onload = va.img.onerror = null;
    va.img.src = "";
    turno = turno.then(() => new Promise((sigue) => setTimeout(sigue, CORTA_MS)));
  }
  const esta: Pedida = { img: new Image(), grande, perdida: false }, { img } = esta;
  pedidas.set(hoja, esta);
  turno = turno.then(() => new Promise<void>((sigue) => {
    // Mientras hacía la fila, la pantalla creció: va la otra.
    if (pedidas.get(hoja) !== esta) return sigue();
    const reloj = setTimeout(sigue, TURNO_MS), tope = setTimeout(() => (esta.perdida = true), PERDIDA_MS), listo = (): void => {
      clearTimeout(reloj);
      clearTimeout(tope);
      if (pedidas.get(hoja) === esta) pedidas.delete(hoja);
      sigue();
    };
    img.onload = () => {
      // Recién con la imagen lista para pintar: así no aparece de a pedazos.
      void Promise.resolve(img.decode?.()).catch(() => undefined).then(() => {
        if (!puestas.get(hoja)) mostrar(hoja, esta);
        listo();
      });
    };
    // Sin red queda lo que se veía.
    img.onerror = listo;
    img.fetchPriority = "low";
    img.decoding = "async";
    img.src = imagenDelMicro(hoja, grande);
  }));
}

function mostrar(hoja: Hoja, { img, grande }: Pedida): void {
  const raiz = document.documentElement.style, primera = !puestas.has(hoja);
  puestas.set(hoja, grande);
  raiz.setProperty(`--mi-${hoja}`, `url("${img.src}")`);
  // El logo de Stellar va en la placa de esa chapa: sin ella no se muestra solo.
  raiz.setProperty(`--mi-ve-${hoja}`, "visible");
  if (!primera || menosMovimiento()) return;
  for (const m of document.querySelectorAll(`[data-hoja="${hoja}"]`)) if (!m.closest("[data-quieto]")) m.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
}

/** Lo que hace falta para el primer micro. Primero su chapa: con ella sola ya se ve el micro entero. Avisa cuando ya no le hace falta la red. */
export function pedirElPrimero(): Promise<void> {
  pedirHoja(0);
  pedirHoja("comun");
  return turno;
}
/**
 * Los colores que usa una lista de tantas personas, y ninguno más. Con poca red, o cuidando los datos, cada uno baja recién cuando ese micro se
 * va a ver. Con menos movimiento también: la cámara no sale del primero.
 */
export function pedirLosDe(personas: number, conPlacas = false): void {
  void pedirElPrimero();
  if (vaDespacio() || menosMovimiento()) return;
  if (conPlacas) pedirHoja("placas");
  for (let i = 1; i < Math.min(PINTURAS.length, caravanaDe(personas).micros); i++) pedirHoja(i);
}
