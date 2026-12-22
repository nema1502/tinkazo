/**
 * El viaje en micro, en números (#773): por qué lugar se va, qué micro está al medio y quién se asoma en cada segundo.
 *
 * Todo sale de tres cosas que la sala y cada celular ya saben: los segundos que faltan, la ronda sellada y cuánta gente hay.
 * Por eso hacen el mismo viaje sin hablar entre ellos. No mira la lista ni qué salió: quién se asoma es su lugar en la lista
 * y nada más.
 *
 * El viaje se cuenta desde el final, porque es lo único que dos aparatos que abren a distinta hora tienen en común. Cada
 * lugar dura un tramo: primero se asoman hasta cinco personas, de a una, y después queda el micro entero, sin nada encima.
 * En los últimos segundos ya nadie empieza a saludar, así que cuando sale el juego no hay un saludo a medias. Si el número
 * tarda, el viaje sigue por los lugares que vienen.
 */

import { mezclar } from "../viaje/ruta";

export const LUGARES_DE_ACA = ["santacruz", "lapaz", "uyuni", "sucre"] as const;
export const LUGARES_DE_ALLA = ["cusco", "cartagena", "montevideo", "acolman"] as const;
export type LugarId = (typeof LUGARES_DE_ACA)[number] | (typeof LUGARES_DE_ALLA)[number];
export const LUGARES: readonly LugarId[] = [...LUGARES_DE_ACA, ...LUGARES_DE_ALLA];

/** Cuánto se está en un lugar, en segundos. */
export const TRAMO_S = 6.5;
/** Cuándo se asoma la primera persona de un tramo, y cada cuánto se asoma otra. */
export const PRIMERO_S = 0.3;
export const SALUDO_S = 0.92;
/** Cuántas personas se asoman como mucho en un tramo. Lo que queda del tramo es para la foto. */
export const POR_TRAMO = 5;
/** Con estos segundos por delante termina el último tramo: en los que quedan nadie empieza a saludar. */
export const FINAL_S = 3.5;
/** Con el número demorado estos segundos, el viaje sigue. */
export const DEMORA_S = 6;

/** Cuántas personas van en cada micro. */
export const POR_MICRO = 5;
/** Con cuántos micros se arma la caravana como mucho. Son los primeros de la lista, y nada en la pantalla dice que sean todos. */
export const MICROS_MAX = 50;
/** Con menos micros que estos no se da la vuelta: el mismo se vería dos veces a la vez. */
const PARA_DAR_LA_VUELTA = 4;

const resto = (n: number, m: number): number => ((n % m) + m) % m;

function barajar<T>(lista: readonly T[], semilla: number): T[] {
  const salida = [...lista];
  let h = semilla;
  for (let i = salida.length - 1; i > 0; i--) {
    h = mezclar(h);
    const j = h % (i + 1);
    [salida[i], salida[j]] = [salida[j] as T, salida[i] as T];
  }
  return salida;
}

/** El orden de los lugares de un sorteo: todos una vez, uno de Bolivia y uno de más lejos. Sale del número de ronda. */
export function rutaDe(ronda: number): LugarId[] {
  const h = mezclar(ronda), aca: LugarId[] = barajar(LUGARES_DE_ACA, h), alla: LugarId[] = barajar(LUGARES_DE_ALLA, mezclar(h));
  const [unos, otros] = mezclar(h + 1) & 1 ? [aca, alla] : [alla, aca];
  return unos.flatMap((lugar, i) => [lugar, otros[i] as LugarId]);
}

export interface Momento {
  /** El tramo, contado desde el final: -1 es el último, y del 0 en adelante son los de un número que tarda. */
  readonly tramo: number;
  /** Los segundos que van del tramo. */
  readonly van: number;
}

/** En qué momento del viaje se está cuando faltan `falta` segundos (negativo, si el número ya tenía que estar). */
export function momentoDe(falta: number): Momento {
  const queda = falta - FINAL_S;
  if (queda > 0) {
    const atras = Math.max(1, Math.ceil(queda / TRAMO_S - 1e-9));
    return { tramo: -atras, van: Math.max(0, atras * TRAMO_S - queda) };
  }
  const demora = -DEMORA_S - falta;
  if (demora < 0) return { tramo: -1, van: TRAMO_S - queda };
  const tramo = Math.floor(demora / TRAMO_S + 1e-9);
  return { tramo, van: Math.max(0, demora - tramo * TRAMO_S) };
}

/** El lugar de un tramo. */
export const lugarDe = (ruta: readonly LugarId[], tramo: number): LugarId => ruta[resto(tramo, ruta.length)] as LugarId;

/** El turno de saludar: 0 al 4, o -1 si en ese momento no se asoma nadie. */
export function turnoDe(van: number): number {
  const turno = Math.floor((van - PRIMERO_S) / SALUDO_S + 1e-9);
  return van >= PRIMERO_S - 1e-9 && turno < POR_TRAMO ? Math.max(0, turno) : -1;
}

/** Cuántos segundos faltan para que cambie algo: el turno o el tramo. */
export function hastaElCambio({ van }: Momento): number {
  for (let i = 0; i <= POR_TRAMO; i++) if (PRIMERO_S + i * SALUDO_S > van + 1e-6) return PRIMERO_S + i * SALUDO_S - van;
  // Pasado el último tramo no cambia nada, salvo que el número tarde.
  return van < TRAMO_S ? TRAMO_S - van : Math.max(0.01, TRAMO_S + FINAL_S + DEMORA_S - van);
}

export interface Caravana {
  readonly personas: number;
  readonly micros: number;
  /** Cuántas personas de cada micro se asoman cuando pasa. */
  readonly porMicro: number;
  /** Cuántos micros se adelantan entre un saludo y el siguiente. Con mucha gente pasan más rápido. */
  readonly salto: number;
  /** Después del último viene otra vez el primero. */
  readonly daLaVuelta: boolean;
}

export function caravanaDe(personas: number): Caravana {
  const micros = Math.max(1, Math.min(MICROS_MAX, Math.ceil(personas / POR_MICRO))), saludos = POR_MICRO * POR_TRAMO;
  return {
    personas,
    micros,
    porMicro: Math.max(1, Math.min(POR_MICRO, Math.floor(saludos / micros))),
    salto: Math.ceil(micros / saludos),
    daLaVuelta: micros >= PARA_DAR_LA_VUELTA,
  };
}

/** El micro número `n` de la fila, que no tiene fin, lleva a la gente de este micro de la lista. */
export const cualMicro = (c: Caravana, n: number): number => resto(n, c.micros);

/** Las personas de un micro, por su lugar en la lista. */
export function pasajerosDe(c: Caravana, micro: number): number[] {
  const desde = micro * POR_MICRO, hasta = Math.min(c.personas, desde + POR_MICRO);
  return Array.from({ length: Math.max(0, hasta - desde) }, (_, i) => desde + i);
}

export interface Escena {
  /** El micro que va al medio, en la fila. */
  readonly micro: number;
  /** El asiento de quien se asoma, o -1. */
  readonly asiento: number;
}

/** Qué micro va al medio y quién se asoma. Sin turno, el micro es el del último saludo: el que queda para la foto. */
export function escenaDe(c: Caravana, { tramo, van }: Momento): Escena {
  const turno = turnoDe(van), orden = tramo * POR_TRAMO + (turno >= 0 ? turno : van < PRIMERO_S ? 0 : POR_TRAMO - 1);
  const enFila = Math.floor(orden / c.porMicro) * c.salto, cual = resto(orden, c.porMicro);
  const micro = c.daLaVuelta ? enFila : resto(enFila, c.micros), gente = pasajerosDe(c, cualMicro(c, micro)).length;
  if (turno < 0 || cual >= gente) return { micro, asiento: -1 };
  if (c.porMicro === POR_MICRO) return { micro, asiento: cual };
  // Cuando no alcanza para los cinco, a cada vuelta le toca a otra ventanilla.
  const primera = resto(enFila + Math.floor(enFila / c.micros), gente);
  return { micro, asiento: (primera + cual * (gente === POR_MICRO ? 2 : 1)) % gente };
}
