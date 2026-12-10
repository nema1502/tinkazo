import type { Container } from "pixi.js";
import { unir, type Caja } from "../pixi/encuadre";
import type { OpcionesDespeje } from "../pixi/stage";

/**
 * El cierre de la carrera con el del estadio (`despejarGanador`, como la piñata, el teleférico, el sapo y la ruleta). Medido con
 * `scripts/audit-ganador-altura.mjs` en el celular (2D, nombres cortos y largos): parada, la cabeza de la ganadora quedaba debajo
 * del cartel, y con nombres largos su cuerpo se salía 2 px por el costado antes del cartel; acostada, a menos de 4 px del cartel
 * cuando entra. La cámara de la carrera sigue igual: desde la corona, con el cartel ya puesto en el cuadro (`trasCorona`), el
 * estadio corre la escena lo justo para dejar a la ganadora entre el cartel y el relator, y solo achica si no cabe.
 */

/** Lo que se ve de la ganadora para despejarla: su cuerpo y, mientras se ve, su ficha. Null antes de la corona, con el 3D o si no está a la vista. */
export function elementosDelCierre(o: {
  t: number;
  tCrown: number;
  con3D: boolean;
  ganadora: { raiz: { visible: boolean }; llama: { root: Container }; etiqueta: { raiz: Container } } | undefined;
}): Container[] | null {
  const g = o.ganadora;
  if (o.con3D || o.t < o.tCrown || !g?.raiz.visible) return null;
  return g.etiqueta.raiz.visible ? [g.llama.root, g.etiqueta.raiz] : [g.llama.root];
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

/**
 * La caja de la llama con todo su brinco: de lo más alto que llega en el brinco de este cuadro hasta donde pisa. En el festejo salta
 * dos veces por segundo. Con la caja de cada cuadro, el despeje corría la escena cada vez que pisaba contra el piso del relator (o
 * llegaba arriba contra el cartel) y la cámara la devolvía entre un brinco y otro: el fondo subía y bajaba con la llama. La altura
 * del brinco solo baja con el tiempo (`saltoFestejo`), así que esta caja no rebota.
 */
export function conBrinco(caja: Caja, b: Brinco): Caja {
  const arriba = Math.max(0, b.alto - b.ahora), abajo = Math.max(0, b.ahora);
  return { x: caja.x, y: caja.y - arriba, w: caja.w, h: caja.h + arriba + abajo };
}

/** Lo que la carrera le pide al estadio (`PixiStage.despejarGanador`). */
export interface Despeje {
  despejarGanador(cuerpo: Caja, holgura?: number, opciones?: OpcionesDespeje): number;
}

/**
 * El despeje de un cuadro: si hay algo de la ganadora a la vista (`elementosDelCierre`), el estadio la deja entre el cartel y el
 * relator, una sola vez. La llama entra con todo su brinco (`conBrinco`) y la ficha como se ve. Sin el chip del estadio: hasta el
 * golpe su nombre lo lleva su propia ficha, que entra en la caja, y con el chip encima el mismo nombre se leía dos veces. Devuelve si
 * despejó.
 */
export function despejarEnCierre(S: Despeje, o: Parameters<typeof elementosDelCierre>[0], brinco: Brinco = { alto: 0, ahora: 0 }): boolean {
  const el = elementosDelCierre(o);
  if (!el) return false;
  const [cuerpo, ...resto] = el as [Container, ...Container[]];
  S.despejarGanador(unir([conBrinco(cajaVisible([cuerpo]), brinco), ...resto.map((e) => cajaVisible([e]))]), 0, { sinChip: true });
  return true;
}
