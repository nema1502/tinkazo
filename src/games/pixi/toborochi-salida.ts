import type { Datos } from "./toborochi-plan";

/**
 * Cómo se cuenta que alguien se va del árbol, en tres tiempos que se entienden sin leer y sin sonido: su flor se afloja con la persona
 * agarrándose y su nombre a la vista, se suelta con un estallido de pétalos y baja de paracaídas mientras todos la miran, y ya en el
 * pasto queda con la flor de sombrero, su nombre rosado y su lugar vacío en la copa.
 *
 * A quién, a qué hora y cuánto tarda lo dice el plan: acá no se decide ni se mueve nada. Puro: se prueba en Node.
 */

/** Cuánto antes de soltarse se le empieza a aflojar la flor, en segundos. */
export const AVISA = 0.65;
/** Cuántos nombres de los que se van se leen siempre a la vez. Con mucha gente en un celular cada quien mide poco, y tres fichas juntas no eran de nadie: va una. */
export const seNombran = (n: number, retrato: boolean): number => (retrato && n > 24 ? 1 : 3);
/** Hasta cuánto después de soltarse se puede confundir con quien sigue en la copa, y el rato más corto en que vale la pena mostrar un nombre, en segundos. */
const SE_SEPARA = 0.4, RATO = 0.7;

const suave = (v: number): number => {
  const x = Math.max(0, Math.min(1, v));
  return x * x * (3 - 2 * x);
};

/** Cuánto se le aflojó la flor a la persona `i`, de 0 a 1. A quien no se va nunca se le afloja, y a quien ya se soltó, tampoco. */
export function sueltaEn(d: Pick<Datos, "tCae">, i: number, t: number): number {
  const cae = d.tCae[i] as number;
  return t < cae - AVISA || t >= cae ? 0 : suave((t - cae + AVISA) / 0.4);
}

/** Quiénes parece que se van y se quedan: la flor que cuelga de un hilo y la que se engancha más abajo. Mientras dura el susto también se leen. */
export function aguantanEn(d: Pick<Datos, "hilos" | "engancha">, t: number): number[] {
  const van = d.hilos.filter((h) => t >= h.t0 && t < h.t1).map((h) => h.quien), e = d.engancha;
  if (e && t >= e.t - 0.25 && t < e.t + 1.1 && !van.includes(e.quien)) van.push(e.quien);
  return van;
}

/** Quiénes se están yendo en `t`, en orden: desde que se les afloja la flor hasta un rato después de pisar el pasto. */
export function seVanEn(d: Pick<Datos, "tCae" | "durCaida">, t: number, despues = 0.6): number[] {
  return d.tCae
    .map((cae, i) => ({ i, cae }))
    .filter(({ i, cae }) => t >= cae - AVISA && t < cae + (d.durCaida[i] as number) + despues)
    .sort((a, b) => a.cae - b.cae || a.i - b.i)
    .map((q) => q.i);
}

/**
 * Si se leen los nombres de quienes siguen arriba. Se callan solo mientras se pueden confundir con el de quien se va: desde que se le
 * afloja la flor hasta que ya está lejos de la copa. Mientras baja se vuelven a leer: por ellos grita la sala. Entre dos salidas muy
 * seguidas no asoman, que sería un parpadeo.
 */
export function seLeenLosDeArriba(d: Pick<Datos, "tCae">, t: number): boolean {
  let antes = -Infinity, despues = Infinity;
  for (const cae of d.tCae) {
    if (!Number.isFinite(cae)) continue;
    const desde = cae - AVISA, hasta = cae + SE_SEPARA;
    if (t >= desde && t < hasta) return false;
    if (hasta <= t) antes = Math.max(antes, hasta);
    else despues = Math.min(despues, desde);
  }
  return despues - antes >= RATO;
}
