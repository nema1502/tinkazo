/**
 * Ruleta: la luz que sale de la flecha y visita a todos. Puro, para probarlo en Node.
 *
 * Sale solo de por dónde va la rueda y a qué velocidad (`pos` y `speed` de `wheel-motion.ts`): no sabe quién gana. Rápido, la luz es
 * pareja para todos. Cuando la rueda frena se va juntando, y a paso de hombre está en una sola persona, la que tiene la flecha
 * encima. Cerca del borde del gajo se asoma a quien sigue: se ve la duda.
 */

const liso = (p: number): number => {
  const q = Math.max(0, Math.min(1, p));
  return q * q * (3 - 2 * q);
};
const mod = (a: number, m: number): number => ((a % m) + m) % m;

/** Con qué acercamiento entra la cámara en el 3D: de ahí a la toma general mientras la rueda carga. */
export const ENTRA_EN = 0.87;
/** Lo que se acerca la cámara del 3D en el último tramo en una pantalla ancha, y a qué altura mira, en radios: desde ahí se ve la gente que la luz visita. */
export const ACERCA = 1.2;
export const MIRA_ARRIBA = 0.28;

/** Cuántas personas van en cada fila de las gradas en una pantalla parada: pocas, para que el nombre de cada una se lea. */
export const porFila = (n: number): number => (n <= 12 ? 4 : n <= 15 ? 5 : 6);

/** Desde cuántos gajos por segundo real la luz es pareja, y desde cuántos para abajo está en una sola. */
export const PAREJA_DESDE = 3;
export const UNA_DESDE = 1.5;
/** Cuánta luz le llega a cada una cuando es pareja. */
export const LUZ_PAREJA = 0.8;
/** Desde qué parte del gajo la luz se asoma al que sigue, cuánto llega en el borde y en qué parte del nuevo termina de pasar. */
export const SE_ASOMA = 0.7;
export const EN_EL_BORDE = 0.5;
export const TERMINA_DE_PASAR = 0.12;

/** Cuánto está junta la luz, de 0 (pareja para todos) a 1 (en una sola). `real`: gajos por segundo real. */
export const cuantoSeJunta = (real: number): number => liso((PAREJA_DESDE - real) / (PAREJA_DESDE - UNA_DESDE));

/** La luz de una flecha cuando está junta: en qué gajo cae, a cuál se asoma y cuánto le da a cada uno. */
export interface LuzDeFlecha {
  gajo: number;
  otro: number;
  /** Cuánto le da al gajo de la flecha, de 0,5 a 1, y cuánto al otro, de 0 a 0,5: juntas dan siempre 1. */
  en: number;
  alOtro: number;
}

/** `s`: por dónde va la flecha, en gajos de la rueda. */
export function luzDeFlecha(s: number, segs: number): LuzDeFlecha {
  const base = Math.floor(s), f = s - base;
  if (f < TERMINA_DE_PASAR) {
    const alOtro = EN_EL_BORDE * (1 - liso(f / TERMINA_DE_PASAR));
    return { gajo: mod(base, segs), otro: mod(base - 1, segs), en: 1 - alOtro, alOtro };
  }
  const alOtro = EN_EL_BORDE * liso((f - SE_ASOMA) / (1 - SE_ASOMA));
  return { gajo: mod(base, segs), otro: mod(base + 1, segs), en: 1 - alOtro, alOtro };
}

/**
 * Cuánta luz tiene cada unidad (una persona, o el grupo de un gajo), de 0 a 1, con una flecha o con varias. `unidadDe` dice de quién
 * es cada gajo. Nadie tiene más que quien está bajo una flecha.
 */
export function luzDeCadaUna(o: { flechas: readonly number[]; segs: number; unidades: number; unidadDe: (gajo: number) => number; real: number }): number[] {
  const j = cuantoSeJunta(o.real), sale = new Array<number>(o.unidades).fill(LUZ_PAREJA * (1 - j));
  const suma = (gajo: number, cuanto: number): void => {
    const u = o.unidadDe(gajo);
    sale[u] = Math.max(sale[u] ?? 0, LUZ_PAREJA * (1 - j) + j * cuanto);
  };
  for (const s of o.flechas) {
    const l = luzDeFlecha(s, o.segs);
    suma(l.gajo, l.en);
    if (l.alOtro > 0) suma(l.otro, l.alOtro);
  }
  return sale;
}

/**
 * La primera vuelta: cuántos gajos tiene que andar la rueda para que la flecha llegue a cada unidad, desde donde arrancó. A quien tiene
 * varios gajos lo visita en el primero que pasa. Quien ya está debajo al arrancar, enseguida.
 */
export function primeraVisita(o: { arranque: number; segs: number; unidades: number; unidadDe: (gajo: number) => number }): number[] {
  const sale = new Array<number>(o.unidades).fill(Infinity), base = Math.floor(o.arranque);
  for (let k = 0; k < o.segs; k++) {
    const u = o.unidadDe(mod(base + k, o.segs));
    if (sale[u] === Infinity) sale[u] = Math.max(0.02, base + k - o.arranque);
  }
  return sale;
}
