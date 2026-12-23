/**
 * Las imágenes de los lugares, de a una y sin apuro: se piden con la página quieta y con prioridad baja, así nunca le sacan red al juego que
 * se está preparando. La que llega queda a mano mientras dura la página. La que falla, o se cuelga, se puede volver a pedir: cada viaje
 * prueba una vez cada una (`index.ts`), así un corte de un momento no deja sin imágenes a los sorteos que siguen.
 */

import { A_LA_VISTA, fotoDe } from "./lugares";
import { LUGARES, type LugarId } from "./ruta";

/** Las que ya están: su dirección, y su imagen para que el navegador no la suelte. */
const estan = new Map<LugarId, readonly [string, HTMLImageElement]>();
const pedidas = new Map<LugarId, Promise<void>>();
/** Con este tiempo sin respuesta se la da por perdida. Si igual llega después, sirve. */
export const PERDIDA_MS = 20_000;

type Red = { saveData?: boolean; effectiveType?: string } | undefined;
const red = (): Red => (navigator as Navigator & { connection?: Red }).connection;
/** Hay que bajar lo mínimo: la persona cuida sus datos, o su red es lenta. */
const vaDespacio = (): boolean => !!red()?.saveData || /^(slow-)?[23]g$/.test(red()?.effectiveType ?? "");

/** Hasta cuántos píxeles de la pantalla por unidad del lugar se ve bien la chica, que tiene cuatro. */
const ALCANZA = 5;
/**
 * La grande, donde la chica se vería borrosa: cuenta lo que mide el lugar (`medir`, en `index.ts`) y lo fina que es la pantalla, hasta dos
 * puntos. Un celular parado muestra pocas unidades a lo ancho, así que casi siempre la pide.
 */
export function vaLaGrande(ancho = innerWidth, alto = innerHeight, puntos = devicePixelRatio || 1): boolean {
  const unidad = alto > ancho ? ancho / 92 : (alto * 0.75) / A_LA_VISTA;
  return !vaDespacio() && unidad * Math.min(2, puntos) > ALCANZA;
}

/** La dirección de la imagen de un lugar, si ya llegó. */
export const fotoLista = (id: LugarId): string | null => estan.get(id)?.[0] ?? null;

const conLaPaginaQuieta = (): Promise<void> => new Promise((sigue) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => sigue(), { timeout: 700 });
  else setTimeout(sigue, 60);
});

async function bajar(id: LugarId): Promise<void> {
  await conLaPaginaQuieta();
  const img = new Image(), src = fotoDe(id, vaLaGrande());
  img.fetchPriority = "low";
  img.src = src;
  let reloj = 0;
  try {
    await Promise.race([img.decode().then(() => void estan.set(id, [src, img])), new Promise((_, falla) => (reloj = window.setTimeout(falla, PERDIDA_MS)))]);
  } catch {
    // No llegó: se sigue con el cielo y las siluetas, y el próximo que la necesite la vuelve a pedir.
    pedidas.delete(id);
  }
  clearTimeout(reloj);
}

/** Trae la imagen de un lugar, ya lista para pintarse. Nunca falla: si no llega, `fotoLista` sigue en nada. */
export function traerFoto(id: LugarId): Promise<void> {
  const pedida = pedidas.get(id) ?? bajar(id);
  pedidas.set(id, pedida);
  return pedida;
}

/**
 * Las adelanta todas, de a una, para que la espera no empiece en siluetas: todavía no se sabe por dónde va a ir el viaje. Recién al abrirse
 * la herramienta, porque quien lee la portada no baja lo que solo usa quien organiza. Con poca red, o cuidando los datos, van solo las del
 * viaje, y con menos movimiento la única que se ve.
 * `basta` dice si ya no hace falta: desde que se sella la red es del juego, y con el viaje en marcha manda su orden. `antes` es lo que se baja primero, también cuidando los datos.
 */
export function adelantarFotos(basta: () => boolean, antes?: () => Promise<void>): void {
  const cuida = vaDespacio() || !!matchMedia("(prefers-reduced-motion: reduce)")?.matches;
  if (cuida && !antes) return;
  const { body } = document, enLaPortada = (): boolean => !!body.dataset.vista && body.dataset.vista !== "app";
  const todas = async (): Promise<void> => {
    if (antes) {
      await conLaPaginaQuieta();
      await antes();
    }
    if (!cuida) for (const id of LUGARES) if (!basta()) await traerFoto(id);
  };
  if (!enLaPortada()) return void todas();
  const mira = new MutationObserver(() => {
    if (enLaPortada()) return;
    mira.disconnect();
    void todas();
  });
  mira.observe(body, { attributeFilter: ["data-vista"] });
}
