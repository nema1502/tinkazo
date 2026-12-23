import { caraEn, enPantalla, enRonda, esParada, genteDe, puestosEnRonda, suave, type Hora, type P3, type Pant, type Toma } from "../tres/bolillas-3d-mira";
import { VUELVE, enAlto } from "../tres/bolillas-3d-vuelos";
import { RADIO_VIDRIO } from "./bolillas-arte";
import { masTapada, type Zona } from "./bolillas-nombres";
import { NOMBRE_SALIDA, type Datos } from "./bolillas-plan";

/**
 * Los nombres de Bolillas sobre lo que ve la cámara del Salar, para que ninguno le caiga en la cara a nadie. Puro: la misma hora, el
 * mismo lugar.
 */

/** Las caras de la gente, en píxeles, con esa toma: la de cada uno sentado y de pie, que es unos pasos más adelante. */
export const carasDe = (d: Pick<Datos, "n" | "canicas" | "oleadas">, toma: Toma, p: Pant): Zona[] =>
  genteDe(d, esParada(p)).flatMap((q) => [
    caraEn(toma, p, { ...q, y: q.y + 0.03 * q.alto }),
    caraEn(toma, p, { ...q, x: q.x + 0.2 * q.alto * Math.sin(q.giro), z: q.z + 0.2 * q.alto * Math.cos(q.giro) }),
  ]);

/** Cuánto de una cara puede tapar un nombre: el borde del pelo, no la cara. */
export const TAPA_POCO = 0.08;

/**
 * El nombre de la que sale. Mientras cruza la tiza va con ella. Después espera a su dueño: arriba de la canica que levanta, y si ahí
 * atrás hay alguien, a los pies de la ronda, justo delante de él. Entre un lugar y el otro se apaga y se prende: por el camino pasaría
 * por encima de los demás. `ya` es donde está la canica en este cuadro.
 */
export function nombreDeLaQueSale(d: Datos, mira: (h: Hora) => Toma, p: Pant, slot: number, t: number, ya: { x: number; y: number }, o: { w: number; h: number; aire: number }): { x: number; y: number; alfa: number } {
  const parada = esParada(p), quienes = enRonda(d), q = puestosEnRonda(quienes.length, parada)[quienes.indexOf(d.canicas[slot] as number)];
  const tiro = d.tiros.find((x) => x.slot === slot);
  if (!q || !tiro) return { ...ya, alfa: 1 };
  const cruza = tiro.t + tiro.salida.vuelo, caja = (x: number, y: number): Zona => ({ x0: x - o.w / 2, x1: x + o.w / 2, y0: y - o.h / 2, y1: y + o.h / 2 });
  const adentro = (x: number): number => Math.min(p.w - 4 - o.w / 2, Math.max(4 + o.w / 2, x));
  const arriba = (toma: Toma, de: P3): { x: number; y: number } => {
    const s = enPantalla(toma, p, de), r = (RADIO_VIDRIO * p.h) / 2 / Math.tan(toma.fov / 2) / Math.max(0.1, s.fondo);
    return { x: adentro(s.x), y: s.y - r - o.aire - o.h / 2 };
  };
  const u = (t - cruza) / VUELVE;
  const libre = (en: number, de: P3): boolean => {
    const toma = mira({ t: en, tr: 0 }), a = arriba(toma, de);
    return a.y - o.h / 2 > p.top && masTapada(caja(a.x, a.y), carasDe(d, toma, p)) <= TAPA_POCO;
  };
  const toma = mira({ t, tr: 0 });
  // Sobre la tiza: arriba de la canica, o abajo si arriba hay una cara.
  if (u < 0.5) {
    const de: P3 = [tiro.salida.tiza.x, RADIO_VIDRIO, tiro.salida.tiza.y], a = arriba(toma, de), s = enPantalla(toma, p, de);
    return { x: a.x, y: libre(cruza, de) ? a.y : 2 * s.y - a.y, alfa: 1 - suave((u - 0.1) / 0.4) };
  }
  const alfa = suave((u - 0.5) / 0.4), mano = enAlto(q);
  if (libre(cruza + VUELVE, mano) && libre(cruza + NOMBRE_SALIDA, mano)) return { ...arriba(toma, mano), alfa };
  // En filas, los pies de la primera: los de él los tapa quien tiene delante.
  const pies: P3 = parada ? [q.x, 0, -Math.sqrt(Math.max(0.2, 1.24 ** 2 - q.x ** 2))] : [q.x, 0, q.z], s = enPantalla(toma, p, pies);
  return { x: adentro(s.x), y: s.y + o.aire + o.h / 2, alfa };
}
