/**
 * La silueta de una imagen sin fondo, como líneas de un SVG: lo que se ve en su lugar mientras la imagen no llegó, o si no llega.
 *
 * Va un poco hacia adentro y con los menos puntos que alcancen, así queda siempre debajo de la imagen y nunca asoma. Se dibuja en un
 * cuadro de 64 y con un borde redondeado de 2, y recibe cuánto tapa la imagen (de 0 a 255) en una grilla de 128 por 128.
 *
 * La `fina` se dibuja en un cuadro de 128, con el mismo borde de 2: ahí entran las patas y las orejas, que en el otro son más angostas que el
 * borde y se pierden.
 */
export const GRILLA = 128;

/** Qué tan lejos está un punto de un tramo. */
function lejos([x, y], [ax, ay], [bx, by]) {
  const largo = (bx - ax) ** 2 + (by - ay) ** 2, t = largo ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / largo)) : 0;
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
}

/** El borde de lo lleno, en rondas de puntos, siempre con lo lleno a la derecha. */
function rondas(lleno, CUADRO) {
  const salen = new Map(), lado = (de, a) => salen.set(`${de}`, [...(salen.get(`${de}`) ?? []), a]), todas = [];
  for (let y = 0; y < CUADRO; y++) for (let x = 0; x < CUADRO; x++) {
    if (!lleno(x, y)) continue;
    if (!lleno(x, y - 1)) lado([x, y], [x + 1, y]);
    if (!lleno(x + 1, y)) lado([x + 1, y], [x + 1, y + 1]);
    if (!lleno(x, y + 1)) lado([x + 1, y + 1], [x, y + 1]);
    if (!lleno(x - 1, y)) lado([x, y + 1], [x, y]);
  }
  while (salen.size) {
    const ronda = [];
    let en = [...salen.keys()][0].split(",").map(Number);
    for (let sigue = salen.get(`${en}`); sigue; sigue = salen.get(`${en}`)) {
      ronda.push(en);
      const a = sigue.pop();
      if (!sigue.length) salen.delete(`${en}`);
      en = a;
    }
    todas.push(ronda);
  }
  return todas;
}

/** La misma línea sin los puntos que se apartan menos que `tosca`. */
function menosPuntos(linea, tosca) {
  const [a, b] = [linea[0], linea[linea.length - 1]];
  let peor = 0, cuanto = 0;
  linea.forEach((p, i) => { const d = lejos(p, a, b); if (d > cuanto) [peor, cuanto] = [i, d]; });
  return cuanto < tosca ? [a, b] : [...menosPuntos(linea.slice(0, peor + 1), tosca).slice(0, -1), ...menosPuntos(linea.slice(peor), tosca)];
}

const area = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - y * u; }, 0)) / 2;

/** Si algo de la silueta, con su borde, se ve donde la imagen no tapa. */
function asoma(formas, tapa, paso) {
  const lados = formas.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]]));
  for (let j = 0; j < GRILLA; j++) for (let i = 0; i < GRILLA; i++) {
    if (tapa[j * GRILLA + i] >= 128) continue;
    const x = (i + 0.5) / paso, y = (j + 0.5) / paso;
    let dentro = false;
    for (const [a, b] of lados) {
      if (lejos([x, y], a, b) < 0.75) return true;
      if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) dentro = !dentro;
    }
    if (dentro) return true;
  }
  return false;
}

export function silueta(tapa, fina = false) {
  if (tapa.length !== GRILLA * GRILLA) throw new Error(`la grilla es de ${GRILLA} por ${GRILLA}`);
  // Cuántos puntos de la grilla mide de lado cada cuadrito del dibujo.
  const paso = fina ? 1 : 2, cuadro = GRILLA / paso, tramo = Array.from({ length: paso }, (_, i) => i);
  const lleno = (x, y) => x >= 0 && y >= 0 && x < cuadro && y < cuadro && tramo.every((j) => tramo.every((i) => tapa[(paso * y + j) * GRILLA + paso * x + i] >= 200));
  const adentro = (x, y) => [-1, 0, 1].every((j) => [-1, 0, 1].every((i) => lleno(x + i, y + j)));
  const borde = rondas(adentro, cuadro).filter((r) => area(r) > 6);
  for (const tosca of [1.8, 1.4, 1.1, 0.9, 0.7, 0.01]) {
    const formas = borde.map((r) => { const medio = r.length >> 1; return [...menosPuntos(r.slice(0, medio + 1), tosca).slice(0, -1), ...menosPuntos([...r.slice(medio), r[0]], tosca).slice(0, -1)]; });
    if (!formas.length || asoma(formas, tapa, paso)) continue;
    return formas.map((r) => `M${r[0].join(" ")}l${r.slice(1).map((p, i) => `${p[0] - r[i][0]} ${p[1] - r[i][1]}`).join(" ")}z`.replaceAll(" -", "-")).join("");
  }
  throw new Error("la silueta asoma por detrás de la imagen");
}
