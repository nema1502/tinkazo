/**
 * El molde de los premios: lo que le hace falta a una cosa de vinilo para parecer de la misma caja que los muñecos. Suma al taller
 * de la gente (`gente/malla.ts`) formas gordas de bordes suaves, calcos que se apoyan solos sobre lo que ya está moldeado y la carita.
 *
 * Un premio mira hacia +z y se mide como los muñecos: una cabeza tiene unos 28 de ancho. Los contornos se recorren hacia la izquierda.
 */
import { bulto, pot, TAU, Taller, torno, tubo, unidad, type Forma, type P3 } from "../gente/malla";

/** El borde de una figura plana. Con `u` de 0 a 1 se le da la vuelta: arranca a la derecha y sube. */
export type Contorno = (u: number) => readonly [x: number, y: number];
export type Punto = readonly [x: number, y: number];

export const elipse = (rx: number, ry = rx): Contorno => (u) => [rx * Math.cos(TAU * u), ry * Math.sin(TAU * u)];
/** Un cuadro de puntas redondas. Con `e` más chico, más cuadrado. */
export const cuadro = (rx: number, ry: number, e = 0.35): Contorno => (u) => [rx * pot(Math.cos(TAU * u), e), ry * pot(Math.sin(TAU * u), e)];
/** Una estrella gordita, con una punta hacia arriba. */
export const estrella = (radio: number, puntas = 5, hondo = 0.52): Contorno => (u) => {
  const a = TAU * u, r = radio * (hondo + (1 - hondo) * (0.5 + 0.5 * Math.cos(a * puntas)) ** 1.15);
  return [-r * Math.sin(a), r * Math.cos(a)];
};
export const corazon = (k: number): Contorno => (u) => {
  const a = -TAU * u;
  return [(k * 17 * Math.sin(a) ** 3) / 16, (k * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2.5)) / 15];
};
/** Por unos puntos, en ronda. `filo`, de 0 a 1, es cuánto se endereza cada lado: con 0 es toda curva. */
export const ronda = (puntos: readonly Punto[], filo = 0): Contorno => (u) => {
  const n = puntos.length, t = (((u % 1) + 1) % 1) * n, i = Math.floor(t), f = t - i, en = (k: number): Punto => puntos[(k + n) % n]!;
  const [a, b, c, d] = [en(i - 1), en(i), en(i + 1), en(i + 2)];
  const va = (k: 0 | 1): number => {
    const recta = b[k] + (c[k] - b[k]) * f;
    return recta + (1 - filo) * (b[k] + 0.5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + f * (3 * (b[k] - c[k]) + d[k] - a[k]))) - recta);
  };
  return [va(0), va(1)];
};
/** Una tarjeta: lados rectos y puntas con radio `r`. Un octavo de la vuelta por punta y otro por lado, así cada punta sale redonda. */
export const tarjeta = (rx: number, ry: number, r: number): Contorno => (u) => {
  const t = ((((u % 1) + 1) % 1) * 8 + 0.5) % 8, i = Math.floor(t), f = t - i, w = rx - r, h = ry - r, q = i >> 1, lado = q % 2 ? w : h;
  // En su cuarto de vuelta: primero el lado y después la punta.
  const a = (f * TAU) / 4, [x, y] = i % 2 ? [(q % 2 ? h : w) + r * Math.cos(a), lado + r * Math.sin(a)] : [(q % 2 ? h : w) + r, lado * (2 * f - 1)];
  return q === 0 ? [x, y] : q === 1 ? [-y, x] : q === 2 ? [-x, -y] : [y, -x];
};
export const corrido = (c: Contorno, dx: number, dy: number, k = 1): Contorno => (u) => {
  const [x, y] = c(u);
  return [dx + k * x, dy + k * y];
};

/** Una figura plana hecha almohada, de medio grosor `g`. Con `e` chico es una placa de canto redondo, y con 1, un globo. */
export const almohada = (c: Contorno, g: number, e = 0.5, z = 0, cx = 0, cy = 0): Forma => (u, v) => {
  const b = (v - 0.5) * Math.PI, k = pot(Math.cos(b), e), [x, y] = c(u);
  return [cx + (x - cx) * k, cy + (y - cy) * k, z + g * pot(Math.sin(b), e)];
};
/** Una argolla que mira de frente (2), acostada (1) o de costado (0). `R2` es su otro radio. */
export const aro = (c: P3, R: number, r: number, eje: 0 | 1 | 2 = 2, R2 = R): Forma => (u, v) => {
  const a = TAU * u, g = TAU * v, x = (R + r * Math.cos(g)) * Math.cos(a), y = (R2 + r * Math.cos(g)) * Math.sin(a), z = r * Math.sin(g);
  return eje === 2 ? [c[0] + x, c[1] + y, c[2] + z] : eje ? [c[0] + y, c[1] + z, c[2] + x] : [c[0] + z, c[1] + x, c[2] + y];
};
/** La misma forma, corrida o doblada punto por punto. */
export const doblada = (f: Forma, dobla: (p: P3) => P3): Forma => (u, v) => dobla(f(u, v));

/** Los colores de la caja: los cuatro de Tinkazo (`personajes/paleta.ts`), sus claros y lo que hace falta para una cosa de verdad. */
export const C = {
  rosa: 0xe93d9c, rosaClaro: 0xff94cc, naranja: 0xff7a1a, durazno: 0xffb27a, menta: 0x00a896, mentaClaro: 0x4fdcc8, violeta: 0x6c4ce0, lila: 0xa48cff,
  crema: 0xfff0dc, blanco: 0xffffff, tinta: 0x1d1430, noche: 0x3a2b5c, rojo: 0xf0444f, bordo: 0xb92a44, verde: 0x3fae55, verdeClaro: 0x8edb7b, cielo: 0x62c4ff, mar: 0x2b7fd6,
  cafe: 0xa9693c, cacao: 0x633a26, miel: 0xe0a066, humo: 0xb9b0cc, plomo: 0x7a7094, oro: 0xffbe2e, piel: 0xf9c9a6, rubor: 0xff8d8d,
} as const;

export interface Cara {
  /** El tamaño, contra el de siempre. */
  readonly k?: number;
  /** Cuánto hay entre los dos ojos. */
  readonly abre?: number;
  /** El color de los cachetes. Con `null`, sin cachetes. */
  readonly rubor?: number | null;
  /** Cuánto baja la boca. Con `null`, sin boca. */
  readonly boca?: number | null;
}

export class Molde extends Taller {
  readonly colores: number[] = [];
  /** Con los ojos cerrados: es el otro cuadro del parpadeo. */
  readonly duerme: boolean;
  private desde = 0;

  constructor(duerme = false) {
    super(0);
    this.duerme = duerme;
  }

  /** Lo que se moldea desde acá va de ese color. */
  de(color: number): this {
    const i = this.colores.indexOf(color);
    this.tinta = i < 0 ? this.colores.push(color) - 1 : i;
    return this;
  }
  forma(f: Forma, cols: number, filas: number): this {
    this.superficie(f, cols, filas);
    return this;
  }
  /** Un bulto con su centro y sus medidas. Con `e` más chico, más caja. */
  caja(c: P3, r: P3, e = 0.32, cols = 20, filas = 10, vuelta = e): this {
    return this.forma(bulto(c, r, e, vuelta), cols, filas);
  }
  bola(c: P3, r: P3 | number, cols = 14, filas = 8): this {
    return this.caja(c, typeof r === "number" ? [r, r, r] : r, 1, cols, filas);
  }
  tubo(puntos: readonly (readonly [number, number, number, number])[], cols = 8, filas = 10, chato = 1, punta = 0.08): this {
    return this.forma(tubo(puntos, chato, punta), cols, filas);
  }
  /** Una pieza de torno: anillos `[altura, radio]`, y si es ovalada, `[altura, ancho, fondo]`. */
  torno(anillos: readonly (readonly [number, number, number?])[], cols = 26, filas = 12): this {
    return this.forma(torno(anillos.map(([y, a, b = a]) => [y, a, b])), cols, filas);
  }
  placa(c: Contorno, g: number, cols = 24, e = 0.5, z = 0, filas = 8, cx = 0, cy = 0): this {
    return this.forma(almohada(c, g, e, z, cx, cy), cols, filas);
  }

  /** Lo que hace `hace` se da vuelta y se lleva entero a su lugar. Los giros van en grados: de cabeceo, de costado y en el plano. */
  grupo(hace: () => void, x: number, y: number, z: number, giro: P3 = [0, 0, 0], k = 1): this {
    const antes = this.desde, i0 = this.pos.length;
    this.desde = this.idx.length;
    hace();
    this.desde = antes;
    const gira = (lista: number[], i: number): void => {
      for (const eje of [2, 0, 1] as const) {
        const a = i + ((eje + 1) % 3), b = i + ((eje + 2) % 3), s = Math.sin((giro[eje] * TAU) / 360), c = Math.cos((giro[eje] * TAU) / 360), p = lista[a]!, q = lista[b]!;
        lista[a] = p * c - q * s;
        lista[b] = p * s + q * c;
      }
    };
    for (let i = i0; i < this.pos.length; i += 3) {
      gira(this.pos, i);
      gira(this.nor, i);
      [x, y, z].forEach((d, e) => { this.pos[i + e] = this.pos[i + e]! * k + d; });
    }
    return this;
  }

  /** Lo más adelante que hay en `x, y`, y hacia dónde mira ahí. Solo mira lo de este grupo, que todavía no se dio vuelta. */
  apoyo(x: number, y: number): readonly [z: number, n: P3] {
    const { pos: p, nor, idx } = this;
    let z = -Infinity, norma: P3 = [0, 0, 1];
    for (let t = this.desde; t < idx.length; t += 3) {
      const a = idx[t]! * 3, b = idx[t + 1]! * 3, c = idx[t + 2]! * 3, bx = p[b]! - p[a]!, by = p[b + 1]! - p[a + 1]!, cx = p[c]! - p[a]!, cy = p[c + 1]! - p[a + 1]!, area = bx * cy - by * cx;
      if (area < 1e-6) continue;
      const dx = x - p[a]!, dy = y - p[a + 1]!, kb = (dx * cy - dy * cx) / area, kc = (bx * dy - by * dx) / area, ka = 1 - kb - kc;
      if (ka < -1e-4 || kb < -1e-4 || kc < -1e-4) continue;
      const en = (l: number[], e: number): number => l[a + e]! * ka + l[b + e]! * kb + l[c + e]! * kc, cerca = en(p, 2);
      if (cerca > z) {
        z = cerca;
        norma = unidad([en(nor, 0), en(nor, 1), en(nor, 2)]);
      }
    }
    return [z === -Infinity ? 0 : z, norma];
  }

  /** Una figura pegada sobre lo que ya está, siguiendo su curva, con el medio más alto que el borde. */
  calco(c: Contorno, alto = 0.45, cols = 18, anillos = 2, sale = 0.1): this {
    const base = this.pos.length / 3, cx = (c(0)[0] + c(0.5)[0]) / 2, cy = (c(0.25)[1] + c(0.75)[1]) / 2, puestos: (readonly [P3, P3])[] = [];
    for (let j = 0; j <= anillos; j++) for (let i = 0; i <= cols; i++) {
      const k = 1 - (j / anillos) ** 0.8, [x, y] = c(i / cols), px = cx + (x - cx) * k, py = cy + (y - cy) * k, [z, n] = this.apoyo(px, py), h = sale + alto * Math.sqrt(1 - k * k), l = Math.hypot(x - cx, y - cy) || 1, s = Math.min(1.6, alto) * k * 0.9;
      puestos.push([[px + n[0] * h, py + n[1] * h, z + n[2] * h], unidad([n[0] + ((x - cx) / l) * s, n[1] + ((y - cy) / l) * s, n[2]])]);
    }
    for (const [p, n] of puestos) this.vertice(p, n);
    for (let j = 0; j < anillos; j++) for (let i = 0; i < cols; i++) {
      const a = base + j * (cols + 1) + i;
      this.cuadro(a, a + 1, a + cols + 2, a + cols + 1);
    }
    return this;
  }
  /** Un renglón: una raya gruesa y pareja, de `ancho` a cada lado. */
  renglon(x: number, y: number, ancho: number, alto = 0.55): this {
    return this.calco(corrido(tarjeta(ancho, alto, alto), x, y), 0.3, 16, 1, 0.22);
  }
  /** Una raya de pincel apoyada sobre lo que ya está. */
  raya(puntos: readonly Punto[], r = 0.4, filas = 8, cols = 5, sale = 0.1): this {
    return this.tubo(puntos.map(([x, y]) => {
      const [z, n] = this.apoyo(x, y);
      return [x + n[0] * sale, y + n[1] * sale, z + n[2] * sale, r] as const;
    }), cols, filas);
  }

  /** La carita: dos ojos redondos con su brillo, los cachetes y una sonrisa chica. Va siempre al final. */
  carita(x: number, y: number, { k = 1, abre = 7.4, rubor = C.rubor, boca = 0 }: Cara = {}): this {
    const trazo = (cx: number, cy: number, puntos: readonly Punto[], r: number): this => this.raya(puntos.map(([a, b]) => [cx + a * k, cy + b * k]), r * k, 8);
    const ojos = [1, -1].map((l) => x + (l * k * abre) / 2);
    if (rubor !== null) {
      this.de(rubor);
      for (const l of [1, -1]) this.calco(corrido(elipse(1.5, 0.95), x + l * k * (abre / 2 + 2.6), y - 2.6 * k, k), 0.12, 10, 2, 0.09);
    }
    this.de(C.tinta);
    for (const ox of ojos) {
      if (this.duerme) trazo(ox, y, [[-1.9, 0.3], [-1.1, -0.55], [0, -0.85], [1.1, -0.55], [1.9, 0.3]], 0.42);
      else this.calco(corrido(elipse(1.95, 2.35), ox, y, k), 0.75 * k, 16, 3);
    }
    if (boca !== null) trazo(x, y - (3.1 + boca) * k, [[-1.75, 0.55], [-1, -0.25], [0, -0.55], [1, -0.25], [1.75, 0.55]], 0.4);
    if (this.duerme) return this;
    this.de(C.blanco);
    for (const ox of ojos) this.calco(corrido(elipse(0.78, 0.9), ox - 0.55 * k, y + 0.85 * k, k), 0.12, 9, 1, 0.1).calco(corrido(elipse(0.36), ox + 0.7 * k, y - 0.95 * k, k), 0.06, 6, 1, 0.1);
    return this;
  }
}
