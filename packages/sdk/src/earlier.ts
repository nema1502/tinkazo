import type { Chain } from "./chain";
import { readRule } from "./rule";
import type { EarlierDraw } from "./types";

/** Cuántos sorteos de los últimos se miran para saber si la misma lista ya se selló. */
export const EARLIER_LOOK_BACK = 98;

/** Los sellos de una lista, por su huella, entre los últimos de la red. Del más nuevo al más viejo. Solo lee: no necesita cuenta. */
export async function sealsOf(chain: Chain, listHashHex: string): Promise<EarlierDraw[]> {
  const next = (await chain.record("1")).siguiente ?? 1;
  const ids: string[] = [];
  for (let id = next - 1; id >= 1 && ids.length < EARLIER_LOOK_BACK; id--) ids.push(String(id));
  const records = await chain.records(ids);
  return ids.flatMap((id) => {
    const s = records.get(id)?.sello;
    return s && s.listHash === listHashHex ? [{ id, what: readRule(s.meta, s.numWinners).what, sealedAt: new Date(s.sealedAt * 1000), organizer: s.organizer, drawn: s.drawn }] : [];
  });
}
