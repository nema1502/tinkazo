import { bytesToHex } from "@noble/hashes/utils.js";
import { listHash } from "../protocol/canonical";
import type { Revision } from "../recibo-v3/tipos";
import type { AvisoV3 } from "../stellar/v3/avisos";

/**
 * Los otros eventos que se ven en la red (docs/protocolo-v3.md §13.3): los que sellaron la misma lista, y el que tiene un número de
 * sala. Los dos salen de los avisos, que los nodos guardan unos 7 días. Sin red ni pantalla: reciben los avisos ya leídos.
 */

/** La huella de la lista con que se abrió el evento. `null` si la lista no es la que se selló: buscar otra no diría nada. */
export function huellaDeLaPrimera(lista: readonly string[], { problemas, tandas }: Revision): string | null {
  const [primera] = tandas;
  if (!primera || primera.lineas > lista.length || problemas.some((p) => p.paso === 4)) return null;
  return bytesToHex(listHash(lista.slice(0, primera.lineas)));
}

export interface EsteEvento {
  readonly numero: string;
  readonly abierto: bigint;
  /** Desde cuándo cualquiera pudo ver la huella de su lista: su primer sello, o la apertura si ahí la anunció. */
  readonly publicada: bigint;
  readonly organiza: string;
  /** `null` si no hay ninguna que buscar. */
  readonly huella: string | null;
}

/** Quién abrió un evento, en una de sus aperturas. */
export interface Apertura {
  readonly numero: string;
  readonly abierto: bigint;
  readonly organiza: string;
  readonly sala: bigint | null;
}

/** Las aperturas que se leen en unos avisos. Una a la que le falta quién la hizo o su hora no dice nada. */
export const aperturasDe = (avisos: readonly AvisoV3[]): Apertura[] =>
  avisos.flatMap((a) => (a.name === "opened" && a.opened_at !== undefined && a.organizer !== undefined ? [{ numero: a.id, abierto: a.opened_at, organiza: a.organizer, sala: a.room ?? null }] : []));

export interface OtroEvento {
  readonly numero: string;
  /** La hora del bloque en que se selló la misma lista, en segundos. */
  readonly hora: bigint;
  readonly sala: bigint | null;
  /** La misma cuenta que organiza este. `null` si no se supo de quién es. */
  readonly misma: boolean | null;
}

/**
 * Los que sellaron la misma lista y dicen algo: los de la misma cuenta, y los de otra que son de antes de que la huella de este fuera
 * pública. De otra cuenta y después no prueba nada, porque una huella publicada la puede copiar cualquiera.
 *
 * `sinSaber`: hay uno de después del que no se supo de quién es, o uno que no trae su hora. Puede ser de la misma cuenta, así que no se
 * puede decir que no hay otro.
 */
export function otrosEventos(avisos: readonly AvisoV3[], este: EsteEvento, abiertos: readonly Apertura[] = []): { readonly otros: OtroEvento[]; readonly sinSaber: boolean } {
  if (este.huella === null) return { otros: [], sinSaber: false };
  const otros = new Map<string, OtroEvento>();
  let sinSaber = false;
  const aperturas = [...aperturasDe(avisos), ...abiertos];
  for (const a of avisos) {
    if (a.name !== "sealed" || a.batch !== 1 || a.commitment !== este.huella) continue;
    const { hora, opened_at: abierto } = a;
    if (a.id === este.numero && (abierto === undefined || abierto === este.abierto)) continue;
    if (hora === undefined || abierto === undefined) {
      sinSaber = true;
      continue;
    }
    const suya = aperturas.find((o) => o.numero === a.id && o.abierto === abierto);
    // El número de un evento sale de la cuenta que lo abre: con el mismo número es la misma.
    const esDeLaMisma = a.id === este.numero || a.by === este.organiza || suya?.organiza === este.organiza;
    const misma = esDeLaMisma ? true : suya ? false : null;
    if (misma !== true && hora >= este.publicada) sinSaber ||= misma === null;
    else otros.set(`${a.id} ${abierto}`, { numero: a.id, hora, sala: suya?.sala ?? null, misma });
  }
  return { otros: [...otros.values()].sort((x, y) => (x.hora < y.hora ? -1 : 1)), sinSaber };
}

/** Lo que la red cuenta de un evento sin su enlace: todo menos los nombres. */
export interface EventoDeLaSala {
  readonly numero: string;
  readonly sala: bigint;
  readonly abierto: bigint;
  readonly sorteos: number;
  readonly premios: number;
  readonly lineas: number;
  readonly cerrado: boolean;
}

/** El evento que abrió esa sala, contado con sus avisos. `null` si no está entre ellos. */
export function eventoDeLaSala(sala: bigint, avisos: readonly AvisoV3[]): EventoDeLaSala | null {
  const abrio = avisos.find((a) => a.name === "opened" && a.room === sala);
  if (abrio?.name !== "opened" || abrio.opened_at === undefined) return null;
  const suyos = avisos.filter((a) => a.id === abrio.id && a.name !== "drawn" && a.opened_at === abrio.opened_at);
  const sellos = suyos.flatMap((a) => (a.name === "sealed" ? [a] : []));
  return {
    numero: abrio.id,
    sala,
    abierto: abrio.opened_at,
    sorteos: sellos.length,
    premios: sellos.reduce((n, s) => n + (s.prizes ?? 0), 0),
    lineas: Math.max(0, ...sellos.map((s) => s.count ?? 0)),
    cerrado: suyos.some((a) => a.name === "closed"),
  };
}
