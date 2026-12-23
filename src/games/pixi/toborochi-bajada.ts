import { bajada } from "../tres/toborochi-3d-mapa";
import { puntoDe, rondaDe, type Geo, type Lugar, type LugarEnLaRonda } from "./toborochi-arbol";
import type { Datos } from "./toborochi-plan";

/** Por dónde baja cada persona, puro: a qué lugar de la ronda va y qué carril usa para no cruzarse con quien baja a la vez. */

const suave = (v: number): number => {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
};

/** El lugar de cada persona en la ronda: el más cercano a donde cae, entre los que le tocan a su ráfaga, de atrás para adelante. */
export function lugaresEnLaRonda(d: Datos, g: Geo): (LugarEnLaRonda | null)[] {
  const salida = new Array<LugarEnLaRonda | null>(d.n).fill(null), todos = rondaDe(g, d.tCae.filter((c) => Number.isFinite(c)).length);
  let van = 0;
  for (const o of d.olas) {
    const suyos = todos.slice(van, van + o.cae.length).sort((a, b) => a.x - b.x || a.fila - b.fila);
    van += o.cae.length;
    [...o.cae].sort((a, b) => puntoDe(g, d.lugar[a] as Lugar).x - puntoDe(g, d.lugar[b] as Lugar).x || a - b).forEach((q, m) => (salida[q] = suyos[m] ?? null));
  }
  return salida;
}

/** Qué tan rápido sale cada quien para adelante, en radios de flor por bajada entera. */
const SALE = 14;
/** Desde cuánto a lo ancho y a lo alto dos que bajan a la vez se tocarían, en radios de flor, y hasta qué parte de la bajada se mira. */
const CERCA = { x: 1.3, y: 2.6 } as const, HASTA = 0.8;

/** Con más que estas cada una mide unos pocos píxeles: no se nota quién cruza a quién, y mirar todas las parejas trabaría el arranque. */
const MUCHAS = 400;

/**
 * En qué carril baja cada quien. En una ráfaga se sueltan varios casi juntos, y los caminos se cruzan: a quienes se cruzarían les
 * toca un carril distinto, uno más adelante que el otro (el 3D los separa a lo hondo). Quien está sentado más atrás (`hondo`, el fondo
 * de cada flor) o se suelta después va más atrás también al bajar: así nadie pasa a través de otro para llegar a su carril.
 */
export function carrilesDe(d: Datos, g: Geo, ronda: readonly (LugarEnLaRonda | null)[], hondo: readonly number[]): number[] {
  /** Qué tan adelante está cada uno mientras salen: por su flor, y porque quien se soltó antes ya avanzó. */
  const adelanto = (i: number): number => (hondo[i] ?? 0) - (SALE * g.r * (d.tCae[i] as number)) / (d.durCaida[i] as number);
  const carril = new Array<number>(d.n).fill(0), bajan = Array.from({ length: d.n }, (_, i) => i).filter((i) => ronda[i]).sort((a, b) => adelanto(a) - adelanto(b) || a - b);
  if (bajan.length > MUCHAS) return carril;
  const sueltan = d.lugar.map((l) => puntoDe(g, l as Lugar));
  const en = (i: number, t: number): { x: number; y: number } => {
    const de = sueltan[i] as { x: number; y: number }, a = ronda[i] as LugarEnLaRonda, v = (t - (d.tCae[i] as number)) / (d.durCaida[i] as number);
    return { x: de.x + (a.x - de.x) * suave(v / 0.75), y: de.y + (a.y - de.y) * bajada(v) };
  };
  /** Van de un costado al otro sin salirse de ese tramo: si los de dos no se tocan, no hay nada que mirar. */
  const tramo = (i: number): [number, number] => {
    const x = (sueltan[i] as { x: number }).x, a = (ronda[i] as LugarEnLaRonda).x;
    return [Math.min(x, a), Math.max(x, a)];
  };
  const seCruzan = (a: number, b: number): boolean => {
    const [a0, a1] = tramo(a), [b0, b1] = tramo(b);
    if (a0 - b1 > CERCA.x * g.r || b0 - a1 > CERCA.x * g.r) return false;
    const desde = Math.max(d.tCae[a] as number, d.tCae[b] as number), hasta = Math.min(...[a, b].map((i) => (d.tCae[i] as number) + HASTA * (d.durCaida[i] as number)));
    for (let t = desde; t < hasta; t += 0.05) {
      const p = en(a, t), q = en(b, t);
      if (Math.abs(p.x - q.x) < CERCA.x * g.r && Math.abs(p.y - q.y) < CERCA.y * g.r) return true;
    }
    return false;
  };
  bajan.forEach((b, m) => (carril[b] = Math.max(-1, ...bajan.slice(0, m).filter((a) => seCruzan(a, b)).map((a) => carril[a] as number)) + 1));
  return carril;
}
