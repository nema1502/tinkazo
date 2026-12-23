/**
 * Las imágenes del micro (#773): cuáles van, de qué tamaño y cuándo se bajan. Son una hoja por color y una para todos (`HOJA`).
 *
 * Se piden de a una, con la página quieta y con prioridad baja, así nunca le sacan red al juego: el primer color y lo de todos al abrir la
 * herramienta, y los demás recién con la lista cerrada, solo los que esa lista usa. Mientras una no llega, o si no llega nunca, se ve la
 * silueta del micro en su lugar (`siluetaSvg`), del mismo tamaño y con sus ventanillas.
 */
import { HUELLA } from "./huella";
import { ANCHO_MICRO, PINTURAS } from "./medidas";
import { caravanaDe } from "./ruta";

/** El número de un color, `comun` o `placas`. */
export type Hoja = number | "comun" | "placas";

/** Hasta cuántos píxeles de la pantalla se ve bien la hoja chica. En un celular los puntos son tan finos que alcanza con dos por píxel. */
const ALCANZA = 830;
let deLaTele: boolean | null = null;
/** Se decide una vez, por lo que el micro va a medir en la pantalla: así no se baja la misma hoja en dos tamaños. */
export function vaLaGrande(ancho = innerWidth, alto = innerHeight, puntos = devicePixelRatio || 1): boolean {
  const u = alto > ancho ? (ancho * 0.95) / ANCHO_MICRO : Math.min(alto * 0.0068, ancho * 0.0043);
  return u * ANCHO_MICRO * Math.min(2, puntos) > ALCANZA;
}
export const imagenDelMicro = (hoja: Hoja, grande: boolean): string => `/micro/${hoja}${grande ? "-g" : ""}.webp?v=${HUELLA}`;

const pedidas = new Map<Hoja, HTMLImageElement>();
let turno: Promise<void> = Promise.resolve();

/** Pide una hoja, detrás de las que ya se pidieron. Cuando llegó entera aparece en todos los micros que la esperan. */
export function pedirHoja(hoja: Hoja): void {
  if (pedidas.has(hoja)) return;
  const img = new Image();
  pedidas.set(hoja, img);
  turno = turno.then(() => new Promise<void>((sigue) => {
    img.onload = () => {
      // Recién con la imagen lista para pintar: así no aparece de a pedazos.
      void Promise.resolve(img.decode?.()).catch(() => undefined).then(() => {
        mostrar(hoja, img.src);
        sigue();
      });
    };
    // Sin red queda la silueta, y se prueba de nuevo la próxima vez que haga falta.
    img.onerror = () => {
      pedidas.delete(hoja);
      sigue();
    };
    img.fetchPriority = "low";
    img.decoding = "async";
    img.src = imagenDelMicro(hoja, (deLaTele ??= vaLaGrande()));
  }));
}

function mostrar(hoja: Hoja, src: string): void {
  document.documentElement.style.setProperty(`--mi-${hoja}`, `url("${src}")`);
  if (matchMedia("(prefers-reduced-motion: reduce)")?.matches) return;
  for (const m of document.querySelectorAll(`[data-hoja="${hoja}"]`)) if (!m.closest("[data-quieto]")) m.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
}

/** Lo que hace falta para el primer micro. Primero su chapa: con ella sola ya se ve el micro entero. */
export function pedirElPrimero(): void {
  pedirHoja(0);
  pedirHoja("comun");
}
/** Los colores que usa una lista de tantas personas, y ninguno más. */
export function pedirLosDe(personas: number): void {
  pedirElPrimero();
  for (let i = 1; i < Math.min(PINTURAS.length, caravanaDe(personas).micros); i++) pedirHoja(i);
}
