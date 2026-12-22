/**
 * Cuánto se mete un cuerpo en otro, con los puntos de verdad de cada pieza. Puro: lo usa `audit-largadas.mjs` y se prueba en Node.
 *
 * Una pieza es la lista de sus puntos en el mundo, `[x, y, z, x, y, z, ...]`, y vale por su envoltura convexa: una caja, un cono o una
 * bola lo son, y una figura es muchas piezas. Dos cuerpos convexos no se tocan si hay una dirección que los separa. Se prueban
 * muchas, repartidas por la esfera, y la mejor se afina: si ninguna separa, la que menos los solapa dice cuánto se meten.
 */

/** Direcciones parejas en media esfera: la otra media da lo mismo. */
const DIRECCIONES = Array.from({ length: 110 }, (_, i) => {
  const y = (i + 0.5) / 110, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653;
  return [r * Math.cos(a), y, r * Math.sin(a)];
}).concat([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);

/** La caja de una pieza, `[x0, y0, z0, x1, y1, z1]`. */
export function cajaDe(p) {
  const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let e = 0; e < 3; e++) {
    c[e] = Math.min(c[e], p[i + e]);
    c[e + 3] = Math.max(c[e + 3], p[i + e]);
  }
  return c;
}
export const unirCajas = (cajas) => cajas.reduce((u, c) => [Math.min(u[0], c[0]), Math.min(u[1], c[1]), Math.min(u[2], c[2]), Math.max(u[3], c[3]), Math.max(u[4], c[4]), Math.max(u[5], c[5])]);
export const seTocan = (a, b) => a[0] < b[3] && b[0] < a[3] && a[1] < b[4] && b[1] < a[4] && a[2] < b[5] && b[2] < a[5];

function solape(A, B, [dx, dy, dz]) {
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (let i = 0; i < A.length; i += 3) {
    const v = A[i] * dx + A[i + 1] * dy + A[i + 2] * dz;
    if (v < a0) a0 = v;
    if (v > a1) a1 = v;
  }
  for (let i = 0; i < B.length; i += 3) {
    const v = B[i] * dx + B[i + 1] * dy + B[i + 2] * dz;
    if (v < b0) b0 = v;
    if (v > b1) b1 = v;
  }
  return Math.min(a1 - b0, b1 - a0);
}
const unidad = ([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  // Dos cuerpos con el mismo centro no dan ninguna dirección: se empieza por la de arriba.
  return l > 1e-9 ? [x / l, y / l, z / l] : [0, 1, 0];
};
const centro = (p) => {
  const c = [0, 0, 0];
  for (let i = 0; i < p.length; i++) c[i % 3] += p[i];
  return c.map((v) => (v * 3) / p.length);
};

/** Cuánto se meten dos piezas, en las unidades de sus puntos: 0 o menos si no se tocan. Nunca dice de menos. */
export function cuantoSeMeten(A, B) {
  const ca = centro(A), cb = centro(B);
  let mejor = unidad([cb[0] - ca[0], cb[1] - ca[1], cb[2] - ca[2]]), min = solape(A, B, mejor);
  for (const d of DIRECCIONES) {
    if (min <= 0) return min;
    const s = solape(A, B, d);
    if (s < min) [min, mejor] = [s, d];
  }
  // La mejor, afinada: se mueve de a poco para los costados mientras mejore.
  for (let paso = 0.12; paso > 0.002 && min > 0; ) {
    const otro = Math.abs(mejor[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = unidad([mejor[1] * otro[2] - mejor[2] * otro[1], mejor[2] * otro[0] - mejor[0] * otro[2], mejor[0] * otro[1] - mejor[1] * otro[0]]);
    const v = [mejor[1] * u[2] - mejor[2] * u[1], mejor[2] * u[0] - mejor[0] * u[2], mejor[0] * u[1] - mejor[1] * u[0]];
    let mejoro = false;
    for (let k = 0; k < 8; k++) {
      const c = Math.cos((k * Math.PI) / 4) * paso, s = Math.sin((k * Math.PI) / 4) * paso;
      const d = unidad([mejor[0] + u[0] * c + v[0] * s, mejor[1] + u[1] * c + v[1] * s, mejor[2] + u[2] * c + v[2] * s]);
      const q = solape(A, B, d);
      if (q < min - 1e-9) {
        [min, mejor] = [q, d];
        mejoro = true;
        break;
      }
    }
    if (!mejoro) paso /= 2;
  }
  return min;
}

/** El contorno convexo de unos puntos de la pantalla `[[x, y], ...]`. */
export function contornoDe(puntos) {
  const ps = [...puntos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lado = (lista) => {
    const s = [];
    for (const p of lista) {
      while (s.length > 1 && (s.at(-1)[0] - s.at(-2)[0]) * (p[1] - s.at(-2)[1]) - (s.at(-1)[1] - s.at(-2)[1]) * (p[0] - s.at(-2)[0]) <= 0) s.pop();
      s.push(p);
    }
    s.pop();
    return s;
  };
  return ps.length < 3 ? ps : [...lado(ps), ...lado(ps.reverse())];
}
/** Si el punto queda adentro del contorno. */
export function adentroDe([x, y], c) {
  if (c.length < 3) return false;
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false;
  }
  return true;
}
