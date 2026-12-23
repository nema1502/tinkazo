/**
 * Los contornos de los muñecos (`src/games/tres/gente/`), para dibujar a la misma persona donde no hay 3D. Mira cada pieza de frente, sin
 * navegador ni placa de video, sigue el borde de cada color que se ve y lo pasa a unas pocas curvas.
 *
 * Todo va en las unidades del muñeco: el cero está en el piso, entre los dos pies, y hacia arriba es más.
 */
/** Lo que entra en el cuadro, en unidades, y cuántos puntos tiene cada una. */
const X0 = -28, Y0 = -2, ANCHO = 56, ALTO = 72, FINO = 12, W = ANCHO * FINO, H = ALTO * FINO;

/** Qué se ve en cada punto del cuadro: el color de la pieza (o -1), y qué tan adelante está. `tapa` son piezas que solo tapan. */
export function mirar(moldes, tapa = []) {
  const quien = new Int16Array(W * H).fill(-1), Z = new Float32Array(W * H).fill(-1e9);
  for (const [lista, cuenta] of [[tapa, false], [moldes, true]]) for (const { pos, dat, idx, va = () => true } of lista) for (let t = 0; t < idx.length; t += 3) {
    const [i, j, l] = [idx[t], idx[t + 1], idx[t + 2]];
    if (!va(dat, i, pos)) continue;
    const P = [i, j, l].map((k) => [(pos[3 * k] - X0) * FINO, H - (pos[3 * k + 1] - Y0) * FINO, pos[3 * k + 2]]), [A, B, C] = P;
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    // Lo que mira para atrás no se ve.
    if (area >= 0) continue;
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, a = ((B[0] - X) * (C[1] - Y) - (B[1] - Y) * (C[0] - X)) / area, b = ((C[0] - X) * (A[1] - Y) - (C[1] - Y) * (A[0] - X)) / area, c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue;
      const z = A[2] * a + B[2] * b + C[2] * c, p = y * W + x;
      if (z <= Z[p]) continue;
      Z[p] = z;
      quien[p] = cuenta ? dat[4 * i + 3] : -1;
    }
  }
  return { quien, Z };
}

/** Los pedazos sueltos de lo que cumple `es`, del más grande al más chico, cada uno como una máscara sin agujeros. */
export function pedazos({ quien, Z }, es, minimo = 1.2) {
  const libre = Uint8Array.from(quien, (q, p) => +es(q, p % W, (p / W) | 0, Z[p])), salida = [];
  for (let desde = 0; desde < libre.length; desde++) {
    if (!libre[desde]) continue;
    const suyos = [desde];
    libre[desde] = 0;
    for (const p of suyos) for (const q of [p + 1, p - 1, p + W, p - W]) if (libre[q]) { libre[q] = 0; suyos.push(q); }
    if (suyos.length < minimo * FINO * FINO) continue;
    const m = new Uint8Array(W * H), afuera = new Uint8Array(W * H);
    let z = 0;
    for (const p of suyos) { m[p] = 1; z += Z[p]; }
    // Lo que no se alcanza desde el borde del cuadro es un agujero, y se tapa: lo de adentro va pintado encima.
    const van = [0];
    afuera[0] = 1;
    for (const p of van) for (const q of [p + 1, p - 1, p + W, p - W]) if (q >= 0 && q < W * H && !afuera[q] && !m[q] && Math.abs((q % W) - (p % W)) < 2) { afuera[q] = 1; van.push(q); }
    for (let p = 0; p < m.length; p++) m[p] = +!afuera[p];
    salida.push({ m, z: z / suyos.length, area: suyos.length / FINO / FINO });
  }
  return salida.sort((a, b) => b.area - a.area);
}

/** El borde de una máscara, en unidades, dando la vuelta para el lado del reloj y ya suavizado. */
function borde(m) {
  const llena = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x] === 1, p0 = m.indexOf(1), inicio = [p0 % W, (p0 / W) | 0];
  // Por las aristas entre lleno y vacío, con lo lleno siempre a la derecha.
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]], van = [];
  let [x, y] = inicio, d = 0;
  do {
    van.push([x, y]);
    x += D[d][0];
    y += D[d][1];
    const der = [[0, 0], [-1, 0], [-1, -1], [0, -1]], izq = [[0, -1], [0, 0], [-1, 0], [-1, -1]];
    if (llena(x + izq[d][0], y + izq[d][1])) d = (d + 3) % 4;
    else if (!llena(x + der[d][0], y + der[d][1])) d = (d + 1) % 4;
  } while (x !== inicio[0] || y !== inicio[1]);
  const n = van.length, r = Math.min(4, Math.floor(n / 12));
  return van.map((_, i) => {
    let sx = 0, sy = 0, k = 0;
    for (let e = -r; e <= r; e++) { const w = r + 1 - Math.abs(e), q = van[(i + e + n) % n]; sx += q[0] * w; sy += q[1] * w; k += w; }
    return [sx / k / FINO + X0, (H - sy / k) / FINO + Y0];
  });
}

/** Resuelve `A x = b` para varias columnas. */
function resolver(A, B) {
  const n = A.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p], B[i], B[p]] = [A[p], A[i], B[p], B[i]];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = A[j][i] / A[i][i];
      if (!f) continue;
      for (let k = i; k < n; k++) A[j][k] -= f * A[i][k];
      for (let k = 0; k < B[j].length; k++) B[j][k] -= f * B[i][k];
    }
  }
  return B.map((fila, i) => fila.map((v) => v / A[i][i]));
}
/** Un punto de la curva: la que pasa por el medio de cada dos vértices, y se dobla hacia el que está entre ellos. */
const pesos = (t, n) => { const i = Math.floor(t) % n, f = t - Math.floor(t); return [[(i + n - 1) % n, (1 - f) ** 2 / 2], [i, 0.5 + f * (1 - f)], [(i + 1) % n, f * f / 2]]; };
const enCurva = (v, t) => pesos(t, v.length).reduce(([x, y], [i, w]) => [x + v[i][0] * w, y + v[i][1] * w], [0, 0]);

/** Los vértices de la curva cerrada de `n` que mejor sigue a esos puntos. Con `espejo`, los dos costados son iguales y el primero y el del medio van en el eje. */
function ajustar(puntos, n, espejo) {
  const N = puntos.length, paso = Math.max(1, Math.floor(N / 500)), P = puntos.filter((_, i) => i % paso === 0), M = P.length;
  // Donde el borde dobla más van más vértices.
  const largo = [0];
  for (let i = 0; i < M; i++) {
    const a = P[(i + M - 6) % M], b = P[i], c = P[(i + 6) % M], u = [b[0] - a[0], b[1] - a[1]], w = [c[0] - b[0], c[1] - b[1]];
    const giro = Math.abs(Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1])), q = P[(i + 1) % M];
    largo.push(largo[i] + Math.hypot(q[0] - b[0], q[1] - b[1]) * 0.35 + giro * 0.5);
  }
  let t = P.map((_, i) => (largo[i] / largo[M]) * n), v = [];
  for (let vuelta = 0; vuelta < 14; vuelta++) {
    const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1e-4 : 0))), B = Array.from({ length: n }, () => [0, 0]);
    P.forEach((p, i) => { const w = pesos(t[i], n); for (const [a, wa] of w) { for (const [b, wb] of w) A[a][b] += wa * wb; B[a][0] += wa * p[0]; B[a][1] += wa * p[1]; } });
    v = resolver(A, B);
    if (espejo) {
      const e = (i) => (n - i) % n;
      v = v.map((p, i) => [(p[0] - v[e(i)][0]) / 2, (p[1] + v[e(i)][1]) / 2]);
    }
    const S = n * 24, C = Array.from({ length: S }, (_, i) => enCurva(v, i / 24));
    t = P.map((p, i) => {
      let mejor = t[i], d = Infinity;
      for (let k = -30; k <= 30; k++) { const s = (Math.round(t[i] * 24) + k + 2 * S) % S, q = C[s], e = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (e < d) { d = e; mejor = s / 24; } }
      return mejor;
    });
  }
  const errores = P.map((p, i) => { const q = enCurva(v, t[i]); return Math.hypot(q[0] - p[0], q[1] - p[1]); }).sort((a, b) => a - b);
  return { v, error: errores[Math.floor(M * 0.97)] };
}

/** De la máscara a pocas curvas: las menos con las que el borde no se corre más que `tol` unidades. */
export function curvas({ m }, { tol = 0.34, espejo, tope = 40 } = {}) {
  let p = borde(m);
  let dif = 0, area = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { area++; dif += 1 - m[y * W + (W - 1 - x)]; }
  const parejo = espejo ?? dif / area < 0.012;
  if (parejo) {
    // Empieza arriba de todo, en el eje.
    let i = 0;
    p.forEach((q, k) => { if (Math.abs(q[0]) < 0.12 && q[1] > (Math.abs(p[i][0]) < 0.12 ? p[i][1] : -Infinity)) i = k; });
    p = [...p.slice(i), ...p.slice(0, i)];
  }
  for (let n = parejo ? 6 : 5; ; n += parejo ? 2 : 1) {
    const { v, error } = ajustar(p, n, parejo);
    if (error <= tol || n >= tope) return { v: parejo ? v.slice(0, n / 2 + 1) : v, parejo, n, error };
  }
}
/** Todos los vértices de una curva guardada. */
export const enteros = ({ v, parejo }) => (parejo ? [...v, ...v.slice(1, -1).reverse().map(([x, y]) => [-x, y])] : v);
