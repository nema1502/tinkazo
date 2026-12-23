import type { Container } from "pixi.js";
import { unir, type Caja } from "../pixi/encuadre";
import type { OpcionesDespeje } from "../pixi/stage";
import { brincoEn } from "./llama-marcha";

/**
 * El cierre de la carrera con el del estadio (`despejarGanador`, como la piñata, el teleférico, el sapo y la ruleta). Medido con
 * `scripts/audit-ganador-altura.mjs` en el celular (2D, nombres cortos y largos): parada, la cabeza de la ganadora quedaba debajo
 * del cartel, y con nombres largos su cuerpo se salía 2 px por el costado antes del cartel; acostada, a menos de 4 px del cartel
 * cuando entra. La cámara de la carrera sigue igual: desde la corona, con el cartel ya puesto en el cuadro (`trasCorona`), el
 * estadio corre la escena lo justo para dejar a la ganadora entre el cartel y el relator, y solo achica si no cabe.
 */

/** La ganadora como la ve el cierre: su cuerpo, su ficha (que se vea o no) y si la ficha se ve. */
export interface Ganadora {
  raiz: { visible: boolean };
  llama: { root: Container };
  etiqueta: { raiz: Container };
}

/** La ficha se ve si no está apagada y le queda algo de transparencia: apagada del todo no nombra a nadie. */
export function fichaALaVista(ficha: { visible: boolean; alpha: number }): boolean {
  return ficha.visible && ficha.alpha > 0;
}

/**
 * Lo que se ve de la ganadora para despejarla: su cuerpo y su ficha. Null antes de la corona, con el 3D o si no está a la vista. La
 * ficha va siempre (se vea o no) para que quien despeja sepa a qué está atado el nombre: `nombreEnFicha` dice si ella lo lleva ahora.
 */
export function elementosDelCierre(o: {
  t: number;
  tCrown: number;
  con3D: boolean;
  ganadora: Ganadora | undefined;
}): { cuerpo: Container; ficha: Container; nombreEnFicha: boolean } | null {
  const g = o.ganadora;
  if (o.con3D || o.t < o.tCrown || !g?.raiz.visible) return null;
  return { cuerpo: g.llama.root, ficha: g.etiqueta.raiz, nombreEnFicha: fichaALaVista(g.etiqueta.raiz) };
}

/** La caja de esos elementos en la pantalla, con la cámara ya aplicada: lo que pide el estadio. */
export function cajaVisible(elementos: readonly Container[]): Caja {
  return unir(elementos.map((e) => {
    const b = e.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }));
}

/** El brinco del festejo en la pantalla: cuánto sube la ganadora en lo más alto de este brinco (`alto`) y cuánto está subida ahora. */
export interface Brinco {
  alto: number;
  ahora: number;
}

/** Lo más alto que salta quien gana en el festejo, `s` segundos después de cruzar, en píxeles del mundo (`u`): cada salto llega a esto y cada vez es más bajo. */
export function saltoFestejoEn(s: number, u: number): number {
  return s < 0 ? 0 : 20 * u * Math.max(0, 1 - s / 3);
}

/** Cuánto está subida quien gana en el festejo, `s` segundos después de cruzar, en píxeles del mundo: dos brincos por segundo, con las cuatro patas (`brincoEn`). */
export function saltoActualEn(s: number, u: number): number {
  return brincoEn(s).sube * saltoFestejoEn(s, u);
}

/** La escala con que la capa de la llama llega a la pantalla (0 si no tiene padre o no se puede medir: sin escala no hay cómo pasar el brinco a píxeles). */
export function escalaDeCapa(capa: Container | null | undefined): number {
  if (!capa) return 0;
  const z = Math.abs(capa.getGlobalTransform().d);
  return Number.isFinite(z) ? z : 0;
}

/**
 * El brinco del festejo pasado a píxeles de pantalla: el del mundo por la escala de la capa. Con una escala que no sirve (0, negativa
 * o sin medir) devuelve `null`: quien despeja la reemplaza por la última buena, y no se deja la caja sin brinco (la escena rebotaría
 * con cada pisada sin que nada fallara).
 */
export function brincoEnPantalla(s: number, u: number, escala: number): Brinco | null {
  if (!(escala > 0) || !Number.isFinite(escala)) return null;
  return { alto: saltoFestejoEn(s, u) * escala, ahora: saltoActualEn(s, u) * escala };
}

/**
 * La caja de la llama con todo su brinco: de lo más alto que llega en el brinco de este cuadro hasta donde pisa. En el festejo salta
 * dos veces por segundo. Con la caja de cada cuadro, el despeje corría la escena cada vez que pisaba contra el piso del relator (o
 * llegaba arriba contra el cartel) y la cámara la devolvía entre un brinco y otro: el fondo subía y bajaba con la llama. La altura
 * del brinco solo baja con el tiempo (`saltoFestejoEn`), así que esta caja no rebota.
 */
export function conBrinco(caja: Caja, b: Brinco): Caja {
  const arriba = Math.max(0, b.alto - b.ahora), abajo = Math.max(0, b.ahora);
  return { x: caja.x, y: caja.y - arriba, w: caja.w, h: caja.h + arriba + abajo };
}

/**
 * Lo que ocupa la ficha en la pantalla, la vea o no: el rectángulo de su lugar (`sitio`, en el mundo de su capa) pasado a la pantalla
 * con la cámara aplicada. No depende de si la ficha está encendida en este cuadro: su alto y su ancho no cambian porque parpadee.
 */
export function reservaDeNombre(capa: Container, sitio: { x0: number; y0: number; x1: number; y1: number }): Caja {
  const a = capa.toGlobal({ x: sitio.x0, y: sitio.y0 }), b = capa.toGlobal({ x: sitio.x1, y: sitio.y1 });
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

/** Lo que la carrera le pide al estadio (`PixiStage.despejarGanador`). */
export interface Despeje {
  despejarGanador(cuerpo: Caja, holgura?: number, opciones?: OpcionesDespeje): number;
}

/**
 * La caja que se despeja en un cuadro: la de la llama con todo su brinco (`conBrinco`) y, aparte, el lugar fijo del nombre
 * (`reserva`): la ficha cabe aunque ese cuadro esté apagada, y la caja no cambia de tamaño cuando parpadea.
 */
export function cajaDelCierre(cuerpo: Caja, brinco: Brinco, reserva: Caja | null): Caja {
  const llama = conBrinco(cuerpo, brinco);
  return reserva ? unir([llama, reserva]) : llama;
}

/**
 * El despeje de un cuadro: si hay algo de la ganadora a la vista (`elementosDelCierre`), el estadio la deja entre el cartel y el
 * relator, una sola vez. La caja es la de la llama con su brinco y el lugar del nombre, igual se vea o no la ficha. El nombre lo
 * lleva la ficha mientras se ve (con el chip del estadio encima se leía dos veces: `sinChip`); en el cuadro en que la ficha está
 * apagada, el chip del estadio nombra a la ganadora hasta que el cartel toma el nombre. Devuelve si despejó.
 */
export function despejarEnCierre(
  S: Despeje,
  o: Parameters<typeof elementosDelCierre>[0],
  brinco: Brinco = { alto: 0, ahora: 0 },
  reserva: Caja | null = null,
): boolean {
  const el = elementosDelCierre(o);
  if (!el) return false;
  S.despejarGanador(cajaDelCierre(cajaVisible([el.cuerpo]), brinco, reserva), 0, el.nombreEnFicha ? { sinChip: true } : {});
  return true;
}
