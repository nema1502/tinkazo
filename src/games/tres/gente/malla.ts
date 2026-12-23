/**
 * El taller donde se moldea un muñeco: superficies suaves, sin una arista viva, con la normal sacada de la forma y no de los
 * triángulos. Por eso la versión de lejos, con la sexta parte de los triángulos, brilla igual que la de cerca.
 *
 * Todo se mide en celdas del dibujo de la lista: un cuadrito de la cara mide 1. El muñeco mira hacia +z y pisa en y = 0.
 */

/** Un punto o una dirección. */
export type P3 = [x: number, y: number, z: number];
/** Una superficie. Con `u` se le da la vuelta (0 es el frente y un cuarto, el costado de +x) y con `v` se sube. */
export type Forma = (u: number, v: number) => P3;
/** Entre qué dos huesos se reparte un punto, y cuánto manda el segundo, de 0 a 1. */
export type Reparto = readonly [uno: number, otro: number, cuanto: number];

export const TAU = Math.PI * 2;
export const tope = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** De 0 a 1 entre `a` y `b`, entrando y saliendo despacio. Con `a` mayor que `b` baja. */
export const suave = (a: number, b: number, x: number): number => {
  const t = tope((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Una potencia que conserva el signo: con 1 sale una elipse y con menos, una caja de puntas redondas. */
export const pot = (x: number, e: number): number => (Math.abs(x) < 1e-9 ? 0 : Math.sign(x) * Math.abs(x) ** e);
/** Raíz cuadrada que no se rompe cuando la cuenta da apenas menos que cero. */
export const raiz = (x: number): number => Math.sqrt(Math.max(0, x));
/** Los cortes de 0 a 1 en `n` partes iguales. */
export const parejo = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => i / n);
/** Los dos costados: el de +x y el de -x. */
export const LADOS = [1, -1] as const;
export const cruz = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const menos = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unidad = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Entre los valores de una lista, siguiendo una curva que pasa por todos. `t` va de 0 a 1. */
export function curva(lista: readonly (readonly number[])[], t: number): number[] {
  const n = lista.length - 1, x = tope(t) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
  const a = lista[i && i - 1]!, b = lista[i]!, c = lista[i + 1]!, d = lista[Math.min(n, i + 2)]!, salida = new Array<number>(b.length);
  for (let k = 0; k < b.length; k++) {
    const p = b[k]!, o = a[k] ?? p, q = c[k] ?? p, r = d[k] ?? p;
    salida[k] = p + 0.5 * f * (q - o + f * (2 * o - 5 * p + 4 * q - r + f * (3 * (p - q) + r - o)));
  }
  return salida;
}

/** De un huevo (1, 1) a una caja de bordes biselados (0,3 y 0,3). El primer exponente es del perfil y el segundo, de la vuelta. */
export const bulto = (c: P3, r: P3, perfil = 1, vuelta = 1): Forma => (u, v) => {
  const a = TAU * u, b = (v - 0.5) * Math.PI, q = pot(Math.cos(b), perfil);
  return [c[0] + r[0] * q * pot(Math.sin(a), vuelta), c[1] + r[1] * pot(Math.sin(b), perfil), c[2] + r[2] * q * pot(Math.cos(a), vuelta)];
};

/** Un tubo que sigue unos puntos, cada uno con su grosor, y termina redondo. `chato` lo aplasta contra su recorrido. */
export function tubo(puntos: readonly (readonly [number, number, number, number])[], chato = 1, punta = 0.16): Forma {
  return (u, v) => {
    const [x = 0, y = 0, z = 0, r = 0] = curva(puntos, v), d = 0.01;
    const sigue = unidad(menos(curva(puntos, Math.min(1, v + d)).slice(0, 3) as P3, curva(puntos, Math.max(0, v - d)).slice(0, 3) as P3));
    // El frente del tubo mira hacia +z, o hacia arriba si el tubo viene de frente.
    const lado = unidad(cruz(sigue, Math.abs(sigue[2]) > 0.8 ? [0, 1, 0] : [0, 0, 1])), frente = cruz(lado, sigue);
    const fin = tope((Math.abs(2 * v - 1) - 1 + 2 * punta) / (2 * punta)), g = r * Math.sqrt(1 - fin * fin), s = Math.sin(TAU * u) * g, c = Math.cos(TAU * u) * g * chato;
    return [x + lado[0] * s + frente[0] * c, y + lado[1] * s + frente[1] * c, z + lado[2] * s + frente[2] * c];
  };
}

/** Un torno: anillos `[altura, medio ancho, medio fondo, z]` en su orden, que pueden subir, bajar o volver hacia adentro. */
export const torno = (anillos: readonly (readonly number[])[], vuelta = 1): Forma => (u, v) => {
  const [y = 0, a = 0, b = 0, z = 0] = curva(anillos, v);
  return [a * pot(Math.sin(TAU * u), vuelta), y, z + b * pot(Math.cos(TAU * u), vuelta)];
};

/** La misma forma en otro lugar: girada alrededor de un eje que pasa por `c`. Los ejes son 0, 1 y 2, y el giro va en grados. */
export const girada = (f: Forma, eje: 0 | 1 | 2, grados: number, c: P3 = [0, 0, 0]): Forma => {
  const i = (eje + 1) % 3, j = (eje + 2) % 3, s = Math.sin((grados * Math.PI) / 180), k = Math.cos((grados * Math.PI) / 180);
  return (u, v) => {
    const p = f(u, v), a = p[i]! - c[i]!, b = p[j]! - c[j]!;
    p[i] = c[i]! + a * k - b * s;
    p[j] = c[j]! + a * s + b * k;
    return p;
  };
};
/** La misma forma del otro lado, con la cara de afuera siempre afuera. */
export const reflejo = (f: Forma): Forma => (u, v) => {
  const [x, y, z] = f(1 - u, v);
  return [-x, y, z];
};
/** Una pieza de los dos costados: se moldea la de +x, y la otra es su reflejo. */
export const delLado = (l: number, f: Forma): Forma => (l > 0 ? f : reflejo(f));
/** Una lámina con grosor: con `u` hasta 0,46 va por la cara de afuera, de 0,5 a 0,96 vuelve por la de adentro, y en el medio están los cantos. */
export const lamina = (afuera: Forma, adentro: Forma): Forma => (u, v) => {
  const w = ((u % 1) + 1) % 1;
  if (w <= 0.46) return afuera(w / 0.46, v);
  if (w >= 0.5 && w <= 0.96) return adentro((0.96 - w) / 0.46, v);
  const k = w < 0.5 ? (w - 0.46) / 0.04 : (1 - w) / 0.04, a = afuera(w < 0.5 ? 1 : 0, v), b = adentro(w < 0.5 ? 1 : 0, v);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
/** Un pedazo de una superficie, de `u0` a `u1` y de `v0` a `v1`. */
export const tramo = (f: Forma, u0: number, u1: number, v0: number, v1: number): Forma => (u, v) => f(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v);

/**
 * Un cuerpo que se conoce por alturas: en cada una, su medio ancho, su medio fondo y cuánto va hacia adelante. Sirve para darle la
 * vuelta y también para apoyarle algo encima, porque dice dónde está su frente en cualquier punto.
 */
export interface Silueta {
  readonly en: (y: number) => readonly [ancho: number, fondo: number, z: number];
  /** Qué tan cuadrada es la vuelta. */
  readonly vuelta: number;
}
export const enAltura = (s: Silueta, u: number, y: number, infla = 0): P3 => {
  const [a, b, z] = s.en(y);
  return [(a + infla) * pot(Math.sin(TAU * u), s.vuelta), y, z + (b + infla) * pot(Math.cos(TAU * u), s.vuelta)];
};
/** Qué tan adelante está la superficie en `x, y`. */
export const alFrente = (s: Silueta, x: number, y: number): number => {
  const [a, b, z] = s.en(y);
  return z + b * (1 - Math.min(1, Math.abs(x / (a || 1))) ** (2 / s.vuelta)) ** (s.vuelta / 2);
};
/** Una silueta de unos anillos `[altura, medio ancho, medio fondo, z]`, de abajo a arriba. */
export function silueta(anillos: readonly (readonly [number, number, number, number?])[], vuelta = 0.8): Silueta {
  const alturas = anillos.map(([y]) => y), medidas = anillos.map(([, ancho, fondo, z = 0]) => [ancho, fondo, z]);
  return {
    vuelta,
    en(y) {
      let i = 0;
      while (i < alturas.length - 2 && y > alturas[i + 1]!) i++;
      const a = alturas[i]!, b = alturas[i + 1]!;
      return curva(medidas, (i + tope((y - a) / (b - a))) / (alturas.length - 1)) as [number, number, number];
    },
  };
}
/** La vuelta entera de una silueta entre dos alturas, inflada lo que diga `infla`. */
export const faja = (s: Silueta, abajo: number, arriba: number, infla: number | ((u: number, v: number) => number) = 0): Forma => (u, v) =>
  enAltura(s, u, abajo + (arriba - abajo) * v, typeof infla === "number" ? infla : infla(u, v));

/** Desde dónde se mira: 0 de cerca, 1 de lejos y 2 de muy lejos, para cuando son cientos. */
export type Nivel = 0 | 1 | 2;

export class Taller {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  /** Por vértice: los dos huesos, cuánto manda el segundo (de 0 a 255) y el color, que es un lugar de la paleta. */
  readonly dat: number[] = [];
  readonly idx: number[] = [];
  /** El color, los huesos y el cero de lo que se moldea ahora. */
  tinta = 0;
  huesos: number | ((p: P3) => Reparto) = 0;
  cero: P3 = [0, 0, 0];
  /** De cerca. Las otras dos versiones llevan menos de la mitad de los cortes, o la cuarta parte, y pierden los detalles. */
  readonly fino: boolean;
  readonly nivel: Nivel;

  constructor(nivel: Nivel) {
    this.nivel = nivel;
    this.fino = nivel === 0;
  }

  vertice(p: P3, n: P3, tinta = this.tinta): number {
    const c = this.cero, q: P3 = [p[0] + c[0], p[1] + c[1], p[2] + c[2]];
    const [uno, otro, cuanto] = typeof this.huesos === "number" ? [this.huesos, this.huesos, 0] : this.huesos(q);
    this.pos.push(...q);
    this.nor.push(...n);
    this.dat.push(uno, otro, Math.round(tope(cuanto) * 255), tinta);
    return this.pos.length / 3 - 1;
  }

  triangulo(a: number, b: number, c: number): void {
    const p = this.pos, junto = (i: number, j: number): boolean => Math.abs(p[3 * i]! - p[3 * j]!) + Math.abs(p[3 * i + 1]! - p[3 * j + 1]!) + Math.abs(p[3 * i + 2]! - p[3 * j + 2]!) < 1e-4;
    if (!junto(a, b) && !junto(b, c) && !junto(c, a)) this.idx.push(a, b, c);
  }

  /** Un cuadro, con las esquinas en ronda y vistas desde afuera. */
  cuadro(a: number, b: number, c: number, d: number): void {
    this.triangulo(a, b, c);
    this.triangulo(a, c, d);
  }

  /**
   * Moldea una superficie. `cols` y `filas` son los cortes de cerca, o dónde va cada uno, de 0 a 1. Con `pinta`, cada cuadro sale
   * de un color entero, como un tejido: así se hacen las guardas y los cuadros de una camisa. Con `tintas`, un color por fila que
   * se funde con el de al lado.
   */
  superficie(f: Forma, cols: number | readonly number[], filas: number | readonly number[], pinta?: (col: number, fila: number) => number, tintas?: readonly number[]): void {
    const cortes = (c: number | readonly number[], minimo: number): readonly number[] => {
      if (typeof c !== "number") return c;
      const n = this.fino ? c : Math.max(c > 3 ? Math.max(2, minimo) : minimo, Math.round(c * (this.nivel < 2 ? 0.42 : 0.26)));
      return parejo(n);
    };
    const us = cortes(cols, 5), vs = cortes(filas, 1), d = 2e-3;
    // La normal sale de la forma, con dos pasos cortos. En las puntas, donde la vuelta mide cero, se mira un poco más adentro.
    const normal = (u: number, v: number): P3 => {
      const w = tope(v, 2 * d, 1 - 2 * d), p = f(u, w);
      return unidad(cruz(menos(f(u + d, w), p), menos(f(u, w + d), p)));
    };
    if (pinta) {
      for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) {
        const tinta = pinta(i, j), en = (x: number, y: number): number => this.vertice(f(us[x]!, vs[y]!), normal(us[x]!, vs[y]!), tinta);
        // Un color negativo deja el lugar vacío: así se hacen los flecos.
        if (tinta >= 0) this.cuadro(en(i, j), en(i + 1, j), en(i + 1, j + 1), en(i, j + 1));
      }
      return;
    }
    const base = this.pos.length / 3, W = us.length;
    vs.forEach((v, j) => { for (const u of us) this.vertice(f(u, v), normal(u, v), tintas?.[j]); });
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = base + j * W + i;
      this.cuadro(a, a + 1, a + W + 1, a + W);
    }
  }

  /**
   * Celdas del dibujo grande apoyadas sobre una superficie, en relieve y con el borde biselado. Cada celda va por su lugar en la grilla,
   * con su color. `lugar` dice dónde cae una esquina de la grilla, y el relieve va de `desde` a `desde + alto`. De lejos, solo la tapa.
   */
  relieve(celdas: ReadonlyMap<number, number>, lugar: (x: number, y: number) => P3, alto: number, desde = 0): void {
    const ANCHO = 48, d = 0.05, bisel = this.fino ? 0.17 : 0, sale = desde + (this.fino ? alto : alto * 0.4), hay = (x: number, y: number): number => +celdas.has(y * ANCHO + x);
    const haciaX = (x: number, y: number): P3 => menos(lugar(x + d, y), lugar(x - d, y)), haciaY = (x: number, y: number): P3 => menos(lugar(x, y + d), lugar(x, y - d));
    const normal = (x: number, y: number): P3 => unidad(cruz(haciaY(x, y), haciaX(x, y)));
    const suma = (a: P3, b: P3, k: number): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    // Una esquina de la tapa. Las de afuera se meten un poco, y de ahí sale el bisel.
    const tapa = (x: number, y: number, tinta: number, n?: P3): number => {
      const [a, b, c, e] = [hay(x - 1, y - 1), hay(x, y - 1), hay(x - 1, y), hay(x, y)], X = x + Math.sign(b + e - a - c) * bisel, Y = y + Math.sign(c + e - a - b) * bisel, suya = normal(X, Y);
      return this.vertice(suma(lugar(X, Y), suya, sale), n ?? suya, tinta);
    };
    const listas = new Set<number>();
    for (const [i, tinta] of celdas) {
      if (listas.has(i)) continue;
      const x = i % ANCHO, y = (i / ANCHO) | 0, igual = (p: number): boolean => celdas.get(p) === tinta && !listas.has(p);
      // Las vecinas del mismo color van juntas, de a tres como mucho para que el relieve acompañe la curva. De lejos, también las de abajo.
      let w = 1, h = 1;
      while (w < 3 && igual(i + w)) w++;
      const fila = (n: number): number[] => Array.from({ length: w }, (_, k) => i + n * ANCHO + k);
      while (!this.fino && h < 3 && fila(h).every(igual)) h++;
      for (let n = 0; n < h; n++) for (const p of fila(n)) listas.add(p);
      this.cuadro(tapa(x, y + h, tinta), tapa(x + w, y + h, tinta), tapa(x + w, y, tinta), tapa(x, y, tinta));
      if (!this.fino) continue;
      // Una pared, de la esquina `x0, y0` a la `x1, y1`, que mira hacia afuera y un poco hacia quien mira.
      const pared = (x0: number, y0: number, x1: number, y1: number, afuera: P3): void => {
        const frente = normal((x0 + x1) / 2, (y0 + y1) / 2), n = unidad(suma(unidad(afuera), frente, 1.3)), pie = (X: number, Y: number): number => this.vertice(suma(lugar(X, Y), frente, desde - 0.15), n, tinta);
        this.cuadro(pie(x0, y0), pie(x1, y1), tapa(x1, y1, tinta, n), tapa(x0, y0, tinta, n));
      };
      const alReves = (p: P3): P3 => [-p[0], -p[1], -p[2]];
      for (let k = x; k < x + w; k++) {
        if (!hay(k, y - 1)) pared(k + 1, y, k, y, alReves(haciaY(k, y)));
        if (!hay(k, y + 1)) pared(k, y + 1, k + 1, y + 1, haciaY(k, y + 1));
      }
      if (!hay(x - 1, y)) pared(x, y, x, y + 1, alReves(haciaX(x, y)));
      if (!hay(x + w, y)) pared(x + w, y + 1, x + w, y, haciaX(x + w, y + 1));
    }
  }
}

/** Una guarda tejida: cada letra de `dibujo` es un color y se repite `veces` dando la vuelta. De lejos es una banda lisa. */
export function guarda(t: Taller, f: Forma, dibujo: readonly string[], veces: number, tintas: Readonly<Record<string, number>>): void {
  const ancho = dibujo[0]!.length, filas = dibujo.length;
  if (t.fino) t.superficie(f, parejo(ancho * veces), parejo(filas), (i, j) => tintas[dibujo[filas - 1 - j]![i % ancho]!] ?? t.tinta);
  else t.superficie(f, 30, 1);
}
