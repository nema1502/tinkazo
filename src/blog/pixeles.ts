/**
 * Una cosa dibujada con cuadritos: un renglón de letras por fila, y cada letra es un color. El punto es vacío.
 *
 *     .kkk.
 *     kwwwk
 *     .kkk.
 *
 * Es la misma manera de dibujar que los personajes. Sale como SVG, sin bordes borrosos a ningún tamaño.
 */
const COLORES: Readonly<Record<string, string>> = {
  k: "#171126", w: "#fff6e9", s: "#d3c3a6", m: "#ff5cb3", M: "#c23a83", t: "#22cdbb", T: "#0e8f83", p: "#9b7bff", P: "#6c4ce0",
  o: "#ff8b3d", O: "#d2611b", y: "#ffd24d", Y: "#dd9a22", g: "#a39ab4", G: "#6f6784",
};

export function trazosDeLaGrilla(grilla: string): string {
  const filas = grilla.split("\n").map((f) => f.trim()).filter(Boolean);
  const ancho = filas[0]?.length ?? 0;
  if (!ancho || filas.some((f) => f.length !== ancho)) throw new Error("una grilla de cuadritos tiene filas de distinto largo");
  const porColor = new Map<string, string>();
  filas.forEach((fila, y) => {
    for (let x = 0; x < ancho; ) {
      const letra = fila[x] as string;
      let hasta = x + 1;
      while (fila[hasta] === letra) hasta++;
      if (letra !== ".") {
        const color = COLORES[letra];
        if (!color) throw new Error(`una grilla de cuadritos usa la letra ${letra}, que no es un color`);
        porColor.set(color, `${porColor.get(color) ?? ""}M${x} ${y}h${hasta - x}v1H${x}z`);
      }
      x = hasta;
    }
  });
  const trazos = [...porColor].map(([color, d]) => `<path d="${d}" fill="${color}"/>`).join("");
  return `<svg class="pix" viewBox="0 0 ${ancho} ${filas.length}" shape-rendering="crispEdges" aria-hidden="true">${trazos}</svg>`;
}
