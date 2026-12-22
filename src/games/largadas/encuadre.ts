import type { Zona } from "./tipos";

/**
 * La cámara fija de una largada: se busca una sola vez, con el primer cuadro, para que las figuras llenen la parte libre de la
 * carta, y después no se mueve. Puro: cada largada dice cómo dibuja con una mira y qué caja ocupan sus figuras.
 */

/** El acercamiento (`zoom`, 1: un píxel del dibujo es uno de la carta) y cuánto se corre, en píxeles del dibujo. */
export interface Mira {
  zoom: number;
  x: number;
  y: number;
}

/** La caja que ocupan las figuras en la pantalla, o null si no se ve ninguna. */
export function union(cajas: readonly (Zona | null)[]): Zona | null {
  let u: Zona | null = null;
  for (const c of cajas) {
    if (!c) continue;
    u = u ? { x0: Math.min(u.x0, c.x0), y0: Math.min(u.y0, c.y0), x1: Math.max(u.x1, c.x1), y1: Math.max(u.y1, c.y1) } : { ...c };
  }
  return u;
}

/**
 * Acerca y centra hasta que la caja de las figuras entra justo en la zona. Con perspectiva la cuenta no es exacta de una vez:
 * unas pocas vueltas la cierran. `medir` dibuja con esa mira y devuelve la caja que ocuparon las figuras.
 */
export function encuadrar(inicial: Mira, zona: Zona, medir: (m: Mira) => Zona | null, vueltas = 7): Mira {
  let m = inicial;
  const zw = Math.max(1, zona.x1 - zona.x0), zh = Math.max(1, zona.y1 - zona.y0);
  for (let i = 0; i < vueltas; i++) {
    const c = medir(m);
    if (!c) return m;
    const k = Math.min(3, Math.max(0.3, Math.min(zw / Math.max(1, c.x1 - c.x0), zh / Math.max(1, c.y1 - c.y0))));
    const dx = ((c.x0 + c.x1) / 2 - (zona.x0 + zona.x1) / 2) / m.zoom;
    const dy = ((c.y0 + c.y1) / 2 - (zona.y0 + zona.y1) / 2) / m.zoom;
    if (Math.abs(k - 1) < 0.01 && Math.abs(dx * m.zoom) < 1 && Math.abs(dy * m.zoom) < 1) return m;
    // El corrimiento se mide desde el centro de la pantalla: al acercar, lo que estaba corrido se corre más.
    m = { zoom: m.zoom * k, x: m.x + dx, y: m.y + dy };
  }
  return m;
}

/** Guarda la mira de una caja y la vuelve a buscar solo si cambia el tamaño o la zona. */
export function camaraFija(inicial: Mira, medir: (m: Mira, w: number, h: number) => Zona | null): (w: number, h: number, zona: Zona) => Mira {
  let clave = "";
  let mira = inicial;
  return (w, h, zona) => {
    const nueva = [w, h, zona.x0, zona.y0, zona.x1, zona.y1].map(Math.round).join("|");
    if (nueva !== clave) {
      clave = nueva;
      mira = encuadrar(inicial, zona, (m) => medir(m, w, h));
    }
    return mira;
  };
}
