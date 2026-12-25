/**
 * La ruta del viaje al juego (#626): qué postal se ve en cada segundo de Falta un momento y adónde llega en Ya casi.
 *
 * Es puro: sin DOM, sin reloj y sin azar. Sale de tres cosas que la sala y cada celular ya comparten:
 * - la ronda sellada, que es pública desde el sello y no dice nada de quién gana (eso sale de su firma, que todavía no
 *   existe),
 * - el juego que de verdad se juega, que decide la llegada,
 * - y los segundos que faltan, los mismos que deciden entre Falta un momento y Ya casi.
 *
 * El paseo es un lazo de hasta seis postales, la mitad de Santa Cruz y alternadas, que nunca muestra la llegada. Su
 * orden cambia de un sorteo a otro sin un orden que se aprenda: con pocas escenas puede repetirse.
 *
 * Para sumar lugares (los nueve departamentos y más de Latinoamérica) alcanza con agregar su id a su región y a
 * `HECHAS` cuando su escena exista: la lógica no cambia.
 */

/** Cada cuántos segundos cambia la postal. */
export const POSTAL_S = 8;
/** Cuántas postales tiene el lazo como mucho. */
export const POSTALES = 6;
/** Desde cuántos segundos es Ya casi. Es el mismo de `pasos.ts` (una prueba lo exige): acá no se importa, para que siga puro. */
export const CASI_S = 5;
/** Con cuántos segundos por delante en la postal todavía cruzan las parabas al abrir la espera. */
export const PARABAS_MIN_S = 3;

/** Las escenas de Santa Cruz. */
export const SANTA_CRUZ = ["carreton", "toborochi", "comparsa", "curichi"] as const;
/** Las escenas del resto de Bolivia. */
export const BOLIVIA = ["cordillera", "monte", "uyuni", "calorcko", "titicaca", "victoria"] as const;
/** Las escenas de Latinoamérica. */
export const LATINOAMERICA = ["patio", "fiesta", "feria", "candombe"] as const;

export type EscenaId = (typeof SANTA_CRUZ)[number] | (typeof BOLIVIA)[number] | (typeof LATINOAMERICA)[number];

/** Las escenas que ya están dibujadas. */
export const HECHAS: readonly EscenaId[] = ["carreton", "toborochi", "comparsa", "cordillera", "patio", "fiesta"];

/** La llegada de todo juego sin lugar propio: el carretón. */
export const LLEGADA_DE_SIEMPRE: EscenaId = "carreton";

/** El lugar de cada juego que tiene el suyo. Los demás llegan al carretón. */
export const ARRIBOS: Readonly<Record<string, EscenaId>> = {
  race: "cordillera",
  // La carrera de noche llega adonde llega la carrera.
  salar: "cordillera",
  toborochi: "toborochi",
  trompo: "patio",
  pinata: "fiesta",
  guajojo: "monte",
  sapo: "feria",
};

/** La llegada del juego que se juega, si su escena ya está hecha. Si no, el carretón. */
export function arriboDe(juego: string, hechas: readonly EscenaId[] = HECHAS): EscenaId {
  const propio = Object.prototype.hasOwnProperty.call(ARRIBOS, juego) ? ARRIBOS[juego] : undefined;
  return propio && hechas.includes(propio) ? propio : LLEGADA_DE_SIEMPRE;
}

/**
 * Un entero de 32 bits mezclado (lowbias32): el mismo número da la misma mezcla en cualquier aparato. No se usan los
 * dígitos de la ronda: dos sorteos seguidos de un evento están a unas 20 rondas y comparten los dígitos altos.
 */
export function mezclar(n: number): number {
  let x = n >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/** La lista empezada en el lugar `k` y seguida en orden. Con la lista vacía, vacía. */
export function rotar<T>(lista: readonly T[], k: number): T[] {
  if (!lista.length) return [];
  const i = k % lista.length;
  return [...lista.slice(i), ...lista.slice(0, i)];
}

/** Alterna empezando por `a` y reparte las sobrantes de la lista más larga a lo largo, no al final. */
export function repartir<T>(a: readonly T[], b: readonly T[]): T[] {
  const total = a.length + b.length;
  const salida: T[] = [];
  let ia = 0;
  let ib = 0;
  for (let i = 0; i < total; i++) {
    // Cuántas de `a` tendría que haber puesto hasta acá para que queden repartidas.
    const debidas = Math.round(((i + 1) * a.length) / total + 1e-9);
    if ((ia < debidas && ia < a.length) || ib >= b.length) salida.push(a[ia++] as T);
    else salida.push(b[ib++] as T);
  }
  return salida;
}

/** Alterna los dos lados empezando por el más largo. Si son iguales, decide `bit`. */
export function alternar<T>(s: readonly T[], o: readonly T[], bit: number): T[] {
  const [x, y] = s.length > o.length ? [s, o] : s.length < o.length ? [o, s] : bit ? [s, o] : [o, s];
  const salida: T[] = [];
  for (let i = 0; i < x.length; i++) {
    salida.push(x[i] as T);
    if (i < y.length) salida.push(y[i] as T);
  }
  return salida;
}

/** Saca la llegada de su lado: en su lugar va la primera suplente de ese lado, y si no queda ninguna, sale. */
function sinLaLlegada(lado: readonly EscenaId[], suplentes: readonly EscenaId[], arribo: EscenaId): EscenaId[] {
  const i = lado.indexOf(arribo);
  if (i < 0) return [...lado];
  const nuevo = [...lado];
  const suplente = suplentes.find((x) => x !== arribo);
  if (suplente !== undefined) nuevo[i] = suplente;
  else nuevo.splice(i, 1);
  return nuevo;
}

/**
 * El lazo del paseo para esta ronda: hasta seis postales, la mitad de Santa Cruz cuando alcanzan, alternadas y con al
 * menos una de Bolivia y una de Latinoamérica si las hay. Nunca trae la llegada. Los lados no dependen del juego: al
 * cambiar de juego solo cambia el lugar de la llegada vieja y el de la nueva.
 */
export function lazoDe(ronda: number, hechas: readonly EscenaId[], arribo: EscenaId): EscenaId[] {
  const h1 = mezclar(ronda);
  const h2 = mezclar(h1);
  const h3 = mezclar(h2);
  const h4 = mezclar(h3);
  const h5 = mezclar(h4);
  const h6 = mezclar(h5);
  const de = (region: readonly EscenaId[]): EscenaId[] => region.filter((x) => hechas.includes(x));
  const deSantaCruz = rotar(de(SANTA_CRUZ), h1);
  const bolivia = rotar(de(BOLIVIA), h2);
  const latino = rotar(de(LATINOAMERICA), h3);
  const otras = h4 & 1 ? repartir(bolivia, latino) : repartir(latino, bolivia);
  // Hasta tres de cada lado. Si un lado no llega, el otro completa hasta seis.
  const nO = Math.min(otras.length, POSTALES - Math.min(deSantaCruz.length, POSTALES / 2));
  const nS = Math.min(deSantaCruz.length, POSTALES - nO);
  const s = sinLaLlegada(deSantaCruz.slice(0, nS), deSantaCruz.slice(nS), arribo);
  const o = sinLaLlegada(otras.slice(0, nO), otras.slice(nO), arribo);
  // Cada lado gira una vez más con la ronda: la última antes de Ya casi sale pareja entre las de su lado.
  return alternar(rotar(s, h5), rotar(o, h6), (h4 >>> 1) & 1);
}

/**
 * La postal que se ve con `s` segundos por delante: la llegada en Ya casi y, antes, el paseo en bucle hacia atrás desde
 * Ya casi (la última del lazo es la que se ve justo antes). Con el lazo vacío, `null`: la viajera trota sobre el piso liso.
 */
export function postalEn(s: number, lazo: readonly EscenaId[], arribo: EscenaId): EscenaId | null {
  const t = s - CASI_S;
  if (t <= 0) return arribo;
  if (!lazo.length) return null;
  const k = Math.floor((t - 0.001) / POSTAL_S);
  return lazo[lazo.length - 1 - (k % lazo.length)] ?? null;
}

/** Cuántos segundos lleva la postal que se ve con `s` segundos por delante (en Ya casi, los de la llegada). */
export function segundosEnLaPostal(s: number): number {
  const t = s - CASI_S;
  if (t <= 0) return CASI_S - s;
  const k = Math.floor((t - 0.001) / POSTAL_S);
  return POSTAL_S * (k + 1) - t;
}

/** Al abrir la espera las parabas cruzan si a la postal del momento le quedan `PARABAS_MIN_S` segundos o más. */
export function conParabasAlAbrir(s: number): boolean {
  return s - CASI_S > 0 && POSTAL_S - segundosEnLaPostal(s) >= PARABAS_MIN_S;
}
