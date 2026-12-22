/**
 * Los cuadritos con que se dibuja el viaje en micro. Un dibujo es una lista de rectángulos, en su orden, y sale como un SVG
 * con un trazo por color. Nada se mueve adentro del SVG: lo que se mueve es la caja que lo lleva.
 */

/** Un rectángulo: columna, fila, ancho, alto y color. */
export type Px = readonly [x: number, y: number, ancho: number, alto: number, color: string];

export const R = (x: number, y: number, ancho: number, alto: number, color: string): Px => [x, y, ancho, alto, color];

/** Números que parecen al azar y salen siempre iguales: el mismo lugar se ve igual en todos los aparatos. */
export function azar(semilla: number): (desde: number, hasta: number) => number {
  let s = semilla;
  return (desde, hasta) => desde + Math.floor(((s = (s * 16807) % 2147483647) / 2147483647) * (hasta - desde + 1));
}

const pisa = (a: Px, b: Px): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** Hasta cuántos colores para atrás se busca dónde sumar un rectángulo. */
const MEMORIA = 12;

/** Los trazos de un dibujo. Junta los del mismo color mientras no cambie qué tapa a qué. */
export function trazos(px: readonly Px[]): string {
  const grupos: Px[][] = [];
  for (const p of px) {
    let destino: Px[] | undefined;
    for (let i = grupos.length - 1; i >= Math.max(0, grupos.length - MEMORIA); i--) {
      const g = grupos[i] as Px[];
      if (g[0]?.[4] === p[4]) {
        destino = g;
        break;
      }
      if (g.some((otro) => pisa(otro, p))) break;
    }
    if (destino) destino.push(p);
    else grupos.push([p]);
  }
  return grupos.map((g) => `<path fill="${g[0]?.[4]}" d="${g.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join("")}"/>`).join("");
}

export const svg = (ancho: number, alto: number, adentro: string, clase = ""): string =>
  `<svg${clase && ` class="${clase}"`} viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="none" shape-rendering="crispEdges">${adentro}</svg>`;

/** Un dibujo escrito en renglones separados por una barra: cada letra es un color de la paleta, y el punto no pinta nada. */
export function mapa(renglones: string, paleta: Readonly<Record<string, string>>, x = 0, y = 0): Px[] {
  return renglones.split("/").flatMap((fila, j) =>
    [...fila.matchAll(/([^.])\1*/g)].flatMap((t) => {
      const color = paleta[t[1] ?? ""];
      return color ? [R(x + t.index, y + j, t[0].length, 1, color)] : [];
    }),
  );
}

/** Un círculo en escalones. */
export function disco(cx: number, cy: number, radio: number, color: string, paso = 1): Px[] {
  const salida: Px[] = [];
  for (let y = -radio; y <= radio; y += paso) {
    const w = Math.round(Math.sqrt(Math.max(0, radio * radio + radio * 0.6 - y * y)) / paso) * paso;
    if (w > 0) salida.push(R(cx - w, cy + y, w * 2 + paso, paso, color));
  }
  return salida;
}
