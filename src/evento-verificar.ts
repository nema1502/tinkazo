import { nochesDelEvento, type SorteoDelEvento, verificarUrlConNoche, verificarUrlDe } from "./protocol/evento";
import type { SorteoDeOtraParte } from "./protocol/noche";
import { conLaNoche } from "./noche-bandera";

/**
 * Los enlaces de Verificarlo en la cadena de cada sorteo de la página del evento.
 *
 * Sin la noche completa a la vista (`?noche=1`, `noche-bandera.ts`), los de siempre, letra por letra: los que arma
 * `verificarUrlDe` con el comprobante de cada sorteo, sin la bandera. Un `noche` que traiga un sorteo del enlace del
 * evento se ignora al leer el enlace (`decodeEvento`, sin la bandera): no pasa al enlace de Verificarlo.
 *
 * Con ella, cada comprobante lleva sus tandas hermanas, fuera de lo que se comprueba (`nochesDelEvento`), y el enlace lleva
 * la bandera: así Comprobar dice qué tanda es. Una noche de más tandas de las que Comprobar lee no viaja, y `largas` lo
 * dice para que la página lo avise (`nochesQueEntran`). Si el evento va en partes, cada comprobante cuenta también los
 * sorteos de las otras (`otras`): Comprobar dice qué tanda es de la noche entera, no solo de la parte que se abrió. El
 * código de la noche baja solo en ese caso, con `import()`: sin la bandera, la página del evento no lo carga.
 */
export async function enlacesParaVerificar(
  sorteos: readonly SorteoDelEvento[],
  conNoche: boolean,
  base?: string,
  otras: readonly SorteoDeOtraParte[] = [],
): Promise<{ enlaces: string[]; largas: boolean }> {
  if (!conNoche) return { enlaces: await Promise.all(sorteos.map((s) => verificarUrlDe(s, base))), largas: false };
  const { nochesQueEntran } = await import("./noche");
  const { noches, largas } = nochesQueEntran(nochesDelEvento(sorteos, otras));
  const enlaces = await Promise.all(sorteos.map(async (s, i) => conLaNoche(await verificarUrlConNoche(s, noches[i] ?? null, base))));
  return { enlaces, largas };
}
