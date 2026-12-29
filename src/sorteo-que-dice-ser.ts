/**
 * Qué número de sorteo dice ser el propio texto que se cerró con la lista, si dice que no es el primero: `(sorteo 2: el motivo)` o
 * `(draw 2: el motivo)`, como lo escribe `packages/mcp/src/guard.ts` cuando se sortea otra vez para la misma gente. Detrás puede venir
 * cómo se reparten los lugares, también entre paréntesis. Alcanza para no dar el verde entero cuando el otro sorteo no se encuentra: la
 * lista de aquel puede ser otra, haber quedado más atrás de lo que se lee o no estar más en la red.
 *
 * Vive aparte porque es una sola regla para la página de comprobar, el botón de `packages/check` y el `check` de `packages/mcp`.
 */
export function sorteoQueDiceSer(meta: string): number | null {
  if (!meta.endsWith(")")) return null;
  const dice = [...meta.matchAll(/ \((?:sorteo|draw) (\d{1,4}): /g)].map((m) => Number(m[1])).filter((n) => n > 1);
  return dice.at(-1) ?? null;
}
