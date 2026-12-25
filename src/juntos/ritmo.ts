/**
 * Cada cuánto lee la pizarra de la noche el celular de quien mira (`celular.ts`), y desde cuándo juega.
 *
 * La pizarra dice a qué hora exacta empieza cada show, así que leerla seguido no hace falta para arrancar juntos: alcanza
 * con enterarse antes de esa hora. Un show se anuncia unos 6,5 segundos antes (en Rápido, 3,5), y por eso, mientras puede
 * empezar uno, se lee cada tres segundos (en Rápido, cada dos), aunque quien organiza lleve una hora hablando entre un premio
 * y el otro. Entre sorteo y sorteo se lee más despacio: el que sigue se anuncia con la lista cerrada, por lo menos treinta
 * segundos antes de su número.
 *
 * Con la pestaña escondida no se lee nada, y al volver se lee en el acto (`celular.ts`).
 *
 * Sin imports a propósito: la medida de carga (`scripts/carga-juntos.mjs`) corre este mismo archivo, sin navegador.
 */

/** En qué va la noche, dicho por la pizarra (`pizarra.ts`): espera, sellado, jugando, mostrado o cortado. */
export type Fase = "e" | "s" | "j" | "m" | "c";

/** Mientras puede empezar un show o terminar el que corre. */
export const ATENTO_MS = 3_000;
/** Lo mismo en Rápido, que no lleva el 3, 2, 1: su show se anuncia solo 3,5 segundos antes. */
export const ATENTO_RAPIDO_MS = 2_000;
/** Justo antes de mostrar a quien ganó, cada cuánto pregunta si la sala ya lo mostró. Son unas décimas: va aparte de lo de abajo. */
export const EN_EL_BORDE_MS = 500;
/** Entre sorteo y sorteo. */
export const TRANQUILO_MS = 6_000;
/** Alrededor del nacimiento del número: ahí la sala escribe la hora del primer show. */
export const FINO_MS = 1_500;
/** Sin ninguna novedad en `QUIETO_TRAS_MS`, y en `DORMIDO_TRAS_MS`. */
export const QUIETO_MS = 10_000;
export const DORMIDO_MS = 20_000;
export const QUIETO_TRAS_MS = 20 * 60_000;
export const DORMIDO_TRAS_MS = 2 * 60 * 60_000;
/** Con un premio por salir no se espacia nunca, salvo que la sala lleve callada lo que dura una noche (`sala.ts`, `VIVE_MS`). */
export const ABANDONADO_TRAS_MS = 12 * 60 * 60_000;
/** Lo que cada pausa se corre al azar, para que los celulares de la sala no lean todos en el mismo instante. */
export const AZAR = 0.15;
/** La ventana de alrededor del número, en segundos respecto de que nace. */
export const FINO_DESDE_S = -1;
export const FINO_HASTA_S = 9;

export interface ParaLeer {
  fase: Fase;
  /** Quedan premios de este sorteo que la sala no mostró. */
  faltan: boolean;
  /** Hace cuánto que la pizarra no cambia, en ms. */
  sinCambios: number;
  /** Los segundos que pasaron desde que nació el número de este sorteo (negativo, antes), o null si no hay ninguno. */
  trasElNumero: number | null;
  /** Lecturas seguidas que no contestaron. */
  fallas: number;
  /** La duración elegida no lleva el 3, 2, 1. */
  rapido?: boolean;
}

/** La pausa hasta la próxima lectura, en ms. `azar` va de 0 a 1. */
export function pausaDeLectura(e: ParaLeer, azar: () => number = Math.random): number {
  const corrida = 1 - AZAR + azar() * 2 * AZAR;
  // Sin internet se prueba seguido al principio (volvió la señal) y después cada diez segundos.
  if (e.fallas > 0) return Math.min(ATENTO_MS * e.fallas, QUIETO_MS) * corrida;
  if (e.fase === "s" && e.trasElNumero !== null && e.trasElNumero >= FINO_DESDE_S && e.trasElNumero <= FINO_HASTA_S) return FINO_MS * corrida;
  // El show que sigue se anuncia unos segundos antes, pase el rato que pase entre un premio y el otro.
  const puedeEmpezar = e.fase === "s" || e.fase === "j" || (e.fase === "m" && e.faltan);
  if (puedeEmpezar && e.sinCambios < ABANDONADO_TRAS_MS) return (e.rapido ? ATENTO_RAPIDO_MS : ATENTO_MS) * corrida;
  if (e.sinCambios >= DORMIDO_TRAS_MS) return DORMIDO_MS * corrida;
  if (e.sinCambios >= QUIETO_TRAS_MS) return QUIETO_MS * corrida;
  return TRANQUILO_MS * corrida;
}

/**
 * Lo que el celular va detrás de la hora escrita en la pizarra. Los dos relojes se miden con el mismo número público
 * (`reloj-de-la-ronda.ts`), con unas décimas de error como mucho en una conexión sana: medio segundo las cubre, y el
 * celular no se adelanta. Es menos que en el QR de un sorteo suelto (1,2 s), que no conoce la hora de la sala.
 */
export const DETRAS_DE_LA_SALA_MS = 500;
