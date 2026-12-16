/**
 * Dónde va cada nombre cuando no entra en la figura del juego: todos en una lista al lado, a la letra que se lee. La usa la
 * ruleta en un celular, donde en un gajo angosto solo entraba una letra suelta y nadie sabía cuál era el suyo. Puro, sin PixiJS.
 */

export interface Casilla {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Las casillas de `n` nombres repartidas en las zonas libres, todas del mismo ancho y con la menor cantidad de columnas en la que
 * entran todos (así cada nombre tiene el mayor lugar). `alto` es el de una casilla y `anchoMin` lo menos que puede medir. Con varias
 * zonas se reparten parejo. `null` si no entran todos: entonces no va la lista, porque faltaría alguien.
 */
export function casillasDeLista(n: number, zonas: readonly Casilla[], alto: number, hueco: number, anchoMin: number): Casilla[] | null {
  const filasDe = (z: Casilla): number => Math.max(0, Math.floor((z.h + hueco) / (alto + hueco)));
  for (let cols = 1; cols <= 4; cols++) {
    const ancho = Math.min(...zonas.map((z) => (z.w - (cols - 1) * hueco) / cols));
    if (ancho < anchoMin) return null;
    const caben = zonas.map((z) => filasDe(z) * cols);
    if (caben.reduce((a, b) => a + b, 0) < n) continue;
    const toca = zonas.map(() => 0);
    for (let k = 0; k < n; k++) {
      let menos = -1;
      zonas.forEach((_, j) => {
        if ((toca[j] as number) < (caben[j] as number) && (menos < 0 || (toca[j] as number) < (toca[menos] as number))) menos = j;
      });
      toca[menos] = (toca[menos] as number) + 1;
    }
    return zonas.flatMap((z, j) => {
      const m = toca[j] as number;
      const filas = Math.ceil(m / cols);
      const y0 = z.y + (z.h - (filas * (alto + hueco) - hueco)) / 2;
      const x0 = z.x + (z.w - (cols * (ancho + hueco) - hueco)) / 2;
      return Array.from({ length: m }, (_, i) => ({ x: x0 + Math.floor(i / filas) * (ancho + hueco), y: y0 + (i % filas) * (alto + hueco), w: ancho, h: alto }));
    });
  }
  return null;
}
