/**
 * Los dibujos tejidos que llevan de relieve la gorra, la remera y la credencial: la llama de cada una, y la foto con su renglón. Van en
 * cuadritos porque así están bordados. Cada uno dice en qué columna y en qué fila empieza, en una grilla de 48 de ancho.
 */
const TEJIDOS = {
  gorra: [16, 1, ".....#.#", ".....###", ".....###", ".....##.", "#######.", "#######.", "#.#.#.#.", "#.#.#.#."],
  remera: [18, 42, "......#.#..", "......####.", "......#####", "......###..", "#.....###..", "#########..", ".########..", ".########..", ".#.#..#.#..", ".#.#..#.#..", ".#.#..#.#.."],
  credencial: [21, 47, "#####", "#####", "#####", ".....", ".....", "+++++"],
} as const;

/** Un tejido, con el color de cada marca. */
export function tejido(cual: keyof typeof TEJIDOS, colores: Readonly<Record<string, number>>): Map<number, number> {
  const [x0, y0, ...filas] = TEJIDOS[cual];
  return new Map(filas.flatMap((fila, y) => [...fila].flatMap((c, x) => (c === "." ? [] : [[(y0 + y) * 48 + x0 + x, colores[c]!] as const]))));
}
