/**
 * Las imágenes del micro (#773): cuáles van, de qué tamaño y cuándo se bajan. Son una hoja por color y una para todos (`HOJA`).
 *
 * Se piden de a una, con la página quieta y con prioridad baja, así nunca le sacan red al juego: el primer color y lo de todos al abrir la
 * herramienta, y los demás mientras se arma la lista, solo los que esa lista usa. Al tocar Sellar o Sortear ya están. Mientras una no llega,
 * o si no llega nunca, se ve la silueta del micro en su lugar (`siluetaSvg`), del mismo tamaño y con sus ventanillas.
 */
import { HUELLA } from "./huella";
import { ANCHO_MICRO, PINTURAS } from "./medidas";
import { caravanaDe } from "./ruta";

/** El número de un color, `comun` o `placas`. */
export type Hoja = number | "comun" | "placas";

/** Hasta cuántos píxeles de la pantalla se ve bien la hoja chica. En un celular los puntos son tan finos que alcanza con dos por píxel. */
const ALCANZA = 920;
/** Lo que una hoja puede demorar a las que siguen. Si llega después, sirve igual. */
export const TURNO_MS = 5_000;

/** La persona pidió cuidar sus datos: baja lo mínimo, siempre lo chico. */
export const cuidaSusDatos = (): boolean => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
/** Por lo que el micro mide ahora en esta pantalla. */
export function vaLaGrande(ancho = innerWidth, alto = innerHeight, puntos = devicePixelRatio || 1): boolean {
  const u = alto > ancho ? (ancho * 0.95) / ANCHO_MICRO : Math.min(alto * 0.0068, ancho * 0.0043);
  return !cuidaSusDatos() && u * ANCHO_MICRO * Math.min(2, puntos) > ALCANZA;
}
export const imagenDelMicro = (hoja: Hoja, grande: boolean): string => `/micro/${hoja}${grande ? "-g" : ""}.webp?v=${HUELLA}`;

interface Pedida {
  readonly img: HTMLImageElement;
  readonly grande: boolean;
}
const pedidas = new Map<Hoja, Pedida>();
/** Las que ya se ven, y si es la grande. */
const puestas = new Map<Hoja, boolean>();
let turno: Promise<void> = Promise.resolve();

/**
 * Pide una hoja, detrás de las que ya se pidieron. Cuando llegó entera aparece en todos los micros que la esperan. Si estaba la chica y ahora
 * la pantalla es grande (la laptop se enchufó a una tele), pide la grande, que toma su lugar recién cuando llegó.
 */
export function pedirHoja(hoja: Hoja): void {
  const grande = vaLaGrande(), habia = pedidas.get(hoja);
  if (habia && (habia.grande || !grande)) return;
  const esta: Pedida = { img: new Image(), grande }, { img } = esta;
  pedidas.set(hoja, esta);
  turno = turno.then(() => new Promise<void>((sigue) => {
    // Mientras hacía la fila, la pantalla creció: va la otra.
    if (pedidas.get(hoja) !== esta) return sigue();
    const reloj = setTimeout(sigue, TURNO_MS), listo = (): void => {
      clearTimeout(reloj);
      sigue();
    };
    img.onload = () => {
      // Recién con la imagen lista para pintar: así no aparece de a pedazos.
      void Promise.resolve(img.decode?.()).catch(() => undefined).then(() => {
        if (!puestas.get(hoja)) mostrar(hoja, esta);
        listo();
      });
    };
    // Sin red queda lo que había, y se prueba de nuevo la próxima vez que haga falta.
    img.onerror = () => {
      if (pedidas.get(hoja) === esta) {
        if (habia) pedidas.set(hoja, habia);
        else pedidas.delete(hoja);
      }
      listo();
    };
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
  if (!primera || matchMedia("(prefers-reduced-motion: reduce)")?.matches) return;
  for (const m of document.querySelectorAll(`[data-hoja="${hoja}"]`)) if (!m.closest("[data-quieto]")) m.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
}

/** Lo que hace falta para el primer micro. Primero su chapa: con ella sola ya se ve el micro entero. Avisa cuando ya no le hace falta la red. */
export function pedirElPrimero(): Promise<void> {
  pedirHoja(0);
  pedirHoja("comun");
  return turno;
}
/** Los colores que usa una lista de tantas personas, y ninguno más. Quien cuida sus datos baja cada uno recién cuando ese micro se va a ver. */
export function pedirLosDe(personas: number, conPlacas = false): void {
  void pedirElPrimero();
  if (cuidaSusDatos()) return;
  if (conPlacas) pedirHoja("placas");
  for (let i = 1; i < Math.min(PINTURAS.length, caravanaDe(personas).micros); i++) pedirHoja(i);
}
