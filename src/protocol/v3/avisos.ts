import { resolveAbsences } from "./ausencias";
import type { EventV3 } from "./evento";

/**
 * Lo que la página de comprobación muestra en amarillo (docs/protocolo-v3.md §8.2 y §13.2): cosas que la red deja hacer y
 * que no se pueden probar, así que quedan a la vista.
 *
 * Una ausencia se declara después de conocer el número de su tanda, y el contrato no puede saber si la persona estaba: es
 * la palabra de quien organiza. Con suplentes, quien declara puede elegir quién se lleva el premio entre los que salieron,
 * o dejarlo sin dueño. Por eso cada ausencia declarada sale en el comprobante, con su lugar y con quién recibió el premio.
 */

export interface AbsenceNotice {
  readonly batch: number;
  /** El lugar declarado ausente: su posición en la tanda (primero los premios, después los suplentes). */
  readonly place: number;
  /** La línea de la lista que se declaró ausente. */
  readonly line: number;
  /** El premio que cambió de manos, por su posición en la tanda. */
  readonly prize: number;
  /** La línea que recibió ese premio, o null si se acabaron los suplentes y quedó sin dueño. */
  readonly to: number | null;
}

/** Cada ausencia declarada de cada tanda grabada, en el orden en que se tocó No está. */
export function absenceNotices(event: EventV3): AbsenceNotice[] {
  const notices: AbsenceNotice[] = [];
  for (const b of event.batches) {
    if (b.selected === null || b.absent === null) continue;
    const selected = b.selected;
    let before = resolveAbsences(b.prizes, b.alternates, []);
    for (let k = 0; k < b.absent.length; k++) {
      const after = resolveAbsences(b.prizes, b.alternates, b.absent.slice(0, k + 1));
      if (before === null || after === null) throw new RangeError("una ausencia guardada que no sigue la regla");
      const prize = after.owners.findIndex((o, p) => o !== before?.owners[p]);
      const owner = after.owners[prize];
      const place = b.absent[k] as number;
      notices.push({
        batch: b.batch,
        place,
        line: selected[place] as number,
        prize,
        to: owner === null || owner === undefined ? null : (selected[owner] as number),
      });
      before = after;
    }
  }
  return notices;
}
