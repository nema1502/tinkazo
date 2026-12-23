/**
 * Las imágenes de los lugares, de a una y sin apuro: se piden con la página quieta y con prioridad baja, así nunca le sacan red al juego que
 * se está preparando. La que llega queda a mano mientras dura la página. La que falla, o se cuelga, se puede volver a pedir: cada viaje
 * prueba una vez cada una (`index.ts`), así un corte de un momento no deja sin imágenes a los sorteos que siguen.
 */

import { A_LA_VISTA, fotoDe } from "./lugares";
import { vaDespacio } from "./red";
import { LUGARES, type LugarId } from "./ruta";

/** Las que ya están: su dirección, si es la grande, y su imagen para que el navegador no la suelte. */
const estan = new Map<LugarId, { readonly src: string; readonly grande: boolean; readonly img: HTMLImageElement }>();
/** Las que están en camino. */
const pedidas = new Map<LugarId, { readonly grande: boolean; readonly llega: Promise<void> }>();
/** Las que se dieron por perdidas y todavía podrían llegar. */
const colgadas = new Map<string, HTMLImageElement>();
/** Con este tiempo sin respuesta se la da por perdida. Si igual llega después, sirve. */
export const PERDIDA_MS = 20_000;

/** Hasta cuántos píxeles de la pantalla por unidad del lugar se ve bien la chica, que tiene cuatro. */
const ALCANZA = 5;
/** Del lado más corto para abajo, un celular: por adelantado bajan las chicas, que las ocho juntas pesan menos que tres grandes. */
const CELULAR = 600;
/**
 * La grande, donde la chica se vería borrosa: cuenta lo que mide el lugar (`medir`, en `index.ts`) y lo fina que es la pantalla, hasta dos
 * puntos. Un celular parado muestra pocas unidades a lo ancho, así que casi siempre la pide.
 */
export function vaLaGrande(ancho = innerWidth, alto = innerHeight, puntos = devicePixelRatio || 1): boolean {
  const unidad = alto > ancho ? ancho / 92 : (alto * 0.75) / A_LA_VISTA;
  return !vaDespacio() && unidad * Math.min(2, puntos) > ALCANZA;
}

/** La dirección de la imagen de un lugar, si ya llegó. */
export const fotoLista = (id: LugarId): string | null => estan.get(id)?.src ?? null;
/** Si la que llegó es la que va en esta pantalla: la chica no alcanza cuando la ventana pasó a una tele. */
const alcanza = (id: LugarId, grande: boolean): boolean => !!estan.get(id) && (estan.get(id)?.grande || !grande);
/** La dirección de la que hace falta y todavía no está, o nada. */
export function fotoQueFalta(id: LugarId): string | null {
  const grande = vaLaGrande();
  return alcanza(id, grande) ? null : fotoDe(id, grande);
}

const conLaPaginaQuieta = (): Promise<void> => new Promise((sigue) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => sigue(), { timeout: 700 });
  else setTimeout(sigue, 60);
});

async function bajar(id: LugarId, grande: boolean): Promise<void> {
  const src = fotoDe(id, grande), vieja = colgadas.get(src);
  // A la colgada se la corta, y recién después sale la nueva: con la misma dirección, el navegador seguiría esperando la misma respuesta.
  if (vieja) vieja.src = "";
  colgadas.delete(src);
  await conLaPaginaQuieta();
  const img = new Image();
  img.fetchPriority = "low";
  img.src = src;
  const entra = async (): Promise<void> => {
    await img.decode();
    colgadas.delete(src);
    if (!estan.get(id)?.grande) estan.set(id, { src, grande, img });
  };
  let reloj = 0;
  const seCuelga = new Promise<void>((sigue) => (reloj = window.setTimeout(() => {
    colgadas.set(src, img);
    sigue();
  }, PERDIDA_MS)));
  // Si no llega se sigue con lo que se veía, y la próxima vez que haga falta se vuelve a pedir.
  await Promise.race([entra(), seCuelga]).catch(() => undefined);
  clearTimeout(reloj);
}

/**
 * Trae la imagen de un lugar, ya lista para pintarse. Nunca falla: si no llega, `fotoLista` sigue en nada. Si estaba la chica y hace falta la
 * grande, la chica se sigue viendo hasta que la grande llegó.
 */
export function traerFoto(id: LugarId, grande = vaLaGrande()): Promise<void> {
  const va = pedidas.get(id);
  if (alcanza(id, grande)) return Promise.resolve();
  if (va && (va.grande || !grande)) return va.llega;
  const esta = { grande, llega: bajar(id, grande).then(() => void (pedidas.get(id) === esta && pedidas.delete(id))) };
  pedidas.set(id, esta);
  return esta.llega;
}

/**
 * Las adelanta todas, de a una, para que la espera no empiece en siluetas: todavía no se sabe por dónde va a ir el viaje. Recién al abrirse
 * la herramienta, porque quien lee la portada no baja lo que solo usa quien organiza. Con poca red, o cuidando los datos, van solo las del
 * viaje, y con menos movimiento la única que se ve. En un celular van las chicas, y el viaje trae las grandes de los lugares por donde pasa.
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
    if (!cuida) for (const id of LUGARES) if (!basta()) await traerFoto(id, vaLaGrande() && Math.min(innerWidth, innerHeight) >= CELULAR);
  };
  if (!enLaPortada()) return void todas();
  const mira = new MutationObserver(() => {
    if (enLaPortada()) return;
    mira.disconnect();
    void todas();
  });
  mira.observe(body, { attributeFilter: ["data-vista"] });
}
