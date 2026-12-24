import { RAYOS, type Rayo } from "../tres/guajojo-3d-mapa";
import { cabeceoDe, miradaDe, type Ciclo, type Datos, type Tambaleo } from "./guajojo-plan";

/**
 * Cómo se cuenta que a alguien se le apagó la vela, en tres tiempos que se entienden sin leer y sin sonido:
 *
 * 1. a quién le toca: la mirada pasa por todas las hojas, encuentra a quien se está durmiendo y se clava ahí, con un rayo para cada quien;
 * 2. qué le pasa: el ave abre las alas y con un aletazo manda el soplo por el rayo, que llega justo cuando el plan apaga esa vela;
 * 3. ya no juega: se desploma en su hoja, y desde ahí duerme hasta que amanece.
 *
 * No decide nada ni mueve la hora de nada: quién se duerme, cuándo y cuánto dura cada silencio salen del plan. Acá solo se apura la
 * pasada de la mirada, para que al final quede un rato clavada en quien sale, y no en la punta vacía de la laguna. En el último
 * silencio la mirada se clava igual en cada quien que queda, hasta el soplo: nada dice antes de tiempo quién gana. Puro: se prueba en Node.
 */

/** Cuánto antes de que se apague la primera vela la mirada deja de pasar y se clava, en segundos. */
export const CLAVA = 0.7;
/** Lo que tarda el soplo en bajar por el rayo. */
export const SOPLO = 0.26;
/** Cuánto tarda en clavarse, y cuánto queda iluminado quien se durmió. */
const LLEGA = 0.22, QUEDA = 0.45;
/** Cuánto después de empezar a clavarse la mirada aparece el nombre: antes, la luz todavía pasaba por otra persona. */
const SE_NOMBRA = 0.16;

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => {
  const x = c01(v);
  return x * x * (3 - 2 * x);
};

const silencioEn = (d: Datos, t: number): Ciclo | null => d.ciclos.find((c) => t >= c.tSil0 && t < c.t1 + 0.6) ?? null;
/** La pasada de un silencio en el que sale gente: cuándo empieza y termina en el plan, y cuándo termina a la vista. */
function pasada(c: Ciclo): { t0: number; t1: number; fin: number } | null {
  if (c.ultimo || !c.victimas.length) return null;
  return { t0: c.mirada[0]!.t0, t1: c.mirada[c.mirada.length - 1]!.t1, fin: c.tCrac0 - CLAVA };
}

/** A qué hora del plan corresponde la mirada que se ve en `t`: la pasada va más rápido y termina antes. En lo demás es la misma. */
export function horaDeLaMirada(d: Datos, t: number): number {
  const c = silencioEn(d, t), p = c && pasada(c);
  if (!p || t <= p.t0 || t >= c.t1) return t;
  return t < p.fin ? p.t0 + ((t - p.t0) * (p.t1 - p.t0)) / (p.fin - p.t0) : Math.max(t, p.t1);
}

/** Dónde se ve la mirada y cuánto abre los ojos el ave. */
export function miradaALaVista(d: Datos, t: number): { x: number; abierto: number } | null {
  const real = miradaDe(d, t), m = real && miradaDe(d, horaDeLaMirada(d, t));
  return real && { x: (m ?? real).x, abierto: real.abierto };
}

/** Desde cuándo está clavada la mirada en quien sale en ese silencio. */
const seClava = (c: Ciclo, i: number): number => (c.ultimo ? (c.tambaleos.find((e) => e.cae && e.quien === i)?.t0 ?? c.tCrac0) : c.tCrac0 - CLAVA);
/** Se detuvo en alguien que después aguanta: el susto, y cada quien en el último silencio. */
const seDetiene = (c: Ciclo, e: Tambaleo): boolean => !e.cae && (c.ultimo || (c.mirada.length > 1 && c.destacado?.quien === e.quien));

/**
 * Cuánto tiene la mirada clavada encima alguien, de 0 a 1. Hasta el soplo es igual para quien se duerme y para quien aguanta. A quien se
 * durmió lo sigue iluminando un momento, para que se vea quién fue.
 */
export function clavadaEn(d: Datos, i: number, t: number): number {
  const c = silencioEn(d, t);
  if (!c) return 0;
  let k = 0;
  const j = c.victimas.indexOf(i);
  if (j >= 0) k = suave((t - seClava(c, i)) / LLEGA) * (1 - suave((t - c.tCae[j]! - QUEDA) / 0.5));
  const h = horaDeLaMirada(d, t);
  for (const e of c.tambaleos) if (e.quien === i && seDetiene(c, e)) k = Math.max(k, suave((h - e.t0) / LLEGA) * (1 - suave((h - e.t1) / 0.3)));
  return k;
}

/** Cuánto cabecea a la vista: empieza cuando la alcanza la mirada, y se le pasa del susto cuando se le clava. */
export const cabeceaALaVista = (d: Datos, i: number, t: number): number => cabeceoDe(d, i, horaDeLaMirada(d, t)) * (1 - clavadaEn(d, i, t));

/**
 * Los rayos clavados en `t`, en `en`. Devuelve cuántos hay: 0 mientras la mirada pasa. Donde se detiene en alguien que aguanta también
 * hay uno, igual al de quien se duerme hasta el soplo: si no, en el último silencio el rayo decía quién gana.
 */
export function rayosEn(d: Datos, t: number, en: Rayo[]): number {
  const c = silencioEn(d, t);
  if (!c) return 0;
  const n = c.victimas.length, van = Math.min(n, RAYOS), h = horaDeLaMirada(d, t);
  let hay = 0;
  for (const e of c.tambaleos) {
    if (hay >= RAYOS || h < e.t0 || !seDetiene(c, e)) continue;
    const r = en[hay]!;
    r.i = e.quien;
    r.va = suave((h - e.t0) / LLEGA);
    r.luz = 1 - suave((h - e.t1) / 0.3);
    r.soplo = -1;
    if (r.luz > 0) hay++;
  }
  for (let k = 0; k < van; k++) {
    // Con más que rayos, repartidos de una punta a la otra.
    const j = van === n ? k : Math.round((k * (n - 1)) / (van - 1)), i = c.victimas[j]!, cae = c.tCae[j]!, desde = seClava(c, i);
    if (t < desde || hay >= RAYOS) continue;
    const r = en[hay]!, s = (t - (cae - SOPLO)) / SOPLO;
    r.i = i;
    r.va = suave((t - desde) / LLEGA);
    r.luz = 1 - suave((t - cae - 0.1) / 0.4);
    r.soplo = s > 0 && s < 1.6 ? s : -1;
    if (r.luz > 0) hay++;
  }
  return hay;
}

/** Las alas: cuánto las abre, de 0 a 1, y el aletazo, de -1 atrás a 1 adelante. */
export function alasEn(d: Datos, t: number): { abre: number; bate: number } {
  const c = silencioEn(d, t);
  if (!c || !c.victimas.length) return CERRADAS;
  const sale = c.tCae[0]! - SOPLO, cierra = 1 - suave((t - (c.t1 - 0.3)) / 0.5);
  // En el último silencio las tiene a medio abrir desde el principio, mire a quien mire, y termina de abrirlas recién para soplar.
  const abre = c.ultimo ? 0.45 * suave((t - c.tSil0 - 0.4) / 0.6) + 0.55 * suave((t - sale + 0.36) / 0.3) : suave((t - (c.tCrac0 - CLAVA)) / 0.3);
  const atras = suave((t - sale + 0.34) / 0.26), pega = suave((t - sale + 0.05) / 0.16), vuelve = suave((t - sale - 0.2) / 0.4);
  return { abre: abre * cierra, bate: (2 * pega - atras) * (1 - vuelve) };
}
const CERRADAS = { abre: 0, bate: 0 } as const;

/** Cuánto se lee el nombre de quien salió después de dormirse, en segundos. */
export const SE_LEE = 1.3;
/**
 * El silencio del que se está contando quién sale: desde que la mirada se clava hasta que ya se leyeron sus nombres. En ese rato no se
 * lee ningún otro: el nombre de quien sigue, encima, se tomaba por el de quien se dormía. El último silencio va aparte.
 */
export const salidaEn = (d: Pick<Datos, "ciclos">, t: number): Ciclo | null =>
  d.ciclos.find((c) => !c.ultimo && c.victimas.length > 0 && t >= c.tCrac0 - CLAVA && t < Math.max(...c.tCae) + SE_LEE) ?? null;

/**
 * De quiénes se dice el nombre en este momento: desde que se les clava la mirada. En el último silencio, recién cuando se duermen. Si son
 * muchos, los `van` primeros: siempre los mismos, y no otros nombres a medida que se van esos.
 */
export function nombradosEn(c: Ciclo, t: number, dura: number, van = Infinity): number[] {
  return c.victimas.filter((_, j) => j < van && t >= (c.ultimo ? c.tCae[j]! : c.tCrac0 - CLAVA + SE_NOMBRA) && t < c.tCae[j]! + dura);
}
