/**
 * Pinta el molde del micro sin navegador ni placa de video, y con lo mismo sale siempre lo mismo. La luz es la de los premios y los
 * muñecos (`pintor-de-vinilo.mjs`): un cielo claro, un suelo rosado, el sol arriba a la izquierda y la ventana del estudio reflejada en
 * cada canto. Acá se suman la sombra blanda que hace cada pieza, lo que se oscurece en los rincones y el cromo.
 *
 * Se lo mira de costado y sin perspectiva, apenas desde arriba: lo que está derecho queda derecho y lo que la página pone encima, en su lugar.
 */
import { MIRADA } from "../../src/ui/espera-viva/micro/medidas.ts";

const { abs, max, min, sqrt } = Math;
const hypot = (a, b, c) => sqrt(a * a + b * b + c * c);
const uni = ([a, b, c]) => { const l = hypot(a, b, c) || 1; return [a / l, b / l, c / l]; };
const paso = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const aLineal = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const aSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const color = (h, k = 1) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => aLineal(v / 255) * k);

const CIELO = color(0xfff4ea, 1.7), SUELO = color(0xb98fa8, 1.7), SOL = color(0xfff1dc, 2.05), HACIA_EL_SOL = uni([-70, 95, 110]);
const VENTANA = [[0.778, 0, 0.628], [0.39, 0.785, -0.482], [-0.495, 0.614, 0.614]];
/** Un poco más de luz que en un premio: es una pared grande y lisa, y tiene que verse contenta. */
const EXPONE = 1.24;
/** El violeta de las sombras. */
export const SOMBRA = [42, 24, 64];

/** Junta las piezas en casillas, para no preguntarles a todas en cada punto. */
function casillero(piezas, [x0, y0, x1, y1]) {
  const LADO = 3, AIRE = 3.2, w = Math.ceil((x1 - x0) / LADO), h = Math.ceil((y1 - y0) / LADO), casas = Array.from({ length: w * h }, () => []);
  piezas.forEach((p, k) => {
    for (let j = max(0, Math.floor((p.donde[1] - AIRE - y0) / LADO)); j <= min(h - 1, Math.floor((p.donde[4] + AIRE - y0) / LADO)); j++)
      for (let i = max(0, Math.floor((p.donde[0] - AIRE - x0) / LADO)); i <= min(w - 1, Math.floor((p.donde[3] + AIRE - x0) / LADO)); i++) casas[j * w + i].push(k);
  });
  let cual = -1;
  const f = (x, y, z, justo = 0.8) => {
    let d = 2.8;
    cual = -1;
    const i = Math.floor((x - x0) / LADO), j = Math.floor((y - y0) / LADO);
    if (i < 0 || j < 0 || i >= w || j >= h) return d;
    const casa = casas[j * w + i];
    for (let k = 0; k < casa.length; k++) {
      const p = piezas[casa[k]], b = p.donde, fuera = max(b[0] - x, x - b[3], b[1] - y, y - b[4], b[2] - z, z - b[5]);
      // Lejos de su caja alcanza con lo que falta hasta la caja.
      if (fuera >= d) continue;
      const q = fuera > justo ? fuera : p.f(x, y, z);
      if (q < d) { d = q; cual = casa[k]; }
    }
    return d;
  };
  return { f, cual: () => cual };
}

/** De qué está hecha cada cosa: cuánto brilla, y si es cromo o si alumbra. */
const TRATO = { cromo: "cromo", faro: "luz", ambar: "luz", roja: "luz", adentro: "mate", hueco: "mate", asiento: "mate", pantalla: "mate", goma: "goma" };

/** Lo que va adentro del micro: ahí la luz entra pareja. */
const DENTRO = new Set(["adentro", "asiento", "letra2", "zo2"]), RINCON = [[0.5, 0.9], [1.3, 0.55], [2.6, 0.3]], ESQUINAS = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]];

/** Lo que refleja el cromo del estudio, según hacia dónde mira el rebote. */
function reflejo(x, y, z) {
  const alto = y, piso = [0.5, 0.42, 0.48], cielo = [1.16, 1.13, 1.12], linea = [0.17, 0.14, 0.2];
  const a = paso(-0.02, 0.1, alto), b = paso(-0.85, -0.05, alto), v = paso(0.4, 0.28, abs(x * VENTANA[0][0] + z * VENTANA[0][2])) * paso(0.5, 0.36, abs(x * VENTANA[1][0] + y * VENTANA[1][1] + z * VENTANA[1][2])) * (x * VENTANA[2][0] + y * VENTANA[2][1] + z * VENTANA[2][2] > 0 ? 1 : 0);
  return [0, 1, 2].map((e) => (piso[e] * (1 - b) * 1.5 + linea[e] * b) * (1 - a) + (0.42 + 0.58 * paso(0.05, 0.75, alto)) * cielo[e] * a + v * 0.9);
}

/**
 * Pinta los renglones de `desde` a `hasta` de un cuadro (`x`, `y`, `ancho` y `alto`, en unidades) a `ppu` píxeles por unidad. Devuelve, por
 * cada color pedido y para cada capa, la suma de la luz en RGB y cuánto cubre, y la sombra que cae en los huecos.
 */
export function pintarRenglones({ piezas, cuadro, ppu, desde, hasta, paletas, fino = 2, mirada = MIRADA, parejo = false, hueco = null }) {
  const [X0, Y0, ANCHO] = cuadro, W = Math.round(ANCHO * ppu), filas = hasta - desde, ve = uni([0, mirada, 1]), escena = casillero(piezas, [X0 - 6, Y0 - 9, X0 + ANCHO + 6, Y0 + cuadro[3] + 9]), { f } = escena;
  const adelante = paletas.map(() => new Float32Array(W * filas * 4)), atras = paletas.map(() => new Float32Array(W * filas * 4)), tapa = new Float32Array(W * filas), fuera = new Float32Array(W * filas);
  const tintas = paletas.map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, color(v)])));
  // El sol y la mirada, con la altura hacia arriba. En el molde la altura va hacia abajo: de ahí los signos.
  const [lx, ly, lz] = HACIA_EL_SOL, medio = uni([lx + ve[0], ly + ve[1], lz + ve[2]]), derecha = [1, 0, 0], arriba = [0, ve[2], -ve[1]];
  const sol = (x, y, z, largo = 15, duro = 7) => {
    let s = 1;
    for (let t = 0.35, i = 0; i < 60 && t < largo; i++) {
      const d = f(x + lx * t, y - ly * t, z + lz * t);
      if (d < 0.004) return 0;
      s = min(s, (duro * d) / t + 0.02);
      t += max(0.07, min(d * 0.55, 0.9));
    }
    return s;
  };
  for (let fy = 0; fy < filas * fino; fy++) for (let fx = 0; fx < W * fino; fx++) {
    const sx = X0 + (fx + 0.5) / fino / ppu, sy = Y0 + (desde + (fy + 0.5) / fino) / ppu, px = ((fy / fino) | 0) * W + ((fx / fino) | 0);
    // El rayo entra por delante. Sobre el costado (z = 0) cae justo en su punto.
    let t = -9 / ve[2], d = 9, x = sx, y = 0, z = 0;
    for (let i = 0; i < 150; i++) {
      y = sy - ve[1] * -t;
      z = -t * ve[2];
      d = f(x, y, z);
      if (d < 0.006 || t > 46) break;
      t += d * 0.82;
    }
    const toca = d < 0.05 && t <= 46 ? escena.cual() : -1;
    if (hueco && hueco(sx, sy)) {
      tapa[px] += 1 - sol(sx, sy - ve[1] * 3.4, -3.4, 9, 5);
      fuera[px]++;
    }
    if (toca < 0) continue;
    const p = piezas[toca], de = p.de(x, y, z), trato = TRATO[de] ?? "vinilo", E = 0.03;
    let nx = 0, ny = 0, nz = 0;
    for (const [a, b, c] of ESQUINAS) { const q = p.f(x + a * E, y + b * E, z + c * E); nx += a * q; ny += b * q; nz += c * q; }
    [nx, ny, nz] = uni([nx, -ny, nz]);
    let rincon = 0;
    for (const [h, k] of RINCON) rincon += max(0, h - f(x + nx * h, y - ny * h, z + nz * h, 9)) * k;
    const claro = max(0, 1 - rincon * 0.62), da = nx * lx + ny * ly + nz * lz, llega = parejo ? 1 : da > 0 ? sol(x + nx * 0.06, y - ny * 0.06, z + nz * 0.06) : 0;
    const mira = max(0, nx * ve[0] + ny * ve[1] + nz * ve[2]), vx = nx * derecha[0], vy = ny * arriba[1] + nz * arriba[2], rx = 2 * mira * vx, ry = 2 * mira * vy, rz = 2 * mira * mira - 1;
    const punta = parejo ? 0 : max(0, nx * medio[0] + ny * medio[1] + nz * medio[2]) ** 40 * llega, filo = (1 - mira) ** 3;
    const v = parejo ? 0 : paso(0.36, 0.25, abs(rx * VENTANA[0][0] + rz * VENTANA[0][2])) * paso(0.46, 0.35, abs(rx * VENTANA[1][0] + ry * VENTANA[1][1] + rz * VENTANA[1][2])) * (rx * VENTANA[2][0] + ry * VENTANA[2][1] + rz * VENTANA[2][2] > 0 ? 1 : 0);
    const dentro = DENTRO.has(de), directo = parejo ? 0.62 : max(0, da) * (dentro ? 0.6 : 0.3 + 0.7 * llega), w = parejo ? 0.62 : ny * 0.5 + 0.5, w2 = vy * 0.5 + 0.5, seco = trato === "mate" ? 0.12 : trato === "goma" ? 0.45 : 1, hondo = de === "adentro" ? 0.8 : 1;
    const capa = p.capa(x, y, z, de) === "atras" ? atras : adelante;
    const espejo = trato === "cromo" ? (parejo ? [0.64, 0.63, 0.66] : reflejo(rx, ry, rz)) : null;
    for (let k = 0; k < tintas.length; k++) {
      const base = tintas[k][de], suma = capa[k], o = 4 * px;
      if (!base) throw new Error(`falta el color de ${de}`);
      for (let e = 0; e < 3; e++) {
        const ambiente = (SUELO[e] + (CIELO[e] - SUELO[e]) * w) * (0.32 + 0.68 * claro), luz = (ambiente + SOL[e] * directo) / Math.PI, atraviesa = SOL[e] * [0.16, 0.06, 0.045][e] * (1 - paso(0, 0.75, abs(da))) * claro;
        const brillo = ((CIELO[e] + SOL[e]) / Math.PI) * (v * 0.3 * (0.4 + 0.6 * claro) + filo * (0.06 + 0.15 * w2) * claro + punta * 0.12);
        let c;
        if (espejo) c = espejo[e] * (0.35 + 0.65 * claro) * (0.72 + 0.28 * llega) + brillo * 0.6;
        else if (trato === "luz") c = base[e] * (0.75 + 0.35 * luz) + brillo;
        else c = base[e] * (luz + atraviesa) * hondo + brillo * seco;
        c *= EXPONE;
        suma[o + e] += c < 0.75 ? c : 1 - 0.25 * Math.exp((0.75 - c) / 0.25);
      }
      suma[o + 3]++;
    }
  }
  return { adelante, atras, tapa, fuera, W, filas, total: fino * fino };
}

/** La sombra que cae adentro de un hueco es blanda: cada punto toma la de los de al lado, sin salir del hueco. */
function emparejar(tapa, fuera, ancho) {
  let s = Float32Array.from(tapa, (v, i) => (fuera[i] ? v / fuera[i] : 0));
  const R = 9;
  for (const salto of [1, ancho, 1, ancho]) {
    const otra = new Float32Array(s.length);
    for (let i = 0; i < s.length; i++) {
      if (!fuera[i]) continue;
      let v = 0, n = 0;
      for (let e = -R; e <= R; e++) { const j = i + e * salto; if (fuera[j]) { v += s[j]; n++; } }
      otra[i] = v / n;
    }
    s = otra;
  }
  return s;
}

/** De luz sumada a píxeles RGBA. */
export function aPixeles(suma, total, { tapa, fuera, W: ancho } = {}) {
  const n = suma.length / 4, blanda = tapa && emparejar(tapa, fuera, ancho), salida = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const c = suma[4 * i + 3], cubre = c / total, sombra = blanda ? blanda[i] * 0.42 : 0, alfa = cubre + sombra * (1 - cubre);
    if (!alfa) continue;
    for (let e = 0; e < 3; e++) salida[4 * i + e] = Math.round(((c ? aSrgb(suma[4 * i + e] / c) * 255 : 0) * cubre + SOMBRA[e] * sombra * (1 - cubre)) / alfa);
    salida[4 * i + 3] = Math.round(255 * alfa);
  }
  return salida;
}
