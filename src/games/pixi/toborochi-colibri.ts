import { ramitaDe, tamanoDelAve, type Geo } from "./toborochi-arbol";
import { T_SILENCIO, finalDe, lugarFinal, type Datos, type Visita } from "./toborochi-plan";

/**
 * El vuelo del colibrí del Toborochi, puro: dónde está, hacia dónde mira y cuánto mide a cada hora. Espera en su rama, a la vista,
 * y cuando quedan las últimas las visita. Nunca se pone encima de alguien que no es a quien está visitando.
 */

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => {
  const x = c01(v);
  return x * x * (3 - 2 * x);
};
/** La pasada del colibrí al empezar, en segundos de juego: cruza la copa y se posa en su rama cuando entran los primeros nombres. */
const T_PASADA: [number, number] = [0.5, 2.5];
/** Lo que mide cuando se pone a los pies de la flor, contra lo que mide siempre: entra en el ancho de esa flor. */
const A_LOS_PIES = 0.62;

export interface PoseColibri {
  x: number;
  y: number;
  /** 1 mira a la derecha, -1 a la izquierda, y en el medio se da vuelta. */
  mira: number;
  escala: number;
  /** 0 quieto, 1 aleteo a pleno. */
  aleteo: number;
  visible: boolean;
  /** Cuánto adelante de la flor vuela, en radios de flor (para el 3D; igual para todas las visitas). */
  prof: number;
  /** 1 quieto en su rama. */
  posado: number;
}

/**
 * El vuelo del colibrí. Espera en su rama, a la vista, desde que cruza la copa al empezar hasta que quedan las últimas. `r` es lo que
 * miden las flores en este cuadro y `ven` lo que se ve del mundo de la escena, de lado a lado, con la cámara donde esté.
 */
export function poseColibri(d: Datos, g: Geo, t: number, tau: number, r: number, posDe: (i: number) => { x: number; y: number }, ven: { x0: number; x1: number }): PoseColibri {
  const s = tamanoDelAve(g), rama = ramitaDe(g);
  // Posado mira hacia el árbol, nunca a alguien.
  const enSuRama: PoseColibri = { x: rama.x, y: rama.y, mira: -1, escala: rama.s, aleteo: 0, visible: true, prof: 1, posado: 1 };
  // La pasada del principio: cruza la copa, se asoma a las flores que se abren y se posa. Es el mismo vuelo en todas las rondas.
  if (t < T_PASADA[0]) return { ...enSuRama, visible: false };
  if (t < T_PASADA[1]) {
    const u = (t - T_PASADA[0]) / (T_PASADA[1] - T_PASADA[0]), v = suave((u - 0.62) / 0.38), a = Math.min(1, u / 0.8);
    const x = lerp(-g.w * 0.06, g.cx + g.copa.ancho * 0.42, a), y = g.copa.base - g.copa.alto * (0.62 + 0.12 * Math.sin(a * Math.PI) - 0.1 * Math.sin(a * Math.PI * 2));
    return { x: lerp(x, rama.x, v), y: lerp(y, rama.y, v) - Math.sin(v * Math.PI) * g.copa.alto * 0.05, mira: 1 - 2 * suave((u - 0.72) / 0.2), escala: lerp(s, rama.s, v), aleteo: 1 - suave((u - 0.9) / 0.1), visible: true, prof: 2, posado: suave((u - 0.86) / 0.14) };
  }
  // En la primera calma da una vuelta frente a la copa, sin parar en nadie, y vuelve a su rama.
  if (d.lejos && t >= d.lejos[0] && t < d.lejos[1] && t < d.tColibri0) {
    const u = (t - d.lejos[0]) / (d.lejos[1] - d.lejos[0]), an = suave(u) * Math.PI * 2, sale = Math.min(1, u * 7, (1 - u) * 7);
    // Una elipse que empieza y termina en la rama: sube por la derecha, cruza por arriba hacia la izquierda y vuelve por abajo.
    const cy = g.copa.base - g.copa.alto * 0.36, rx = rama.x - (g.cx - g.copa.ancho * 0.2), ry = rama.y - cy;
    return { x: rama.x - (rx * (1 - Math.cos(an))) / 2, y: rama.y - ry * (1 - Math.cos(an)) * 0.5 - Math.sin(an) * g.copa.alto * 0.24, mira: Math.cos(Math.min(Math.PI, Math.max(0, (u - 0.42) / 0.16) * Math.PI)) * -1 * (u > 0.9 ? lerp(1, -1, suave((u - 0.9) / 0.1)) : 1), escala: lerp(rama.s, s, sale), aleteo: sale, visible: true, prof: 2.4, posado: 1 - sale };
  }
  if (t < d.tColibri0) return enSuRama;
  // Se suspende del lado de afuera de cada una. Se mira dónde queda la flor ya acomodada, así no cambia de idea con el vaivén.
  const cabe = (v: Visita): boolean => {
    const afuera = lugarFinal(d, g, v.quien).x + v.lado * (r * 0.95 + 4.6 * s);
    return afuera >= 0 && afuera <= g.w;
  };
  /** Lo que miden las del final, ya crecidas. */
  const R = finalDe(d, g).r;
  /** Si puesto ahí le tapa la cara a alguien que no es a quien visita, esté sentado en su flor o parado en ella. */
  const tapa = (c: { x: number; y: number }, sv: number, quien: number): boolean => d.arriba.some((i) => {
    const o = lugarFinal(d, g, i), al = Math.max(0, Math.abs(c.x - o.x) - 1.9 * sv);
    return i !== quien && [0.12, 1.35].some((cara) => Math.hypot(al, Math.max(0, Math.abs(c.y - 0.3 * sv - (o.y - cara * R)) - 0.8 * sv)) < 0.45 * R);
  });
  // En un celular parado al costado puede no haber lugar, y del otro lado está la otra persona: ahí se pone a los pies de su flor, más
  // chico. Es igual para todas las visitas, y con más de dos siempre, porque de los dos lados hay alguien. En una pantalla ancha pasa al
  // otro lado.
  const pies = g.retrato && (d.ganan.length > 2 || d.visitas.some((v) => !cabe(v)));
  const vs = d.visitas.map((v): Visita => ({ ...v, lado: pies || cabe(v) ? v.lado : ((v.lado > 0 ? -1 : 1) as 1 | -1) }));
  // Si el borde del cuadro queda cerca, el colibrí se achica lo justo para que entre entero del lado de afuera de su flor (cola
  // incluida), y nunca menos de la mitad.
  const tam = (v: Visita): number => {
    if (pies) return Math.min(s * A_LOS_PIES, (r * 2) / 4.4);
    const fx = posDe(v.quien).x, lugar = (v.lado > 0 ? ven.x1 - fx : fx - ven.x0) - 5 * g.k;
    return Math.max(s * 0.5, Math.min(s, (lugar - r * 0.95) / 4.05));
  };
  /**
   * Suspendido al lado de la flor y, con `mete` en 1, con la punta del pico adentro: en el pétalo de arriba y afuera de la cabeza, que más
   * adentro le entraba en el pelo. A los pies, debajo de la flor y de quien está sentado en ella, y al tomar sube hasta rozar los pétalos de abajo.
   */
  const punto = (v: Visita, sv: number, mete = 0): { x: number; y: number } => {
    const f = posDe(v.quien);
    if (pies) return { x: f.x + v.lado * 0.38 * sv, y: f.y + r * lerp(1.5, 1.24, mete) };
    return { x: f.x + v.lado * (r * lerp(1, 0.72, mete) + 2.45 * sv), y: f.y - r * lerp(0.34, 0.42, mete) };
  };
  const primero = vs[0] as Visita, s0 = tam(primero), p0 = punto(primero, s0, Number.isFinite(primero.toma) ? 1 : 0);
  // Levanta vuelo de su rama y va a la primera, por arriba.
  if (t < primero.llega) {
    const u = (t - d.tColibri0) / (primero.llega - d.tColibri0), v = suave(u), llega = -primero.lado;
    const alto = pies ? g.r * 0.4 : Math.max(g.r * 1.2, Math.abs(p0.y - rama.y) * 0.3);
    // Entra a la flor desde afuera: primero se abre hacia ese lado y después llega.
    const abre = pies ? 0 : Math.sin(v * Math.PI) * primero.lado * r * 1.6;
    return { x: lerp(rama.x, p0.x, v) + abre, y: lerp(rama.y, p0.y, v) - Math.sin(v * Math.PI) * alto, mira: lerp(-1, llega, suave((u - 0.55) / 0.25)), escala: lerp(rama.s, s0, v), aleteo: Math.min(1, u * 6), visible: true, prof: lerp(2, 1.2, v), posado: 1 - suave(u / 0.18) };
  }
  for (let m = 0; m < vs.length; m++) {
    const v = vs[m] as Visita, ultima = m === vs.length - 1, miraA = -v.lado, sv = tam(v);
    // Con varios premios toma de cada flor apenas llega, y sigue.
    const rapida = Number.isFinite(v.toma), mete = rapida ? 1 : 0;
    const pa = punto(v, sv, mete);
    // Suspendido frente a la flor, con el vaivén de un colibrí.
    if (t < v.sale) return { x: pa.x + Math.sin(t * 5 + m) * sv * 0.06, y: pa.y + Math.sin(t * 11 + m) * sv * 0.1, mira: miraA, escala: sv, aleteo: 1, visible: true, prof: 1.2, posado: 0 };
    if (ultima) {
      // Calla el zumbido y mete el pico despacio. Con el golpe retrocede, volando para atrás como solo él sabe, y se lo ve entero. En un celular
      // parado sube, porque al costado está la otra persona, o baja si estaba a los pies.
      const u = suave((t - v.sale) / T_SILENCIO), de = punto(v, sv), a = punto(v, sv, 1), atras = tau >= 0 ? suave(tau / 0.5) : 0;
      const lugar = (v.lado > 0 ? ven.x1 - a.x : a.x - ven.x0) - 2.4 * sv, sale = Math.min(r * 0.9 + sv * 0.8, Math.max(0, lugar));
      const parte = g.retrato ? 0.1 : 1, sube = pies ? -0.25 : g.retrato ? 1.7 : 0.55, suya = lugarFinal(d, g, v.quien);
      let fx = a.x + v.lado * sale * parte, fy = a.y - r * sube;
      // Ahí se queda todo el festejo. Si es delante de otra cara, baja a los pies de la suya, y si ahí hay otra, a los de la fila de abajo.
      // Se decide con las medidas de siempre y no con lo que se ve en este cuadro: si no, al moverse la cámara saltaba de un lugar al otro.
      const sd = pies ? sv : s;
      let en = { x: suya.x + v.lado * ((pies ? 0.38 * sd : 0.5 * R + 2.45 * sd) + (0.9 * R + 0.8 * sd) * parte), y: suya.y + R * ((pies ? 1.24 : -0.42) - sube) };
      for (const y of [suya.y, Math.max(...d.arriba.map((i) => lugarFinal(d, g, i).y))]) if (tapa(en, sd, v.quien)) {
        en = { x: suya.x, y: y + 1.5 * R };
        [fx, fy] = [en.x, en.y];
      }
      return {
        x: lerp(de.x, a.x, u) + (fx - a.x) * atras + Math.sin(t * 5) * sv * 0.08 * atras, y: lerp(de.y, a.y, u) + (fy - a.y) * atras + Math.sin(t * 7) * sv * 0.1 * atras,
        mira: miraA, escala: sv, aleteo: Math.max(atras, 1 - 0.85 * u), visible: true, prof: 1.2, posado: 0,
      };
    }
    const sig = vs[m + 1] as Visita;
    if (t < sig.llega) {
      // Retrocede (vuela para atrás, mirando a la que deja) y se va a la otra por arriba, o por abajo si estaba a sus pies.
      const u = c01((t - v.sale) / (sig.llega - v.sale)), ss = tam(sig), pb = punto(sig, ss, Number.isFinite(sig.toma) ? 1 : 0);
      const ctrl = pies ? { x: (pa.x + pb.x) / 2, y: Math.max(pa.y, pb.y) + r * 0.45 } : { x: rapida ? (pa.x + pb.x) / 2 : pa.x + v.lado * (r * 1.4 + 2 * sv), y: Math.min(pa.y, pb.y) - r * (rapida ? 0.6 : 1.3) - sv };
      const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      return { x: a * pa.x + b * ctrl.x + c * pb.x, y: a * pa.y + b * ctrl.y + c * pb.y, mira: lerp(miraA, -sig.lado, suave((u - 0.35) / 0.3)), escala: lerp(sv, ss, u), aleteo: 1, visible: true, prof: 1.2 + b * 1.4, posado: 0 };
    }
  }
  return enSuRama;
}
