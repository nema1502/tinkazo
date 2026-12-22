import { campanaDeLaLista, esSorteoDeCampana } from "../campana/en-curso";
import { esLaTandaDeLaPantalla } from "../sorteo-clave";

/**
 * Si el sorteo de esta lista es el de una campaña: por su número en la cadena (`esSorteoDeCampana`), o por su lista
 * mientras la sala de la campaña está cerrada (`campanaDeLaLista`, también sin número). Una campaña muestra todos sus
 * premios en un solo show, y no de a uno con Siguiente premio: con la ruleta, un giro por premio (issue 424).
 *
 * Lo usan el sorteo (`draw.ts`) y los dos enlaces de quien mira, el de la espera (`espera.ts`) y el del resultado en
 * grande (`pantalla.ts`): el celular encadena los giros solo si la sala los encadena, y la condición es una sola.
 *
 * Las campañas sellan con la v2: una tanda de un evento de la v3 nunca es la de una, aunque su lista sea la misma (issue 763).
 */
export function sorteoDeCampana(raffleId: bigint | undefined, listHash: string): boolean {
  if (esLaTandaDeLaPantalla({ huella: listHash, numero: raffleId })) return false;
  return esSorteoDeCampana(raffleId) || campanaDeLaLista(listHash) !== null;
}
