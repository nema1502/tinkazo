/**
 * Dónde va el nombre de quien sale en el Guajojó, para que de un vistazo se sepa de quién es, y dónde queda el de quien ya duerme. Puro: se
 * prueba en Node.
 *
 * Una ficha es más ancha que dos personas, así que con varias a la vez no entran todas pegadas a su dueño. Por eso se ubican juntas:
 * cada una lo más cerca que puede, con una punta que va derecho a su persona, sin que una punta pase por atrás de otra ficha ni se cruce
 * con otra. Y cada una lleva su color, el mismo del aro que esa persona tiene en su hoja.
 */
import { CORONILLA, CORONILLA_DORMIDA, DE_PIE } from "../tres/guajojo-3d-mapa";

export interface Caja {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** Una persona en la pantalla: el medio, lo alto de su cabeza, lo que mide hasta los pies, y su ficha. */
export interface Dueno {
  readonly i: number;
  readonly x: number;
  readonly y: number;
  readonly alto: number;
  readonly w: number;
  readonly h: number;
}
/**
 * Los colores de las fichas, bien distintos entre sí, uno para cada una de las que se leen a la vez. Ninguno es el dorado: ese es de la
 * pluma y de quien gana, y marcada en oro la persona que se dormía parecía la ganadora.
 */
export const MARCAS = [0x4fdcff, 0xff7fc4, 0x9df05a, 0xff9345, 0xc9a2ff] as const;

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
export const montadas = (a: Caja, b: Caja): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

type Punta = readonly [x0: number, y0: number, x1: number, y1: number];
/** De qué punto de la ficha sale la punta, y adónde llega: a la cabeza si la ficha está arriba, y a los pies si está abajo. */
export function puntaDe(c: Caja, d: Pick<Dueno, "x" | "y" | "alto">): Punta {
  const x = Math.max(c.x + 0.14 * c.w, Math.min(c.x + 0.86 * c.w, d.x));
  return c.y + c.h / 2 < d.y + d.alto / 2 ? [x, c.y + c.h, d.x, d.y] : [x, c.y, d.x, d.y + d.alto];
}
/** Cuánto hay de una caja a otra, en línea recta: 0 si se tocan. */
const aCuanto = (a: Caja, b: Caja): number => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
/**
 * El cuerpo de quien duerme, acostado de costado en su hoja: del alto de la persona a lo largo, y bajito. `dePie` es donde estaba de pie. No
 * cambia mientras se desploma, así ningún nombre se corre detrás de su caída.
 */
export function cuerpoAcostado(dePie: Pick<Dueno, "x" | "y" | "alto">): Caja {
  const largo = dePie.alto / CORONILLA, h = 0.84 * CORONILLA_DORMIDA * largo;
  return { x: dePie.x - largo / 2, y: dePie.y + dePie.alto - h, w: largo, h };
}
const pasaPor = (p: Punta, c: Caja): boolean => {
  for (let k = 1; k < 12; k++) {
    const x = p[0] + ((p[2] - p[0]) * k) / 12, y = p[1] + ((p[3] - p[1]) * k) / 12;
    if (x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.h) return true;
  }
  return false;
};
const deQueLado = (p: Punta, x: number, y: number): number => Math.sign((p[2] - p[0]) * (y - p[1]) - (p[3] - p[1]) * (x - p[0]));
const seCruzan = (a: Punta, b: Punta): boolean => deQueLado(a, b[0], b[1]) !== deQueLado(a, b[2], b[3]) && deQueLado(b, a[0], a[1]) !== deQueLado(b, a[2], a[3]);

/** La cara de alguien en la pantalla, con su cuerpo hasta el pecho. */
const medioCuerpo = (o: Pick<Dueno, "x" | "y" | "alto">): Caja => ({ x: o.x - 0.28 * o.alto, y: o.y, w: 0.56 * o.alto, h: 0.75 * o.alto });

/** Alguien que se ve. `acostada`: ya duerme, y ese es su cuerpo. */
export type Vecina = Pick<Dueno, "i" | "x" | "y" | "alto"> & { readonly acostada?: Caja };
/**
 * Ubica las fichas de quienes salen. `gente` son todos los que se ven, `vedas` lo que no tapa nadie (el ave, el contador y los nombres que
 * ya están) y `zona` hasta dónde se puede. Devuelve una caja por ficha, en el orden de `salen`.
 */
export function ubicarFichas(salen: readonly Dueno[], gente: readonly Vecina[], vedas: readonly Caja[], zona: { x0: number; y0: number; x1: number; y1: number }): Caja[] {
  const suya = new Set(salen.map((q) => q.i));
  const intento = (orden: readonly Dueno[]): { v: number; cajas: Map<number, Caja> } => {
    const cajas = new Map<number, Caja>(), puestas: { c: Caja; p: Punta }[] = [];
    let total = 0;
    for (const d of orden) {
      let menos = Infinity, mejor: Caja = { x: d.x - d.w / 2, y: d.y - d.h, w: d.w, h: d.h };
      for (let j = 0; j < 22; j++) for (const corre of [0, -0.34, 0.34, -0.7, 0.7]) {
        const paso = 0.5 * d.h * (j >> 1), y = j % 2 ? d.y + d.alto + 0.22 * d.h + paso : d.y - 1.22 * d.h - paso, x = Math.max(zona.x0, Math.min(zona.x1 - d.w, d.x - d.w / 2 + corre * d.w));
        const c: Caja = { x, y, w: d.w, h: d.h }, p = puntaDe(c, d), area = d.w * d.h;
        let v = 0.09 * (j >> 1) + 0.5 * Math.abs(corre) + (1.2 * Math.abs(p[0] - p[2])) / d.w + (y < zona.y0 || y + d.h > zona.y1 ? 50 : 0);
        for (const o of vedas) v += (9 * montadas(c, o)) / area;
        for (const o of puestas) v += (12 * montadas(c, o.c)) / area + (pasaPor(p, o.c) ? 4 : 0) + (pasaPor(o.p, c) ? 4 : 0) + (seCruzan(p, o.p) ? 3 : 0);
        for (const o of gente) {
          if (v >= menos) break;
          // Encima o del otro lado de alguien que ya duerme, el nombre parece de esa persona.
          if (o.acostada && !suya.has(o.i)) v += (4 * montadas(c, o.acostada)) / area + (pasaPor(p, o.acostada) ? 2.5 : 0);
          else v += ((suya.has(o.i) ? 6 : 1.4) * montadas(c, medioCuerpo(o))) / area;
        }
        if (v < menos) [menos, mejor] = [v, c];
      }
      total += menos;
      cajas.set(d.i, mejor);
      puestas.push({ c: mejor, p: puntaDe(mejor, d) });
    }
    return { v: total, cajas };
  };
  // Quién se ubica primero cambia lo que les queda a los demás: se prueba de cada lado y se queda con lo que mejor sale.
  const deLado = [...salen].sort((a, b) => a.x - b.x), deArriba = [...salen].sort((a, b) => a.y - b.y);
  const mejor = [deLado, [...deLado].reverse(), deArriba, [...deArriba].reverse()].map(intento).reduce((a, b) => (b.v < a.v - 1e-9 ? b : a));
  return salen.map((d) => mejor.cajas.get(d.i)!);
}

/**
 * Dónde pone el estadio el nombre de alguien que sigue: sobre su cabeza, con la letra de siempre. En el último silencio la ficha de quien se
 * duerme no va ahí: si se lo tapaba, el nombre de quien quedaba en vela saltaba arriba del ave, lejos de su dueño.
 */
export function cajaDelNombre(q: Pick<Dueno, "x" | "y">, nombre: string, u: number, zona: { x0: number; x1: number }): Caja {
  const w = (11 * nombre.length + 66) * u, h = 42 * u;
  return { x: Math.max(zona.x0, Math.min(zona.x1 - w, q.x - w / 2)), y: q.y - h, w, h };
}

/**
 * Sobre qué cabeza va el nombre de quien sigue. En el último silencio, sobre la de esa persona de pie: quien se asusta salta, y con la suya
 * el nombre chocaba con la cara del ave y se iba arriba de ella, o no se veía justo cuando le tocaba la mirada.
 */
export const cabezaDelNombre = (i: number, enElUltimo: boolean): number => (enElUltimo ? DE_PIE - i : i);

/** Cuánto de una ficha puede quedar sobre alguien que sigue en vela, y sobre otra. */
const ROZA = 0.06;
/** Cuánto más cerca de su persona que de cualquier otra que duerme queda su ficha, en lo que mide de alto: si no, no se sabe de quién es. */
const MAS_CERCA = 0.25;
/** Cuánto se separa la ficha de su persona, en lo que mide de alto: ahí va la punta. */
const SEPARA = 0.3;
/**
 * Dónde va la ficha de quien ya duerme: debajo de su cuerpo o a un costado, donde no tape a nadie que siga en vela ni quede pegada a otra
 * persona que duerme (`tendidas`). `tenia` es el lugar en el que estaba, y solo se muda si ahí ahora molesta. Devuelve el número del
 * lugar y su caja, o null si en ninguno entra: mejor sin nombre, que la z ya dice que duerme, que encima o debajo de otra persona.
 */
export function fichaDeQuienDuerme(d: Pick<Dueno, "w" | "h"> & { readonly cuerpo: Caja }, enVela: readonly Pick<Dueno, "x" | "y" | "alto">[], otras: readonly Caja[], zona: { x0: number; y0: number; x1: number; y1: number }, tenia = -1, tendidas: readonly Caja[] = []): { lugar: number; caja: Caja } | null {
  const suyo = d.cuerpo, medio = suyo.x + suyo.w / 2, pies = suyo.y + suyo.h, aire = SEPARA * d.h;
  const donde = (k: number): Caja => {
    const [x, y] = ([[medio - d.w / 2, pies + aire], [medio - 0.86 * d.w, pies + aire], [medio - 0.14 * d.w, pies + aire], [suyo.x - aire - d.w, pies - d.h], [suyo.x + suyo.w + aire, pies - d.h]] as const)[k]!;
    return { x, y, w: d.w, h: d.h };
  };
  const sirve = (c: Caja): boolean => {
    if (c.x < zona.x0 || c.x + c.w > zona.x1 || c.y < zona.y0 || c.y + c.h > zona.y1) return false;
    const area = c.w * c.h;
    let tapa = 0;
    for (const o of enVela) tapa += montadas(c, { x: o.x - 0.26 * o.alto, y: o.y, w: 0.52 * o.alto, h: o.alto }) / area;
    const suya = aCuanto(c, suyo) + MAS_CERCA * d.h;
    return c01(tapa) <= ROZA && otras.every((o) => montadas(c, o) / area <= ROZA) && tendidas.every((o) => aCuanto(c, o) >= suya);
  };
  for (const k of tenia >= 0 ? [tenia, 0, 1, 2, 3, 4] : [0, 1, 2, 3, 4]) {
    const caja = donde(k);
    if (sirve(caja)) return { lugar: k, caja };
  }
  return null;
}

/** La punta de la ficha de quien duerme: entra un poco en su cuerpo, desde arriba o desde el costado. */
export function puntaDeQuienDuerme(c: Caja, cuerpo: Caja): Punta {
  const alMedio = cuerpo.x + cuerpo.w / 2;
  if (c.y >= cuerpo.y + cuerpo.h) return [Math.max(c.x + 0.14 * c.w, Math.min(c.x + 0.86 * c.w, alMedio)), c.y, alMedio, cuerpo.y + 0.7 * cuerpo.h];
  const y = c.y + c.h / 2, aLaDerecha = c.x > alMedio;
  return [aLaDerecha ? c.x : c.x + c.w, y, alMedio + (aLaDerecha ? 0.36 : -0.36) * cuerpo.w, y];
}

/** Cuánto asoma el nombre de quien duerme: de 0 a 1, si está asomando o yéndose, desde cuándo tiene lugar, y la hora de esta cuenta. */
export interface Asoma {
  readonly ve: number;
  readonly entra: boolean;
  readonly libre: number;
  readonly t: number;
}
/** Lo que tarda en asomar o en irse, y cuánto tiene que estar libre su lugar para que vuelva, en segundos. */
const ASOMA = 0.25, ESPERA = 0.3;
/** Cuánto asoma ahora, según si en este cuadro tiene dónde ponerse. Nunca se prende ni se apaga de golpe, y no titila con cada salto de los demás. */
export function asomar(antes: Asoma | undefined, hayLugar: boolean, t: number): Asoma {
  const a = antes && t >= antes.t ? antes : undefined, libre = hayLugar ? Math.min(t, a?.libre ?? t) : Infinity;
  const entra = hayLugar && (!a || a.entra || t - libre >= ESPERA);
  return { ve: c01((a?.ve ?? 0) + ((entra ? 1 : -1) * (t - (a?.t ?? t))) / ASOMA), entra, libre, t };
}
