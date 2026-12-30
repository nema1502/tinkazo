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

/** Un sello de la misma lista: su cuenta, su huella, su hora y, si se sabe, el número que le dio el contrato. */
interface SelloDeLaLista {
  id?: string | undefined;
  organizer: string;
  listHash: string;
  sealedAt: number;
}

/**
 * Los sellos de otra cuenta con la misma huella, del mismo contrato, partidos en dos. Uno de antes puede ser un intento que no se
 * mostró: baja el verde. Uno de después no dice nada de este sorteo, porque la huella ya era pública y cualquiera la puede sellar
 * (docs/protocolo-v3.md, 13.2). El orden lo da el número, que el contrato reparte de a uno. De un sello leído del historial no se sabe
 * el número: ahí decide la hora, y uno de la misma hora no cuenta como anterior.
 */
export function deOtraCuenta<S extends SelloDeLaLista & { id: string }>(propio: SelloDeLaLista, todos: readonly S[]): { antes: S[]; despues: S[] } {
  const { id } = propio;
  const vinoAntes = (x: S): boolean => (id !== undefined ? BigInt(x.id) < BigInt(id) : x.sealedAt < propio.sealedAt);
  const suyos = todos.filter((x) => x.organizer !== propio.organizer && x.listHash === propio.listHash);
  return { antes: suyos.filter(vinoAntes), despues: suyos.filter((x) => !vinoAntes(x)) };
}

/**
 * Desde cuántas personas se avisa de un sello cercano: otra cuenta, la misma cantidad de gente, casi a la misma hora.
 * Es la señal de alguien que reordenó la lista para cambiar el resultado. Con listas chicas no dice nada: dos equipos
 * de 5 que sellan con minutos de diferencia se mostraban uno al otro con el aviso. El veredicto no depende de esto.
 */
export const CERCANOS_DESDE = 20;

/** Los sellos cercanos que merecen el aviso: los de listas de `CERCANOS_DESDE` personas o más. */
export function cercanosParaAvisar<R extends { count: number }>(cercanos: readonly R[]): R[] {
  return cercanos.filter((r) => r.count >= CERCANOS_DESDE);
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

