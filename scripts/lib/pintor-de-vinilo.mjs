/**
 * El vinilo de los muñecos y de los premios, pintado sin navegador ni placa de video: la misma cuenta que hace el sombreador de
 * `src/games/tres/gente/vinilo.ts`, punto por punto. Con lo mismo sale siempre la misma imagen, en cualquier máquina.
 *
 * La luz es la de los retratos de los muñecos: un cielo claro, un suelo rosado y el sol arriba a la izquierda de quien mira.
 */
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const uni = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const paso = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const aLineal = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), aSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const color = (h, k = 1) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => aLineal(v / 255) * k);

const CIELO = color(0xfff4ea, 1.7), SUELO = color(0xb98fa8, 1.7), SOL = color(0xfff1dc, 2.05), HACIA_EL_SOL = uni([-70, 95, 110]);
/** Los tres ejes de la ventana del estudio, que se refleja siempre arriba a la izquierda. */
const VENTANA = [[0.778, 0, 0.628], [0.39, 0.785, -0.482], [-0.495, 0.614, 0.614]];
/** Cuánto entra en el cuadro, lo mismo para todos, en las unidades del muñeco: por eso en una fila parecen hermanos. */
export const ENCUADRE = 43;
/** Cuánto mide ahí adentro el lado más largo de cada uno. */
const LADO = 38;
/** Cuánto se mira desde arriba, en grados, y el detalle de la sombra. */
const CABECEO = 17, SOMBRA = 512;
/** La sombra del piso: cuántas casillas tiene, cuánto mide cada una y a qué altura una cosa ya casi no la hace. */
const PISO = 96, CASILLA = 0.7, ALTURA = 5;

/** De dónde a dónde llega una pieza en cada eje. */
export function medidas(pos) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3], pos[i]);
    max[i % 3] = Math.max(max[i % 3], pos[i]);
  }
  return { min, max };
}

/** Recorre los puntos de un triángulo, con cuánto manda cada esquina. */
function triangulo(A, B, D, w, h, pone) {
  const area = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]);
  if (!area) return;
  const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], D[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], B[0], D[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], D[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], B[1], D[1])));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const X = x + 0.5, Y = y + 0.5, a = ((B[0] - X) * (D[1] - Y) - (B[1] - Y) * (D[0] - X)) / area, b = ((D[0] - X) * (A[1] - Y) - (D[1] - Y) * (A[0] - X)) / area, c = 1 - a - b;
    if (a >= 0 && b >= 0 && c >= 0) pone(y * w + x, a, b, c);
  }
}

/**
 * Una pieza de tres cuartos y un poco desde arriba, en un cuadro de `lado` píxeles, con su sombra en el piso y sin fondo. Devuelve los
 * píxeles en RGBA. `pieza` es un molde: `pos`, `nor`, `dat`, `idx` y `colores`. `como` es otra pieza de la que se toma el encuadre.
 */
export function pintar(pieza, lado, { giro = -22, fino = 4, como = pieza } = {}) {
  const N = lado * fino, n = pieza.pos.length / 3, { min, max } = medidas(como.pos), cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
  const g = (giro * Math.PI) / 180, cg = Math.cos(g), sg = Math.sin(g), p = (CABECEO * Math.PI) / 180;
  // La cámara: hacia la derecha, hacia arriba y hacia quien mira.
  const D = [1, 0, 0], A = [0, Math.cos(p), -Math.sin(p)], V = [0, Math.sin(p), Math.cos(p)], medioCamino = uni([0, 1, 2].map((e) => HACIA_EL_SOL[e] + V[e]));
  const gira = (x, y, z) => [x * cg + z * sg, y, -x * sg + z * cg], suelto = (pos, i) => gira(pos[i] - cx, pos[i + 1] - min[1], pos[i + 2] - cz);
  // Todos llenan lo mismo: su lado más largo, ya de tres cuartos, mide `LADO`.
  let izq = Infinity, der = -Infinity, piso = Infinity, techo = -Infinity;
  for (let i = 0; i < como.pos.length; i += 3) {
    const q = suelto(como.pos, i), y = punto(q, A);
    izq = Math.min(izq, q[0]);
    der = Math.max(der, q[0]);
    piso = Math.min(piso, y);
    techo = Math.max(techo, y);
  }
  const k = LADO / Math.max(der - izq, techo - piso), puesto = (pos, i) => suelto(pos, i).map((v) => v * k);
  const mundo = [], normas = [], tintas = pieza.colores.map((c) => color(c));
  for (let i = 0; i < n; i++) {
    mundo.push(puesto(pieza.pos, 3 * i));
    normas.push(gira(pieza.nor[3 * i], pieza.nor[3 * i + 1], pieza.nor[3 * i + 2]));
  }
  // Queda en el medio de lado a lado, y todos pisan a la misma altura: en una fila están sobre el mismo estante.
  const medio = ((izq + der) / 2) * k, escala = N / ENCUADRE, sube = piso * k - (ENCUADRE - LADO) / 2 - 0.3, enCuadro = (q) => [(q[0] - medio) * escala + N / 2, N - (punto(q, A) - sube) * escala, punto(q, V)];
  // Lo que ve el sol, para la sombra que se hace a sí mismo.
  const sd = uni(cruz([0, 1, 0], HACIA_EL_SOL)), sa = cruz(HACIA_EL_SOL, sd), R = 34, mapa = new Float32Array(SOMBRA * SOMBRA).fill(-Infinity);
  const enSol = (q) => { const v = [q[0] - medio, q[1] - 14, q[2]]; return [((punto(v, sd) / R + 1) * SOMBRA) / 2, ((punto(v, sa) / R + 1) * SOMBRA) / 2, punto(v, HACIA_EL_SOL)]; };
  const Z = new Float32Array(N * N).fill(-Infinity), quien = new Int32Array(N * N).fill(-1), PA = new Float32Array(N * N), PB = new Float32Array(N * N), plano = mundo.map(enCuadro), alSol = mundo.map(enSol);
  for (let t = 0; t < pieza.idx.length; t += 3) {
    const [i, j, l] = [pieza.idx[t], pieza.idx[t + 1], pieza.idx[t + 2]], [P, Q, S] = [plano[i], plano[j], plano[l]];
    triangulo(alSol[i], alSol[j], alSol[l], SOMBRA, SOMBRA, (px, a, b, c) => { mapa[px] = Math.max(mapa[px], alSol[i][2] * a + alSol[j][2] * b + alSol[l][2] * c); });
    // Lo que mira para atrás no se ve.
    if ((Q[0] - P[0]) * (S[1] - P[1]) - (Q[1] - P[1]) * (S[0] - P[0]) >= 0) continue;
    triangulo(P, Q, S, N, N, (px, a, b, c) => {
      const z = P[2] * a + Q[2] * b + S[2] * c;
      if (z <= Z[px]) return;
      Z[px] = z;
      quien[px] = t;
      PA[px] = a;
      PB[px] = b;
    });
  }
  /** Cuánto sol llega a un punto, de 0 a 1. `ancho` y `r` dicen qué tan blando es el borde de la sombra. */
  const llega = (q, ancho, r) => {
    const [x, y, z] = enSol(q);
    let s = 0;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const X = Math.round(x + a * ancho), Y = Math.round(y + b * ancho);
      if (X < 0 || Y < 0 || X >= SOMBRA || Y >= SOMBRA || mapa[Y * SOMBRA + X] <= z + 0.55) s++;
    }
    return s / (2 * r + 1) ** 2;
  };
  // La sombra del piso es una mancha suave justo debajo: pesa más lo que está más cerca del piso.
  let mancha = new Float32Array(PISO * PISO);
  const enPiso = mundo.map((q) => [(q[0] - medio) / CASILLA + PISO / 2, q[2] / CASILLA + PISO / 2]);
  for (let t = 0; t < pieza.idx.length; t += 3) {
    const [i, j, l] = [pieza.idx[t], pieza.idx[t + 1], pieza.idx[t + 2]], peso = Math.exp(-Math.min(mundo[i][1], mundo[j][1], mundo[l][1]) / ALTURA) - 0.08;
    triangulo(enPiso[i], enPiso[j], enPiso[l], PISO, PISO, (px) => { mancha[px] = Math.max(mancha[px], peso); });
  }
  for (let vez = 0; vez < 6; vez++) {
    const otra = new Float32Array(PISO * PISO), salto = vez % 2 ? PISO : 1;
    for (let i = 3 * PISO; i < PISO * (PISO - 3); i++) for (let e = -2; e <= 2; e++) otra[i] += mancha[i + e * salto] / 5;
    mancha = otra;
  }
  const oscuro = (x, z) => {
    const a = (x - medio) / CASILLA + PISO / 2 - 0.5, b = z / CASILLA + PISO / 2 - 0.5, i = Math.floor(a), j = Math.floor(b), f = a - i, h = b - j, en = (c, d) => (c < 0 || d < 0 || c >= PISO || d >= PISO ? 0 : mancha[d * PISO + c]);
    return (en(i, j) * (1 - f) + en(i + 1, j) * f) * (1 - h) + (en(i, j + 1) * (1 - f) + en(i + 1, j + 1) * f) * h;
  };
  const suma = new Float32Array(lado * lado * 4), cielo = CIELO.map((c, i) => (c + SOL[i]) / Math.PI);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = y * N + x, t = quien[px], o = 4 * (((y / fino) | 0) * lado + ((x / fino) | 0));
    if (t < 0) continue;
    const [i, j, l] = [pieza.idx[t], pieza.idx[t + 1], pieza.idx[t + 2]], a = PA[px], b = PB[px], c = 1 - a - b, mezcla = (lista, e) => lista[i][e] * a + lista[j][e] * b + lista[l][e] * c;
    const nn = uni([mezcla(normas, 0), mezcla(normas, 1), mezcla(normas, 2)]), q = [mezcla(mundo, 0), mezcla(mundo, 1), mezcla(mundo, 2)], base = tintas[pieza.dat[4 * i + 3]];
    const vista = [punto(nn, D), punto(nn, A), punto(nn, V)], mira = Math.max(0, vista[2]), rebota = [2 * mira * vista[0], 2 * mira * vista[1], 2 * mira * vista[2] - 1];
    const da = punto(nn, HACIA_EL_SOL), sol = Math.max(0, da) * (0.42 + 0.58 * llega(q, 1.5, 1)), punta = Math.max(0, punto(nn, medioCamino)) ** 40;
    const ventana = paso(0.36, 0.25, Math.abs(punto(rebota, VENTANA[0]))) * paso(0.46, 0.35, Math.abs(punto(rebota, VENTANA[1]))) * (punto(rebota, VENTANA[2]) > 0 ? 1 : 0), filo = (1 - mira) ** 3, w = nn[1] * 0.5 + 0.5, w2 = vista[1] * 0.5 + 0.5;
    for (let e = 0; e < 3; e++) {
      const luz = (SUELO[e] + (CIELO[e] - SUELO[e]) * w + SOL[e] * sol) / Math.PI, atraviesa = SOL[e] * [0.16, 0.06, 0.045][e] * (1 - paso(0, 0.75, Math.abs(da)));
      suma[o + e] += Math.min(1, base[e] * (luz + atraviesa) + cielo[e] * (ventana * 0.3 + filo * (0.1 + 0.26 * w2) + punta * 0.12));
    }
    suma[o + 3]++;
  }
  const salida = new Uint8ClampedArray(lado * lado * 4), total = fino * fino;
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const o = 4 * (y * lado + x), cubre = suma[o + 3] / total;
    let debajo = 0;
    if (cubre < 1) {
      // Dónde toca el piso lo que se mira ahí. Hacia los bordes del cuadro se apaga.
      const q0 = ((x + 0.5) * fino - N / 2) / escala + medio, q1 = (N - (y + 0.5) * fino) / escala + sube;
      debajo = 0.42 * oscuro(q0, -q1 / Math.sin(p)) * paso(ENCUADRE / 2, ENCUADRE / 2 - 3, Math.abs(q0 - medio)) * paso(sube, sube + 2, q1);
    }
    const alfa = cubre + debajo * (1 - cubre);
    if (!alfa) continue;
    // El color de la sombra es un violeta oscuro.
    for (let e = 0; e < 3; e++) salida[o + e] = Math.round((aSrgb(suma[o + e] / Math.max(1, suma[o + 3])) * 255 * cubre + [42, 24, 64][e] * debajo * (1 - cubre)) / alfa);
    salida[o + 3] = Math.round(255 * alfa);
  }
  return salida;
}
