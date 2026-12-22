import type { Datos } from "../pixi/bolillas-plan";
import { montaje, type EntradaBolillas } from "../tres/bolillas-3d";
import { encuadrar, esParada, puestosEnRonda, type P3, type Toma } from "../tres/bolillas-3d-mira";
import { CABEZA_DE } from "../tres/bolillas-3d-vuelos";
import { cuantas, type ArmarLargada, type Zona } from "./tipos";

/**
 * La largada de Bolillas: atardece en el Salar y cada quien está en su lugar, detrás del círculo de tiza, con su canica en las manos.
 * Todavía no tiró nadie.
 */

export const TOPE_BOLILLAS = 12;
/** Lo que puede subir una cabeza cuando la persona respira, contra su alto: el nombre se apoya arriba de eso. */
export const RESPIRA = 0.05;

/** Un juego que no empezó: nadie tira, nadie sale y no hay quien gane. */
export const antesDeEmpezar = (n: number): Datos => {
  const nunca = Infinity, quieta = { x: 0, y: 0 }, todos = Array.from({ length: n }, (_, i) => i);
  return {
    n, ganador: -1, ganadores: [], rival: -1, canicas: todos, posiciones: todos.map(() => quieta), entradas: todos.map(() => ({ t: nunca, desde: quieta })),
    tGrilla: 0, orden: [], oleadas: [], tTroya: nunca, tiros: [], casi: { t: nunca, ganador: -1, slot: -1, desde: quieta, dir: quieta, titila: quieta }, duracion: nunca,
  };
};

/** La cámara de la carta: a ras de la sal, con todos adentro de la zona y el horizonte detrás de ellos. */
export function tomaDeLaCarta(w: number, h: number, zona: Zona, n: number): Toma {
  const puntos = puestosEnRonda(n, esParada({ w, h })).flatMap((q): P3[] => [[q.x - 0.24 * q.alto, q.y, q.z], [q.x + 0.24 * q.alto, q.y + q.alto * (1.12 + RESPIRA), q.z]]);
  return encuadrar({ w, h }, 8, 46, puntos, zona);
}

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, TOPE_BOLILLAS);
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const e: EntradaBolillas = {
    t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, plan: antesDeEmpezar(n), mapeo: { cx: 0, cy: 0, e: 100 },
    nombres: o.personas < 2 ? [] : (o.nombres ?? []).slice(0, n), tr: 0, top: 0, bottom: 0,
  };
  let clave = "";
  const cabeza = (i: number) => vista.pantallaDe(CABEZA_DE + i);
  return {
    figuras: n,
    cuadro(t, w, h, zona) {
      const nueva = [w, h, zona.x0, zona.y0, zona.x1, zona.y1].map(Math.round).join("|");
      if (nueva !== clave) e.toma = tomaDeLaCarta(w, h, zona, n);
      clave = nueva;
      Object.assign(e, { t, w, h, bottom: h });
      vista.frame(e);
    },
    cabeza: (i) => {
      const p = cabeza(i);
      return p && { ...p, y: p.y - p.alto * RESPIRA };
    },
    lugar: cabeza,
    soltar: () => vista.destruir(),
  };
};
