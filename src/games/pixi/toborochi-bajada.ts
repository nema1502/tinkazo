import { aMundo, bajada, distanciaDe } from "../tres/toborochi-3d-mapa";
import { enElPiso, puntoDe, radioCon, rondaDe, type Geo, type Lugar, type LugarEnLaRonda } from "./toborochi-arbol";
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

/** Cuánto da vuelta la cámara en los primeros segundos de la fiesta (`tomaDe`, `tres/fiesta/pasos.ts`): quien está atrás se corre en la pantalla. */
const GIROS = [0, 0.1, 0.2] as const;
/** Lo que mide de alto alguien, en radios de su flor, con algo de aire: en el 3D mide dos. */
const DE_ALTO = 2.1;

/**
 * La tarima de quien ganó, vista desde el árbol y en píxeles del mundo: su medio está a `z` del tronco, justo adelante de él, y mide
 * `radio`. `alto` es lo que mide quien ganó arriba de ella, y `n`, cuántas personas hay en la lista. La fiesta la pone con esta misma cuenta
 * (`deFiesta`, `tres/toborochi-3d.ts`).
 */
export function tarimaDeUno(g: Geo, n: number): { z: number; radio: number; alto: number } {
  const alto = radioCon(g, 2) * DE_ALTO, D = distanciaDe(g.h);
  return { z: Math.max(0, ...rondaDe(g, Math.max(0, n - 1)).map((l) => aMundo(g, D, l.x, l.y, 0).Z)) + alto * 1.4, radio: (31 / 56) * alto, alto };
}

/**
 * A dónde baja, después del golpe, quien llegó al final y no salió: a un lugar libre de la ronda, afuera de la tarima y nunca delante de
 * ella, donde quien ganó no le tape la cara. De su lado si se puede. Si son varios, se reparten a un lado y al otro.
 */
export function lugarDeQuienNoSalio(d: Datos, g: Geo, i: number): { x: number; y: number } {
  const cuantos = d.tCae.filter((c) => Number.isFinite(c)).length, ronda = rondaDe(g, cuantos), D = distanciaDe(g.h), tarima = tarimaDeUno(g, d.n);
  const mide = g.r * enElPiso(g, cuantos) * DE_ALTO, r = mide / DE_ALTO, u = 56 / tarima.alto, frente = Math.max(g.suelo, ...ronda.map((l) => l.y));
  // La cámara de la fiesta, más o menos y en las unidades del muñeco: a cuánto está de la tarima, y el medio ancho que se ve ahí.
  const lejos = g.w < g.h ? 480 : 310, borde = g.w < g.h ? 52 : 140;
  const visto = (x: number, y: number): { x: number; y: number; X: number; Z: number; mira: { f: number; v: number }[] } => {
    const q = aMundo(g, D, x, y, 0), X = q.X - g.cx, Z = q.Z - tarima.z;
    const mira = GIROS.map((a) => {
      const f = lejos / Math.max(lejos * 0.5, lejos - (Z * Math.cos(a) + X * Math.sin(a)) * u);
      return { f, v: (X * Math.cos(a) - Z * Math.sin(a)) * u * f };
    });
    return { x, y, X, Z: q.Z, mira };
  };
  const cerca = ronda.filter((l) => l.y > frente - 3.2 * r).map((l) => visto(l.x, l.y)), suyos = d.arriba.filter((q) => !d.ganan.includes(q)), talla = mide * u;
  let lugar = { x: g.cx, y: frente };
  for (const [m, q] of suyos.slice(0, Math.max(0, suyos.indexOf(i)) + 1).entries()) {
    const lado = (puntoDe(g, d.lugar[q] as Lugar).x < g.cx ? -1 : 1) * (m % 2 ? -1 : 1);
    let mejor: ReturnType<typeof visto> | null = null, menos = Infinity;
    for (let y = Math.max(g.suelo + 0.1 * r, frente - 2 * r); y <= frente + 1.1 * g.r; y += 0.25 * r) for (let x = 1.1 * r; x <= g.w - 1.1 * r; x += Math.max(0.25 * r, g.w / 90)) {
      const a = visto(x, y);
      if (a.Z > tarima.z || Math.hypot(a.X, a.Z - tarima.z) < tarima.radio + 0.3 * mide || Math.abs(x - g.cx) < 1.5 * r) continue;
      if (cerca.some((c) => Math.hypot(c.X - a.X, c.Z - a.Z) < 0.55 * mide || Math.hypot(c.x - x, c.y - y) < 1.05 * r)) continue;
      // Lo que se le tapa, lo que se sale del cuadro, y lo que se pisa con la cara de otra persona.
      let cuesta = Math.sign(a.X) === lado ? 0 : 3;
      for (const [k, { f, v }] of a.mira.entries()) {
        if (cuesta >= menos) break;
        const media = 0.2 * talla * f, tapa = Math.max(0, 27 + media - Math.abs(v)), sale = Math.max(0, Math.abs(v) + 0.27 * talla * f - borde);
        cuesta += tapa + 0.7 * sale + 0.01 * Math.abs(v) + 0.33 * cerca.reduce((s, c) => s + Math.max(0, 2 * media - Math.abs(c.mira[k]!.v - v)), 0);
      }
      if (cuesta < menos) (menos = cuesta), (mejor = a);
    }
    lugar = mejor ? { x: mejor.x, y: mejor.y } : { x: g.cx + lado * (g.w / 2 - 1.2 * r), y: Math.max(g.suelo + 0.1 * r, frente - 0.5 * r) };
    cerca.push(visto(lugar.x, lugar.y));
  }
  return lugar;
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
