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
  readonly organiza: string;
  readonly huella: string | null;
  /** La lista de ejemplo del sitio la sella cualquiera que lo prueba: que se repita no dice nada. */
  readonly deEjemplo: string;
}

export interface OtroEvento {
  readonly numero: string;
  /** La hora del bloque en que se selló la misma lista, en segundos. */
  readonly hora: bigint;
  readonly sala: bigint | null;
  /** La misma cuenta que organiza este. */
  readonly misma: boolean;
}

/**
 * Los que sellaron la misma lista y dicen algo: los de la misma cuenta, y los de otra que son de antes que este. De otra cuenta y
 * después no prueba nada, porque una huella publicada la puede copiar cualquiera. Tampoco uno que no trae su hora.
 */
export function otrosEventos(avisos: readonly AvisoV3[], este: EsteEvento): OtroEvento[] {
  if (este.huella === null || este.huella === este.deEjemplo) return [];
  const otros = new Map<string, OtroEvento>();
  for (const a of avisos) {
    if (a.name !== "sealed" || a.batch !== 1 || a.commitment !== este.huella) continue;
    const { hora, opened_at: abierto } = a;
    if (hora === undefined || abierto === undefined || (a.id === este.numero && abierto === este.abierto)) continue;
    const suya = avisos.find((o) => o.name === "opened" && o.id === a.id && o.opened_at === abierto);
    const misma = (suya?.name === "opened" ? suya.organizer : undefined) === este.organiza || a.by === este.organiza;
    if (!misma && hora >= este.abierto) continue;
    otros.set(`${a.id} ${abierto}`, { numero: a.id, hora, sala: (suya?.name === "opened" ? suya.room : undefined) ?? null, misma });
  }
  return [...otros.values()].sort((x, y) => (x.hora < y.hora ? -1 : 1));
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
