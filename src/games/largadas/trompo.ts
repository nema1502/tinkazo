import { altoDePersona, sitioDe } from "../pixi/trompo-historia";
import { hash } from "../tres/ids";
import { montaje, type EntradaTrompo, type TrompoEntrada } from "../tres/trompo-3d";
import { ALTO_TROMPO, APLASTADO_2D, CUERPO, ESTIRADO, enPantalla } from "../tres/trompo-3d-mira";
import { union, type Mira } from "./encuadre";
import { cuantas, type ArmarLargada, type Zona } from "./tipos";

/**
 * La largada del trompo: los de la lista alrededor del ruedo, con la piola en la mano, y el trompo de cada uno girando en su lugar con
 * un cabeceo chico. Nadie se corre y nadie toca a nadie.
 */

/** Con más de catorce el trompo no se ofrece (`RANGOS`, `ui/recomendar.ts`). */
export const TOPE_TROMPOS = 14;
/** El radio del ruedo, en píxeles del dibujo. */
const R = 220;

/** Dónde baila el trompo `i` de `n`, en radios del ruedo: en ronda, el primero atrás. */
export function lugarEnElRuedo(i: number, n: number): { x: number; y: number } {
  const a = -Math.PI / 2 + (2 * Math.PI * (i + 0.5)) / n;
  const r = n <= 3 ? 0.36 : 0.62;
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

/** El radio con el que chocan, en radios del ruedo: grande con pocos, y siempre con aire entre dos vecinos. */
export const radioDelTrompo = (n: number): number => Math.min(0.15, (n <= 3 ? 0.36 : 0.62) * Math.sin(Math.PI / n) * 0.86);

/** Hasta dónde llegan los de adelante, en partes del alto de la zona: más abajo la carta se oscurece para el nombre del juego. */
const APOYO = 0.76;
/** Cuánto más grande puede verse el de adelante que el de atrás: más cerca que eso, tapa al otro y a la gente. */
const PARES = 1.34;

/** La caja que ocupan `n` trompos y sus dueños en la pantalla con esta mira, sin dibujar nada, y cuánto más grande se ve el mayor trompo que el menor. Null si alguien queda detrás de la cámara. */
export function cajaDeTodos(m: Mira, w: number, h: number, n: number): (Zona & { crece: number }) | null {
  const donde = enPantalla({ x: m.x, y: m.y, zoom: m.zoom, rot: 0, sacudonX: 0, sacudonY: 0 }, w, h, 1), alto = ALTO_TROMPO * ESTIRADO * CUERPO * radioDelTrompo(n) * R;
  const cajas: Zona[] = [];
  let mayor = 0, menor = Infinity;
  for (let i = 0; i < n; i++) {
    const l = lugarEnElRuedo(i, n), pie = donde(l.x * R, l.y * R * APLASTADO_2D), cabeza = donde(l.x * R, l.y * R * APLASTADO_2D, alto);
    if (!pie || !cabeza) return null;
    const mide = Math.abs(pie.y - cabeza.y);
    mayor = Math.max(mayor, mide);
    menor = Math.min(menor, mide);
    cajas.push({ x0: cabeza.x - mide * 0.46, y0: cabeza.y - mide * 0.1, x1: cabeza.x + mide * 0.46, y1: pie.y + mide * 0.06 });
  }
  // Las personas, con el gorro y los codos.
  const persona = altoDePersona(n) * R;
  for (let i = 0; i < n; i++) {
    const l = sitioDe(i, n, w < h), pie = donde(l.x * R, l.z * R * APLASTADO_2D), cabeza = donde(l.x * R, l.z * R * APLASTADO_2D, persona * 1.14);
    if (!pie || !cabeza) return null;
    const mide = Math.abs(pie.y - cabeza.y);
    cajas.push({ x0: cabeza.x - mide * 0.36, y0: cabeza.y, x1: cabeza.x + mide * 0.36, y1: pie.y });
  }
  const todos = union(cajas);
  return todos && { ...todos, crece: mayor / menor };
}

/**
 * La cámara fija de la carta: lo más cerca que se puede con todos adentro de la zona, sin que uno tape a otro, y los de adelante
 * apoyados cerca de su borde de abajo. No sirve `encuadrar`: centra, y acá el horizonte está siempre a la misma altura, así que de cerca no hay cómo centrar.
 */
export function mirarATodos(w: number, h: number, zona: Zona, n: number): Mira {
  const x = 0, piso = zona.y0 + (zona.y1 - zona.y0) * APOYO;
  /** Con ese acercamiento, dónde pararse para que lo de más abajo quede a esa altura. */
  const apoyada = (zoom: number): Mira => {
    let cerca = -3 * R, lejos = 6 * R;
    for (let i = 0; i < 40; i++) {
      const y = (cerca + lejos) / 2, c = cajaDeTodos({ zoom, x, y }, w, h, n);
      // Si no se ven, o quedan más abajo, la cámara va más atrás del ruedo.
      if (!c || c.y1 > piso) cerca = y;
      else lejos = y;
    }
    return { zoom, x, y: lejos };
  };
  let bien = 0.02, mal = 20;
  for (let i = 0; i < 40; i++) {
    const zoom = Math.sqrt(bien * mal), c = cajaDeTodos(apoyada(zoom), w, h, n);
    if (c && c.crece <= PARES && c.y0 >= zona.y0 && c.x1 - c.x0 <= zona.x1 - zona.x0) bien = zoom;
    else mal = zoom;
  }
  let m = apoyada(bien);
  // Al medio de la zona, que no siempre es el medio de la carta. Con la perspectiva no sale de una vez: lo de atrás se corre menos.
  for (let i = 0; i < 24; i++) {
    const c = cajaDeTodos(m, w, h, n);
    // Y si al correrse creció un poco, se aleja lo justo.
    if (c) m = { ...m, zoom: m.zoom * Math.min(1, (zona.x1 - zona.x0) / (c.x1 - c.x0)), x: m.x + ((c.x0 + c.x1) / 2 - (zona.x0 + zona.x1) / 2) / m.zoom };
  }
  return m;
}

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, TOPE_TROMPOS);
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const trompos: TrompoEntrada[] = Array.from({ length: n }, (_, id) => {
    const p = lugarEnElRuedo(id, n);
    return { id, x: p.x * R, y: p.y * R * APLASTADO_2D, inclinacion: 0, sx: 1, sy: 1, destello: 0, giro: 0, cae: { falta: -9, x: p.x, z: p.y }, sale: null, susto: 99 };
  });
  const e: EntradaTrompo = {
    t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    ruedo: { cx: 0, cy: 0, r: R }, radio: radioDelTrompo(n) * R, trompos, impactos: [], polvos: [],
    quienes: trompos.map((q) => q.id), finalistas: [], duelo: -99, cabecean: -99, suben: [], golpe: -1, tarde: 0.25, ritmo: 1,
    ...(o.personas >= 2 && o.nombres?.length ? { nombres: o.nombres.slice(0, n) } : {}),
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
  let clave = "", mira: Mira = { zoom: 0.5, x: 0, y: 0 };
  const camara = (w: number, h: number, zona: Zona): Mira => {
    const nueva = [w, h, zona.x0, zona.y0, zona.x1, zona.y1].map(Math.round).join("|");
    if (nueva !== clave) mira = mirarATodos(w, h, zona, n);
    clave = nueva;
    return mira;
  };
  return {
    figuras: n,
    cuadro: (t, w, h, zona) => poner(t, w, h, camara(w, h, zona)),
    cabeza: (i) => vista.pantallaDe(i),
    soltar: () => vista.destruir(),
  };
};
