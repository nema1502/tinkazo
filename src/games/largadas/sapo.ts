import { EN_LA_FUENTE } from "./topes";
import { cantoDe } from "../pixi/sapo-coro";
import { AMARILLO } from "../cara";
import { SAPO_MAX, holeLayout } from "../pixi/sapo-plan";
import { hash } from "../tres/ids";
import { montaje, type ArgollaSapo, type EntradaSapo, type Puente, type RanitaDeLaFuente, type RanitaDeLaMesa } from "../tres/sapo-3d";
import { camaraFija, union, type Mira } from "./encuadre";
import { cuantas, type ArmarLargada, type Zona } from "./tipos";

/**
 * La largada del sapo: las ranitas cantan en ronda, una por persona, asomadas a su agujero. El sapo respira y parpadea en el medio de la
 * mesa, y la argolla flota arriba, sin caer nunca. Con más de doce personas, las que siguen cantan desde la fuente.
 */

/** Cuánto mide una unidad de la mesa, en píxeles del dibujo, y cuánto se aplasta vista desde la cámara. */
const PX = 100;
const TILT = 0.62;
/** Cantan seis segundos y toman aire dos. */
const CANTAN = 6;
const VUELTA = 8;
/** Cuánto canta la ranita `k` a la hora `t`. */
export const cantaEnLaLargada = (k: number, t: number): number => cantoDe(k, t % VUELTA, { desde: 0.4, hasta: CANTAN, vuelta: 2, ultima: false });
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
  // El amarillo es de la argolla y de quien gana: acá nadie lo lleva.
  const colores = o.colores.filter((c) => c !== AMARILLO), color = (i: number): number => colores[i % Math.max(1, colores.length)] ?? 0xe93d9c;
  const mesa: RanitaDeLaMesa[] = L.holes.map((_, i) => ({ color: color(i), esta: true, sube: 1, baja: 0, garganta: 0, ojos: 1, boca: 0, mira: null, menea: 0, luz: 0 }));
  const fuente: RanitaDeLaFuente[] = [];
  /** Con `personas` en la lista, las que no entran en la mesa van a la fuente. Las que ya estaban se quedan donde están. */
  const llenarLaFuente = (personas: number): number => {
    const van = Math.min(EN_LA_FUENTE, Math.max(0, personas - n));
    fuente.length = Math.min(fuente.length, van);
    while (fuente.length < van) fuente.push({ color: color(n + fuente.length), sale: -10, desde: { agujero: 0 }, canta: 0, salta: 0 });
    return van;
  };
  llenarLaFuente(o.personas);
  const argolla: ArgollaSapo = { estado: "rueda", suelo: { x: 0, y: 0.1 }, alto: 1.32, escala: 1.7, alfa: 1, u: 0, edad: 0, ultima: false, borde: null };
  const e: EntradaSapo = {
    t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    puente,
    mesa: { cx: 0, cy: 0, sc: PX, tilt: TILT },
    trazo: { holes: L.holes, holeR: L.holeR, frogR: L.frogR, tableR: L.tableR },
    radio: 0.13,
    agujeros: L.holes.map((_, i) => ({ nace: 1, aro: color(i), lit: 0 })),
    coro: { mesa, fuente, total: fuente.length, publico: null, croares: [], cielo: { nublado: 0.12, llueve: 0, mojado: 0, arcoiris: 0 }, llueveDesde: -1 },
    rana: { boca: 0, ojo: 1, garganta: 1, labio: -1, mira: null, quieta: false },
    mano: { visible: false, punto: { x: 1.75, y: 1.7 }, swing: 0, manga: 0xe93d9c },
    argollas: [argolla], golpes: [], tension: 0, golpe: -1, adentro: -1,
  };
  const poner = (t: number, w: number, h: number, m: Mira): void => {
    argolla.alto = alturaDeLaArgolla(t);
    argolla.edad = t * 0.35;
    e.rana.ojo = ojoDeLaRana(t);
    e.rana.garganta = 1 + 0.07 * Math.max(0, Math.sin(t * 4 + 6.28 * hash(1, 91)));
    mesa.forEach((g, i) => {
      const c = cantaEnLaLargada(i, t);
      g.garganta = c;
      g.boca = 0.55 * c;
      g.sube = 1 + 0.06 * c + 0.02 * Math.sin(t * 1.9 + i * 1.3);
      g.menea = 0.05 * Math.sin(t * 1.4 + i * 1.7);
    });
    fuente.forEach((g, k) => { g.canta = cantaEnLaLargada(k * 3 + 2, t - 0.24); });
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
    // Sumar gente con la mesa llena solo cambia cuántas cantan desde la fuente: la escena es la misma, y escribir la lista no traba nada.
    gente: (nombres) => void (e.coro.total = llenarLaFuente(nombres.length)),
    cuadro: (t, w, h, zona) => poner(t, w, h, camara(w, h, zona)),
    // Cada ranita es de una persona: su nombre va apoyado arriba de su cabeza. En una mesa muy chica taparía a las de atrás: ahí no va.
    cabeza: (i) => {
      const p = vista.pantallaDe(i), h = L.holes[i], q = h ? puente.aPantalla?.(h, L.holeR * 1.95) : null;
      return p && q && p.alto > 52 ? { ...p, x: q.x, y: q.y } : null;
    },
    lugar: (i) => vista.pantallaDe(i),
    enCalma: (t) => ojoDeLaRana(t) === 1,
    soltar: () => vista.destruir(),
  };
};
