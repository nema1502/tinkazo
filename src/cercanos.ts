/**
 * El aviso de otra cuenta con la misma jugada, en la página del evento. Vive aparte de `noche.ts` porque se usa siempre,
 * también sin la noche completa a la vista: así esa página no baja el código de la noche sin la bandera.
 */

/** Lo que mira el aviso de un sello: su cuenta, su huella, su cantidad de gente y su ronda. */
interface SelloCercano {
  organizer: string;
  listHash: string;
  count: number;
  round: number;
}

/** Diez minutos de rondas de quicknet: lo que se mira para el aviso de otra cuenta, como en `seals.ts`. */
export const RONDAS_CERCANAS = 200;

/**
 * Otra cuenta, la misma cantidad de gente, otra huella y una ronda a menos de diez minutos, fuera de lo compartido:
 * la misma jugada con la lista reordenada y otra cuenta. Es un aviso, no un amarillo: puede ser otro evento a la misma hora.
 */
export function cercanosDe<S extends SelloCercano>(
  propio: SelloCercano,
  todos: readonly S[],
  fuera: (s: S) => boolean,
): S[] {
  return todos.filter(
    (x) =>
      x.organizer !== propio.organizer &&
      x.listHash !== propio.listHash &&
      x.count === propio.count &&
      Math.abs(x.round - propio.round) <= RONDAS_CERCANAS &&
      fuera(x),
  );
}

