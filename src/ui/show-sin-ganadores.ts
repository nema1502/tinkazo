/**
 * El show de un premio sin quienes ya ganaron los lugares que la sala vio antes (issue #630).
 *
 * Es solo dibujo: no toca la selección ni el comprobante. Las participaciones se sacan por su puesto en la lista sellada
 * y no por el nombre, porque la misma persona puede tener otra participación que sigue en juego. El ganador del show es
 * el mismo puesto que eligió el protocolo, traducido a la lista del show.
 *
 * Si sacarlas deja una sola persona, la lista es de ella sola: quien ya ganó no vuelve nunca a un show. Ese premio no
 * arma juego (`playGame` en draw.ts, gana sola), porque no hay con quién competir.
 */
export function showSinGanadores(
  names: readonly string[],
  winners: readonly number[],
  anteriores: readonly number[],
): { names: string[]; winners: number[] } {
  const enJuego = new Set(winners);
  const fuera = new Set(anteriores.filter((i) => i >= 0 && i < names.length && !enJuego.has(i)));
  if (!fuera.size) return { names: [...names], winners: [...winners] };
  const quedan = names.map((_, i) => i).filter((i) => !fuera.has(i));
  const nuevo = new Map(quedan.map((i, j) => [i, j] as const));
  return { names: quedan.map((i) => names[i] ?? ""), winners: winners.map((w) => nuevo.get(w) ?? 0) };
}
