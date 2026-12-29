/**
 * Las imágenes de los lugares, de a una y sin apuro: se piden con la página quieta y con prioridad baja, así nunca le sacan red al juego que
 * se está preparando. En los celulares que apenas pueden se guardan solo dos por viaje. La que falla, o se cuelga, se puede volver a pedir: cada viaje
 * prueba una vez cada una (`index.ts`), así un corte de un momento no deja sin imágenes a los sorteos que siguen.
 */

import { A_LA_VISTA, esCelular, fotoDe } from "./lugares";
import { justo, menosMovimiento, vaDespacio } from "./red";
import { LUGARES, type LugarId } from "./ruta";

/** Una entrada por lugar y tamaño. Si vence el plazo se puede repetir, pero todavía puede llegar. */
interface Foto {
  img: HTMLImageElement;
  src?: string;
  llega?: Promise<void>;
  fin?: () => void;
}
const chicas = new Map<LugarId, Foto>(), grandes = new Map<LugarId, Foto>();
/** En los celulares que apenas pueden solo hay chicas. Dos esperas pueden compartirlas. */
export function soltarFotos(quedan: LugarId[]): void {
  for (const [id, foto] of chicas) if (!quedan.includes(id)) {
    chicas.delete(id);
    foto.fin?.();
    if (!foto.src) foto.img.src = "";
  }
}
/** Con este tiempo sin respuesta se la da por perdida. Si igual llega después, sirve. */
export const PERDIDA_MS = 20_000;

/**
 * Un celular que apenas puede guarda solo dos fotos chicas. Una compu floja no entra: casi siempre está conectada a un proyector, donde la
 * chica se ve estirada.
 */
export const pocasFotos = (): boolean => justo(2) && esCelular();

/** Hasta cuántos píxeles de la pantalla por unidad del lugar se ve bien la chica, que tiene cuatro. */
const ALCANZA = 5;
/**
 * La grande, donde la chica se vería borrosa: cuenta lo que mide el lugar (`medir`, en `index.ts`) y lo fina que es la pantalla, hasta dos
 * puntos. Un celular parado muestra pocas unidades a lo ancho, así que casi siempre la pide.
 */
export function vaLaGrande(ancho = innerWidth, alto = innerHeight, puntos = devicePixelRatio || 1): boolean {
  const unidad = alto > ancho ? ancho / 92 : (alto * 0.75) / A_LA_VISTA;
  return !pocasFotos() && !vaDespacio() && unidad * Math.min(2, puntos) > ALCANZA;
}

/** La dirección de la imagen de un lugar, si ya llegó. */
export const fotoLista = (id: LugarId): string | null => grandes.get(id)?.src ?? chicas.get(id)?.src ?? null;
/** La dirección de la que hace falta y todavía no está, o nada. */
export function fotoQueFalta(id: LugarId, grande = vaLaGrande()): string | null {
  return grandes.get(id)?.src || (!grande && chicas.get(id)?.src) ? null : fotoDe(id, grande);
}

function conLaPaginaQuieta(sigue: () => void): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(sigue, { timeout: 700 });
  else setTimeout(sigue, 60);
}

/**
 * Trae la imagen de un lugar, ya lista para pintarse. Nunca falla: si no llega, `fotoLista` sigue en nada. Si estaba la chica y hace falta la
 * grande, la chica se sigue viendo hasta que la grande llegó.
 */
export function traerFoto(id: LugarId, grande = vaLaGrande()): Promise<void> {
  const src = fotoQueFalta(id, grande), fotos = grande ? grandes : chicas;
  if (!src) return Promise.resolve();
  const vieja = fotos.get(id), llega = grandes.get(id)?.llega ?? vieja?.llega;
  if (llega) return llega;
  if (vieja) vieja.img.src = "";
  const img = new Image(), foto: Foto = { img };
  const actual = (): boolean => fotos.get(id) === foto;
  fotos.set(id, foto);
  // Al soltarla se quita la entrada. Aunque el navegador termine de abrirla, no puede volver a la lista.
  foto.llega = new Promise<void>((sigue) => {
    let reloj = 0;
    const fin = foto.fin = () => {
      clearTimeout(reloj);
      delete foto.llega;
      delete foto.fin;
      sigue();
    };
    conLaPaginaQuieta(async () => {
      if (!actual()) return fin();
      reloj = window.setTimeout(fin, PERDIDA_MS);
      img.fetchPriority = "low";
      img.src = src;
      try {
        await img.decode();
        foto.src = src;
        if (grande && actual()) chicas.delete(id);
      } catch {
        if (actual()) fotos.delete(id);
      }
      fin();
    });
  });
  return foto.llega;
}

/**
 * Las adelanta todas, de a una, para que la espera no empiece en siluetas: todavía no se sabe por dónde va a ir el viaje. Recién al abrirse
 * la herramienta, porque quien lee la portada no baja lo que solo usa quien organiza. Con poca red, o cuidando los datos, van solo las del
 * viaje, y con menos movimiento la única que se ve. En un celular van las chicas, y el viaje trae las grandes de los lugares por donde pasa.
 * `basta` dice si ya no hace falta: desde que se sella la red es del juego, y con el viaje en marcha manda su orden. `antes` es lo que se baja primero, también cuidando los datos.
 */
export function adelantarFotos(basta: () => boolean, antes?: () => Promise<void>): void {
  conLaPaginaQuieta(async () => {
    await antes?.();
    for (const id of LUGARES) {
      if (basta() || pocasFotos() || vaDespacio() || menosMovimiento()) break;
      await traerFoto(id, vaLaGrande() && !esCelular());
    }
  });
}
