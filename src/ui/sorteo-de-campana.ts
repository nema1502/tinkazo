import { campanaDeLaLista, esSorteoDeCampana } from "../campana/en-curso";

/**
 * Si el sorteo de esta lista es el de una campaña: por su número en la cadena (`esSorteoDeCampana`), o por su lista
 * mientras la sala de la campaña está cerrada (`campanaDeLaLista`, también sin número). Una campaña muestra todos sus
 * premios en un solo show, y no de a uno con Siguiente premio: con la ruleta, un giro por premio (issue 424).
 *
 * Lo usan el sorteo (`draw.ts`) y los dos enlaces de quien mira, el de la espera (`espera.ts`) y el del resultado en
 * grande (`pantalla.ts`): el celular encadena los giros solo si la sala los encadena, y la condición es una sola.
 */
export function sorteoDeCampana(raffleId: bigint | undefined, listHash: string): boolean {
  return esSorteoDeCampana(raffleId) || campanaDeLaLista(listHash) !== null;
}
