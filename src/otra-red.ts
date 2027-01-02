import { HUELLAS_DE_EJEMPLO } from "./ejemplo";
import { contratosOficiales, type ContratoOficial, type Red } from "./stellar/oficiales";
import { RETENCION_DEL_CONTRATO_S } from "./stellar/retencion";
import type { ChainRaffle, SelloLeido } from "./stellar/seals";

/**
 * La misma lista, cerrada también en la otra red (docs/amenazas.md). En Prueba se sortea gratis las veces que uno quiera: si esa lista ya se
 * había cerrado en Oficial, quien mira el de Prueba tiene que enterarse. Al revés es practicar, que es normal, y se dice sin color.
 *
 * Cada red reparte sus números, así que entre las dos decide la hora en que se cerró cada lista. Solo se mira lo de antes: lo que se cerró
 * después no dice nada del que se está mirando. De lo que hay en la otra red no se copia el premio ni se ofrece su comprobante: las cuentas
 * son otras, y de otra cuenta no se copia nada (`otro-sorteo.ts`).
 */

const laOtra: Readonly<Record<Red, Red>> = { testnet: "mainnet", mainnet: "testnet" };

/**
 * El contrato de la otra red donde puede haber uno de antes, o `null` si no hay nada que preguntar: la lista de ejemplo la sella cualquiera que
 * prueba el sitio, y de uno más viejo que lo que la otra red guarda ya no queda nada anterior.
 */
export function dondeMirarEnLaOtra(red: Red, sello: Pick<SelloLeido, "listHash" | "sealedAt">, ahora = Date.now() / 1000): ContratoOficial | null {
  const otra = laOtra[red];
  if (HUELLAS_DE_EJEMPLO.has(sello.listHash) || ahora - sello.sealedAt > RETENCION_DEL_CONTRATO_S[otra]) return null;
  return contratosOficiales(otra).find((c) => c.vigente) ?? null;
}

/** De lo que guarda la otra red, lo que se cerró antes con esta misma lista. El último va primero. */
export const losDeAntes = <S extends Pick<ChainRaffle, "listHash" | "sealedAt">>(sello: Pick<SelloLeido, "listHash" | "sealedAt">, todos: readonly S[]): S[] =>
  todos.filter((x) => x.listHash === sello.listHash && x.sealedAt < sello.sealedAt).sort((a, b) => b.sealedAt - a.sealedAt);

/** Los de antes en la otra red, para un sorteo que ya se comprobó. Vacío si no hay, o si no hacía falta preguntar. `null` si esa red no contestó. */
export async function antesEnLaOtraRed(red: Red, sello: SelloLeido): Promise<ChainRaffle[] | null> {
  const donde = dondeMirarEnLaOtra(red, sello);
  if (!donde) return [];
  const { sealsOnChain } = await import("./stellar/seals"), { id: _deSuRed, ...sinNumero } = sello;
  const hay = await sealsOnChain(sello.organizer, donde.contractId, donde.rpcUrl, sinNumero, false);
  return hay && losDeAntes(sello, [...hay.raffles, ...(hay.elsewhere ?? [])]);
}
