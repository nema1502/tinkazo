import { RETENCION_DEL_CONTRATO_S } from "../noche-buscar";
import type { ContratoOficial } from "./oficiales";
import { esElMismoSello, escanearContrato, type ChainRaffle, type SelloSinNumero } from "./seals";

/**
 * Los otros sellos de una cuenta en los días de un sorteo, buscados por la cuenta y no por la huella de la lista
 * (docs/lista-con-codigos.md, sección 7).
 *
 * Con nombres, la misma lista sellada dos veces da la misma huella y así se la encuentra. Con códigos la huella cambia siempre, y lo
 * único que queda a la vista es que esa cuenta selló otras veces. No acusa a nadie: puede ser otro sorteo, de otra gente. Y que no haya
 * otros no prueba que la lista se selló una sola vez: desde otra cuenta, que es gratis o casi, no se ve. Tampoco desde la misma, si los
 * sellos están separados por más días que los que se miran. Antes de que una página use esto, tiene que mirar todos los de la cuenta.
 */

/** Cuántos días se miran antes y después del sello. En la red de prueba el contrato guarda siete. */
export const DAYS_AROUND = 3;

const DAY_S = 86_400;

/**
 * Lo que no se pudo mirar de esos días:
 * - `expired`: el contrato ya pudo borrar los más viejos.
 * - `cut`: había más sorteos que los que se leen.
 * - `not-over`: todavía no pasaron todos los días de después.
 */
export type NotLooked = "expired" | "cut" | "not-over";

export interface OtherSeals {
  /** Del más viejo al más nuevo. */
  readonly seals: readonly ChainRaffle[];
  /** Vacío si se miró todo lo de esta cuenta en esos días. Con algo acá, puede haber otros de la misma cuenta que no se vieron. */
  readonly missing: readonly NotLooked[];
}

export interface Around {
  readonly days?: number;
  /** En segundos. */
  readonly now?: number;
}

/** Los otros sellos de la cuenta entre los que ya se leyeron de su contrato (`escanearContrato`). */
export function otherSealsAmong(
  seal: SelloSinNumero,
  read: { readonly todos: readonly ChainRaffle[]; readonly truncated: boolean },
  red: ContratoOficial["red"],
  { days = DAYS_AROUND, now = Date.now() / 1000 }: Around = {},
): OtherSeals {
  const from = seal.sealedAt - days * DAY_S;
  const to = seal.sealedAt + days * DAY_S;
  const seals = read.todos
    .filter((r) => r.organizer === seal.organizer && r.sealedAt >= from && r.sealedAt <= to && !esElMismoSello(r, seal))
    .sort((a, b) => a.sealedAt - b.sealedAt || Number(a.id) - Number(b.id));
  const missing: NotLooked[] = [];
  // Un día de margen: la hora en que el contrato borra no es exacta.
  if (now - from > RETENCION_DEL_CONTRATO_S[red] - DAY_S) missing.push("expired");
  if (read.truncated && !read.todos.some((r) => r.sealedAt < from)) missing.push("cut");
  if (now < to) missing.push("not-over");
  return { seals, missing };
}

/** Lo mismo, leyendo la red. `null` si no se pudo preguntar: ahí no se dice ni que hay otros ni que no hay. */
export async function otherSealsOf(contract: ContratoOficial, seal: SelloSinNumero, around: Around = {}): Promise<OtherSeals | null> {
  try {
    const read = await escanearContrato(contract.contractId, contract.rpcUrl, contract.ultimoId);
    return read && otherSealsAmong(seal, read, contract.red, around);
  } catch {
    return null;
  }
}
