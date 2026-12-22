import { SAPO_MAX, holeLayout } from "../pixi/sapo-plan";
import { hash } from "../tres/ids";
import { montaje, type ArgollaSapo, type EntradaSapo, type Puente } from "../tres/sapo-3d";
import { camaraFija, union, type Mira } from "./encuadre";
import { cuantas, type ArmarLargada, type Zona } from "./tipos";

/** La largada del sapo: la rana respira y parpadea en el medio de la mesa, y la argolla flota arriba, sin caer nunca. */

/** Cuánto mide una unidad de la mesa, en píxeles del dibujo, y cuánto se aplasta vista desde la cámara. */
const PX = 100;
const TILT = 0.62;
/** La hora en que la cámara del show ya terminó de bajar. */
const DESPUES_DE_ENTRAR = 10;

/** El ojo: abierto, con un parpadeo corto cada tres o cuatro segundos. */
export function ojoDeLaRana(t: number): number {
  const u = t % 3.7;
  return u < 0.16 ? 1 - 0.85 * Math.sin((Math.PI * u) / 0.16) : 1;
}

/** La altura de la argolla sobre la mesa: sube y baja flotando, y nunca llega a la rana ni le tapa los ojos a quien mira. */
export const alturaDeLaArgolla = (t: number): number => 1.32 + 0.07 * Math.sin(t * 1.7);

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, SAPO_MAX);
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const L = holeLayout(n);
  const puente: Puente = {};
  const argolla: ArgollaSapo = { estado: "rueda", suelo: { x: 0, y: 0.1 }, alto: 1.32, escala: 1.7, alfa: 1, u: 0, edad: 0, ultima: false, borde: null };
  const e: EntradaSapo = {
    t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    puente,
    mesa: { cx: 0, cy: 0, sc: PX, tilt: TILT },
    trazo: { holes: L.holes, holeR: L.holeR, frogR: L.frogR, tableR: L.tableR },
    radio: 0.13,
    agujeros: L.holes.map((_, i) => ({ nace: 1, aro: o.colores[i % o.colores.length] ?? 0xe93d9c, lit: 0 })),
    rana: { boca: 0, ojo: 1, garganta: 1, labio: -1, mira: null, quieta: false },
    mano: { visible: false, punto: { x: 1.75, y: 1.7 }, swing: 0, manga: 0xe93d9c },
    argollas: [argolla], golpes: [], tension: 0, golpe: -1, adentro: -1,
  };
  const poner = (t: number, w: number, h: number, m: Mira): void => {
    argolla.alto = alturaDeLaArgolla(t);
    argolla.edad = t * 0.35;
    e.rana.ojo = ojoDeLaRana(t);
    e.rana.garganta = 1 + 0.07 * Math.max(0, Math.sin(t * 4 + 6.28 * hash(1, 91)));
    Object.assign(e, { t: t + DESPUES_DE_ENTRAR, w, h });
    // El acercamiento va en la mesa y no en la cámara: el sapo le pone un tope a la suya (`ZOOM_MAX`).
    e.mesa.sc = PX * m.zoom;
    e.cam.x = m.x * m.zoom;
    e.cam.y = m.y * m.zoom;
    vista.frame(e);
  };
  const camara = camaraFija({ zoom: 1, x: 0, y: 0 }, (m, w, h) => {
    poner(0, w, h, m);
    const p = (x: number, y: number, alto = 0): Zona | null => {
      const q = puente.aPantalla?.({ x, y }, alto);
      return q ? { x0: q.x, y0: q.y, x1: q.x, y1: q.y } : null;
    };
    // De la argolla que flota arriba al borde de adelante de la ronda de agujeros.
    return union([p(0, 0.1, 1.74), p(-1.2, 0), p(1.2, 0), p(0, 1.15)]);
  });
  return {
    figuras: n,
    cuadro: (t, w, h, zona) => poner(t, w, h, camara(w, h, zona)),
    // Cada agujero es de una persona: su nombre va apoyado arriba de su aro. En una mesa muy chica taparía a la rana: ahí no va.
    cabeza: (i) => {
      const p = vista.pantallaDe(i);
      return p && p.alto > 52 ? { ...p, y: p.y - p.alto * 0.4 } : null;
    },
    lugar: (i) => vista.pantallaDe(i),
    soltar: () => vista.destruir(),
  };
};
