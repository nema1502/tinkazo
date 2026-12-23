import { CUERPO } from "./carrera-marcha";
import { qDeSegundos, segundosDeQ } from "./carrera-ritmo";
import type { Plan as PlanFinal } from "./plan";

/**
 * La llegada pareja: los últimos tres segundos de la recta, puro.
 *
 * A tres segundos de la meta van adelante cuatro, y una es la ganadora (`grupoT3`, `carrera-marcha.ts`). Hasta ahora, de ahí a la meta la ganadora
 * subía a su lugar y se quedaba: a medio segundo la que iba primera ganaba tres de cada cuatro veces, así que la sala ya la había visto. Acá las
 * cuatro corren juntas, a menos de una cabeza una de otra, y se pasan entre ellas en un orden que **no mira quién gana** hasta el último medio
 * segundo: la que va primera a un segundo y medio y a medio segundo es cualquiera de las cuatro. Recién ahí la ganadora mete el hocico.
 *
 * Cómo se arma, en cuerpos respecto del frente común y en segundos desde `T - 3`:
 *
 * - **Del corte a medio segundo de la meta** (`JUNTAS`, `ULTIMO`): cada una sale del lugar y con la velocidad que traía y pasa por dos lugares de la
 *   fila, uno a un segundo y medio y otro a medio segundo, sorteados con un azar propio entre las cuatro. La velocidad con que llega al último
 *   lugar también sale solo del lugar: las de atrás vienen más rápido, justo lo que hace falta para llegar todas juntas a la línea. Nada de esto
 *   sabe quién gana.
 * - **El último medio segundo**: empuje parejo (la aceleración no cambia) hasta el lugar de la llegada. La ganadora, en la línea. Las otras tres, a un
 *   hocico, dos y tres (`MARGENES`), en el orden de siempre de una llegada pareja: la que venía de más atrás al 75 % llega segunda, así la mayor
 *   remontada del final no es de la ganadora más de lo que le toca.
 * - **Las demás finalistas** siguen de atrás, donde estaban, sin alcanzar a las cuatro.
 *
 * **Con varios premios** (`premiados`, los carriles en el orden de los premios) corre junta la final entera y se decide en el último segundo
 * (`ULTIMO_VARIOS`): las premiadas cruzan en su orden, a `PASO_DE_PREMIO` una de otra, y las demás detrás de la última. Con una sola, nada cambia.
 *
 * Ninguna aceleración pasa del tope de la marcha (`carrera-tope.ts` lo mira igual sobre la suma). Quién gana no cambia: cruza primera quien ya ganó.
 */

/** Cuántos segundos antes de la meta empieza. */
export const LLEGADA_PAREJA = 3;
/** A cuántos segundos de la meta pasan por cada lugar de la fila: el del medio y el último, desde donde se decide. */
export const JUNTAS = 1.5;
export const ULTIMO = 0.5;
/** Lo que separa a una de la que sigue en esos lugares, en cuerpos. Una cabeza mide un tercio de cuerpo: las cuatro entran en media. */
export const ENTRE_LUGARES = 0.045;
/** A cuánto de la línea queda el medio de la fila a medio segundo, si nadie empujara, y con qué velocidad viene el grupo. */
const FALTA = 0.1;
const ENVION = 0.12;
/** Cuánto de lo que le falta para emparejarse trae ya cada una en su velocidad a medio segundo de la meta: las de atrás vienen más rápido. */
const ALCANZA = 0.6;
/** Dónde quedan las otras tres cuando la ganadora cruza: el hocico más chico y el más grande de cada una, en cuerpos. */
export const MARGENES = [[0.1, 0.13], [0.135, 0.165], [0.17, 0.2]] as const;
/** Las que siguen de atrás: dónde queda la primera de ellas y cuánto hay entre una y otra. */
const DETRAS = 0.8;
const ENTRE_DETRAS = 0.2;

/** Lo más que empujan las cuatro hasta el último medio segundo, en cuerpos por segundo cada segundo. */
const EMPUJE = 0.9;

/** Con varios premios: cuántos segundos dura el envión de la llegada, que ordena a más llamas. */
export const ULTIMO_VARIOS = 1;
/** Con varios premios, lo que separa en la raya a una premiada de la que sigue, en cuerpos: cuantas más son, más juntas llegan. */
export const pasoDePremio = (premios: number): number => (premios <= 3 ? 0.15 : premios <= 5 ? 0.1 : 0.08);
/** Con varios premios: a cuánto de la última premiada llega la primera sin premio, y cuánto hay entre las que siguen. */
export const TRAS_LOS_PREMIOS = 0.12;
const ENTRE_LAS_DEMAS = 0.04;

type Tramo = { desde: number; x: number; v: number; a: number; j: number };
/** Un camino por tramos de tercer grado: desde `desde`, el lugar, la velocidad, la aceleración y cuánto cambia la aceleración. */
type Camino = readonly Tramo[];

const lugarEn = (c: Camino, s: number): number => {
  let tr = c[0] as Tramo;
  for (const x of c) if (s >= x.desde) tr = x;
  const u = Math.max(0, s - tr.desde);
  return tr.x + u * (tr.v + u * (tr.a / 2 + (u * tr.j) / 6));
};

/** El tramo que va de un lugar a otro en `h` segundos, con la velocidad de salida y la de llegada. */
function entreDos(desde: number, h: number, x0: number, v0: number, x1: number, v1: number): Tramo {
  const d = (x1 - x0) / h;
  const a = (6 * d - 4 * v0 - 2 * v1) / h;
  return { desde, x: x0, v: v0, a, j: (2 * (v1 - v0 - a * h)) / (h * h) };
}

/** `n` lugares barajados. */
function lugares(n: number, rng: () => number): number[] {
  const xs = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [xs[i], xs[j]] = [xs[j] as number, xs[i] as number];
  }
  return xs;
}

/**
 * Cambia los últimos tres segundos de `base` por la llegada pareja. `rng` es un azar propio: las otras capas no se mueven. Sin grupo de punta (la carrera
 * nueva, una sola finalista) devuelve el mismo plan.
 */
export function conLlegadaPareja(base: PlanFinal, rng: () => number, premiados: readonly number[] = []): PlanFinal {
  const grupo = base.marcha?.grupoT3;
  if (!grupo || grupo.length < 2) return base;
  const varios = premiados.length > 1, ultimo = varios ? ULTIMO_VARIOS : ULTIMO;
  const { foto } = base, T = segundosDeQ(1, foto), t0 = T - LLEGADA_PAREJA, w = base.story.winner;
  const en = (k: number, t: number): number => {
    const q = qDeSegundos(t, foto);
    return (base.pos(k, q) - q) / CUERPO;
  };
  const h1 = LLEGADA_PAREJA - JUNTAS, h2 = JUNTAS - ultimo, D = 1 / 60;
  // Lo que cada una trae al corte: el lugar y la velocidad de antes, nunca la de después.
  const sale = base.lanes.map((_, k) => {
    const x = en(k, t0);
    return { x, v: (3 * x - 4 * en(k, t0 - D) + en(k, t0 - 2 * D)) / (2 * D) };
  });
  const n = grupo.length, medio = (n - 1) / 2;
  // En el orden de los carriles, para que el sorteo no sepa cuál de las del grupo es la primera de la lista.
  const juntas = [...grupo].sort((a, b) => a - b);
  const enMedio = lugares(n, rng), alFinal = lugares(n, rng);
  const corre = (i: number): number => (medio - i) * ENTRE_LUGARES;
  // Dónde se juntan: donde estarían en promedio si nadie empujara, así ninguna frena ni se apura de más.
  const centro = juntas.reduce((s, k) => s + (sale[k] as { x: number }).x + ((sale[k] as { v: number }).v * h1) / 2, 0) / n;
  const caminos: Camino[] = [];
  // El orden de llegada de las otras: primero la que venía de más atrás al 75 %.
  const q75 = 0.75, detras = juntas.filter((k) => k !== w).sort((a, b) => base.pos(a, q75) - base.pos(b, q75));
  const llega = new Map<number, number>([[w, 0]]), paso = pasoDePremio(premiados.length);
  if (varios) {
    premiados.forEach((k, i) => llega.set(k, -paso * i));
    detras.filter((k) => !llega.has(k)).forEach((k, i) => llega.set(k, -paso * (premiados.length - 1) - TRAS_LOS_PREMIOS - ENTRE_LAS_DEMAS * i));
  } else detras.forEach((k, i) => {
    const [a, b] = MARGENES[Math.min(i, MARGENES.length - 1)] as readonly [number, number];
    llega.set(k, -(a + (b - a) * rng()));
  });
  /** Los dos primeros tramos de cada una, apretando la fila del medio lo que diga `aprieta` (de 0, cada una por su camino, a 1). */
  const hastaElUltimo = (aprieta: number): Tramo[][] => juntas.map((k, i) => {
    const { x: x0, v: v0 } = sale[k] as { x: number; v: number };
    const o2 = corre(alFinal[i] as number);
    const x2 = -FALTA - ENVION * ultimo + o2, v2 = ENVION - (ALCANZA * o2) / ultimo;
    const suelta = lugarEn([entreDos(0, h1 + h2, x0, v0, x2, v2)], h1);
    const x1 = suelta + (centro + corre(enMedio[i] as number) - suelta) * aprieta;
    // La velocidad con que pasa por el medio: la que no cambia el empuje de golpe.
    const v1 = ((6 * (x2 - x1)) / (h2 * h2) - (2 * v2) / h2 + (6 * (x1 - x0)) / (h1 * h1) - (2 * v0) / h1) / (4 / h1 + 4 / h2);
    return [entreDos(0, h1, x0, v0, x1, v1), entreDos(h1, h2, x1, v1, x2, v2)];
  });
  const empuja = (cs: Tramo[][]): number => Math.max(...cs.flatMap(([a, b]) => [a, b].flatMap((tr, i) => [Math.abs((tr as Tramo).a), Math.abs((tr as Tramo).a + (tr as Tramo).j * (i ? h2 : h1))])));
  // Se aprieta todo lo que deja el tope, las cuatro igual. Mira solo lo que traían y el sorteo: tampoco sabe quién gana.
  let hasta = hastaElUltimo(1);
  for (let a = 0.9; a > -0.01 && empuja(hasta) > EMPUJE; a -= 0.1) hasta = hastaElUltimo(Math.max(0, a));
  juntas.forEach((k, i) => {
    const o2 = corre(alFinal[i] as number), x3 = llega.get(k) as number;
    const x = -FALTA - ENVION * ultimo + o2, v = ENVION - (ALCANZA * o2) / ultimo;
    caminos[k] = [...(hasta[i] as Tramo[]), { desde: LLEGADA_PAREJA - ultimo, x, v, a: (2 * (x3 - x - v * ultimo)) / (ultimo * ultimo), j: 0 }];
  });
  // Las demás, en el orden que traían, hasta su lugar de atrás: sin prisa, soltando el empuje de a poco.
  const orden = base.lanes.map((_, k) => k).filter((k) => !grupo.includes(k)).sort((a, b) => (sale[b] as { x: number }).x - (sale[a] as { x: number }).x);
  orden.forEach((k, i) => {
    const { x, v } = sale[k] as { x: number; v: number }, h = LLEGADA_PAREJA;
    const a = (3 * (-DETRAS - ENTRE_DETRAS * i - x - v * h)) / (h * h);
    caminos[k] = [{ desde: 0, x, v, a, j: -a / h }];
  });
  const pos = (k: number, q: number): number => {
    const t = segundosDeQ(q, foto);
    return t <= t0 ? base.pos(k, q) : q + lugarEn(caminos[k] as Camino, t - t0) * CUERPO + k * 1e-9;
  };
  return { ...base, pos };
}
