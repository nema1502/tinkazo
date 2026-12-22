import { hash } from "../tres/ids";
import { montaje, type EntradaTrompo, type TrompoEntrada } from "../tres/trompo-3d";
import { camaraFija, union, type Mira } from "./encuadre";
import { cuantas, type ArmarLargada, type Zona } from "./tipos";

/** La largada del trompo: todos girando en su lugar del ruedo, con un cabeceo chico. Nadie se corre y nadie toca a nadie. */

/** Con más de catorce el trompo no se ofrece (`RANGOS`, `ui/recomendar.ts`). */
export const TOPE_TROMPOS = 14;
/** El radio del ruedo, en píxeles del dibujo. */
const R = 220;
const APLASTADO = 0.55;

/** Dónde baila el trompo `i` de `n`, en radios del ruedo: en ronda, el primero atrás. */
export function lugarEnElRuedo(i: number, n: number): { x: number; y: number } {
  const a = -Math.PI / 2 + (2 * Math.PI * (i + 0.5)) / n;
  const r = n <= 3 ? 0.36 : 0.62;
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

/** El radio con el que chocan, en radios del ruedo: grande con pocos, y siempre con aire entre dos vecinos. */
export const radioDelTrompo = (n: number): number => Math.min(0.2, (n <= 3 ? 0.36 : 0.62) * Math.sin(Math.PI / n) * 0.86);

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, TOPE_TROMPOS);
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const trompos: TrompoEntrada[] = Array.from({ length: n }, (_, id) => {
    const p = lugarEnElRuedo(id, n);
    return { id, visible: true, x: p.x * R, y: p.y * R * APLASTADO, alto: 0, adelante: 0, inclinacion: 0, sx: 1, sy: 1, opacidad: 1, destello: 0, giro: 0, color: o.colores[id % o.colores.length] ?? 0xe93d9c };
  });
  const e: EntradaTrompo = {
    t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    ruedo: { cx: 0, cy: 0, r: R }, radio: radioDelTrompo(n) * R, trompos, impactos: [], polvos: [], ganadora: -1, corona: 0,
  };
  const poner = (t: number, w: number, h: number, m: Mira): void => {
    for (const q of trompos) {
      q.giro = t * (7 + 3 * hash(q.id, 81)) + 6.28 * hash(q.id, 82);
      q.inclinacion = 0.09 * Math.sin(t * (1.9 + hash(q.id, 83)) + 6.28 * hash(q.id, 84));
    }
    Object.assign(e, { t, w, h });
    e.cam.x = m.x;
    e.cam.y = m.y;
    e.cam.zoom = m.zoom;
    vista.frame(e);
  };
  const cajaDe = (i: number): Zona | null => {
    const p = vista.pantallaDe(i);
    return p ? { x0: p.x - p.alto * 0.46, y0: p.y - p.alto * 0.1, x1: p.x + p.alto * 0.46, y1: p.y + p.alto * 1.06 } : null;
  };
  const camara = camaraFija({ zoom: 0.5, x: 0, y: 0 }, (m, w, h) => {
    poner(0, w, h, m);
    return union(trompos.map((q) => cajaDe(q.id)));
  });
  return {
    figuras: n,
    cuadro: (t, w, h, zona) => poner(t, w, h, camara(w, h, zona)),
    cabeza: (i) => vista.pantallaDe(i),
    soltar: () => vista.destruir(),
  };
};
