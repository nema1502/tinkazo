import { caraEn, enPantalla, enRonda, esParada, genteDe, puestoDeGanar, puestosEnRonda, renglonesDeMas, suave, type Hora, type P3, type Pant, type Toma } from "../tres/bolillas-3d-mira";
import { VUELVE, enAlto } from "../tres/bolillas-3d-vuelos";
import { RADIO_VIDRIO } from "./bolillas-arte";
import { ladosDe, lugarDelNombre, masTapada, type Lado, type Zona } from "./bolillas-nombres";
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

/**
 * ¿Ese nombre se lee como el de otra persona? Pasa con varios premios: quien ya tuvo su golpe cae justo delante de la canica de alguien que
 * todavía espera el suyo, y el nombre de esa canica le queda encima o a los pies. `cuerpos`, los de quienes ya cayeron, de la cabeza a los pies.
 */
export const pareceDeOtro = (nombre: Zona, cuerpos: readonly { readonly x: number; readonly y: number; readonly alto: number }[], aire: number): boolean =>
  cuerpos.some((q) => {
    // De ancho, el cuerpo con los brazos a los costados. A lo alto, también el renglón que sigue a sus pies: ahí va su propio nombre.
    const medio = 0.3 * q.alto, abajo = q.y + q.alto + aire + (nombre.y1 - nombre.y0) / 2;
    return nombre.x0 < q.x + medio && nombre.x1 > q.x - medio && nombre.y0 < abajo && nombre.y1 > q.y;
  });

/** Dónde va, en la pantalla, el nombre de quien ganó y cayó adelante: a sus pies, arriba del relator. */
export const aSusPies = (p: Pant, premios: number, pies: number, alto: number): number => Math.min(pies + alto * 0.5, p.bottom - renglonesDeMas(p, premios) - alto * 0.6);

/**
 * De qué lado de su dueño va el nombre de cada premio del cuarto en adelante, con todos ya adelante y la cámara quieta: ni en la cara de
 * nadie que gana, ni debajo del cartel (`desde`), ni encima de otro nombre. El que no entra no va: está en el cartel. `mide` es lo que
 * ocupa el nombre de cada lugar.
 */
export function ladosDeVarios(d: Pick<Datos, "ganadores">, final: Toma, p: Pant, desde: number, mide: (lugar: number) => { w: number; h: number }, aire: number): Map<number, Lado> {
  const premios = d.ganadores.length, parada = esParada(p), hasta = p.bottom - renglonesDeMas(p, premios), out = new Map<number, Lado>();
  const todos = d.ganadores.map((_, lugar) => {
    const q = puestoDeGanar(lugar, premios, parada), cabeza = enPantalla(final, p, [q.x, q.y + q.alto, q.z]), pies = enPantalla(final, p, [q.x, q.y, q.z]);
    return { x: cabeza.x, y: (cabeza.y + pies.y) / 2, r: (pies.y - cabeza.y) / 2, pies: pies.y, cara: caraEn(final, p, q), ...mide(lugar) };
  });
  const caras = todos.map((o) => o.cara), puestos: Zona[] = todos.slice(1, 3).map((o) => {
    const y = aSusPies(p, premios, o.pies, o.h);
    return { x0: o.x - o.w / 2, x1: o.x + o.w / 2, y0: y - o.h / 2, y1: y + o.h / 2 };
  });
  const zona = { x0: 4, x1: p.w - 4, y0: desde, y1: hasta }, cs = todos.slice(3);
  ladosDe(cs, zona, aire, puestos, [], caras).forEach((lado, j) => {
    const c = cs[j] as (typeof cs)[number], q = lugarDelNombre(c, lado, aire), caja = { x0: q.x - c.w / 2, x1: q.x + c.w / 2, y0: q.y - c.h / 2, y1: q.y + c.h / 2 };
    if (caja.x0 < zona.x0 || caja.x1 > zona.x1 || caja.y0 < zona.y0 || caja.y1 > zona.y1) return;
    if (masTapada(caja, caras) > TAPA_POCO || puestos.some((o) => caja.x0 < o.x1 && caja.x1 > o.x0 && caja.y0 < o.y1 && caja.y1 > o.y0)) return;
    puestos.push(caja);
    out.set(j + 3, lado);
  });
  return out;
}
