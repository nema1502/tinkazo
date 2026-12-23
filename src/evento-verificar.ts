import { nochesDelEvento, type SorteoDelEvento, verificarUrlConNoche, verificarUrlDe } from "./protocol/evento";
import type { SorteoDeOtraParte } from "./protocol/noche";
import { conLaNocheApagada, nocheALaVista } from "./noche-bandera";

/**
 * Los enlaces de Verificarlo en la cadena de cada sorteo de la página del evento.
 *
 * Cada comprobante lleva sus tandas hermanas, fuera de lo que se comprueba (`nochesDelEvento`): así Comprobar dice qué tanda
 * es. Una noche de más tandas de las que Comprobar lee no viaja, y `largas` lo dice para que la página lo avise
 * (`nochesQueEntran`). Si el evento va en partes, cada comprobante cuenta también los sorteos de las otras (`otras`):
 * Comprobar dice qué tanda es de la noche entera, no solo de la parte que se abrió. El código de la noche baja con `import()`.
 *
 * Con la noche apagada (`?noche=0`, `noche-bandera.ts`) o sin su código, los de siempre: los que arma `verificarUrlDe` con el
 * comprobante de cada sorteo. Un `noche` que traiga un sorteo del enlace del evento se ignora al leer el enlace
 * (`decodeEvento`): no pasa al enlace de Verificarlo. Apagada, el enlace lo sigue diciendo.
 */
export async function enlacesParaVerificar(
  sorteos: readonly SorteoDelEvento[],
  conNoche: boolean,
  base?: string,
  otras: readonly SorteoDeOtraParte[] = [],
): Promise<{ enlaces: string[]; largas: boolean }> {
  if (!conNoche) {
    const deSiempre = await Promise.all(sorteos.map((s) => verificarUrlDe(s, base)));
    return { enlaces: nocheALaVista() ? deSiempre : deSiempre.map(conLaNocheApagada), largas: false };
  }
  const { nochesQueEntran } = await import("./noche");
  const { noches, largas } = nochesQueEntran(nochesDelEvento(sorteos, otras));
  const enlaces = await Promise.all(sorteos.map((s, i) => verificarUrlConNoche(s, noches[i] ?? null, base)));
  return { enlaces, largas };
}
