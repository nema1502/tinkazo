/**
 * Con qué se arma cada pieza de una persona: triángulos sueltos, cada uno de una cara plana.
 *
 * Una pieza se arma una sola vez y la comparten todos los que la llevan. No sabe de colores: cada cara dice qué tono usa, o qué
 * pedazo de tela lleva encima, y el color lo pone la paleta de cada persona (`colores.ts`). Las medidas son celdas del dibujo
 * grande de `src/personajes/`: una celda de la lista mide 1.
 */

/** Un pedazo de la tela común, en celdas (`telar.ts`). */
export interface Tela {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Es la cara de la persona: cada uno trae la suya, y se corre en cada gesto. */
  readonly cara?: boolean;
}
/** De qué va una cara: de un tono liso o de una tela. */
export type Tono = number | Tela;
export type V3 = readonly [x: number, y: number, z: number];

/** Un anillo de una vuelta: su altura, el medio ancho, el medio fondo y, si no van al medio, cuánto se corre. */
export type Anillo = readonly [y: number, rx: number, rz: number, cz?: number, cx?: number];

export interface OpcionesVuelta {
  /** Cuánto se cortan las esquinas: 0 es una caja y 0,59 un octógono parejo. */
  readonly bisel?: number;
  /** Cuántas caras da la vuelta: 4, 6 u 8. */
  readonly lados?: 4 | 6 | 8;
  /** El tono de la tapa de abajo y de la de arriba. Sin decirlo, quedan abiertas. */
  readonly abajo?: Tono;
  readonly arriba?: Tono;
}

/** Una pieza lista: sus vértices, de a tres por cara. */
export interface Pieza {
  readonly n: number;
  readonly pos: Float32Array;
  readonly nor: Int8Array;
  /** Dónde cae en la tela, en dieciseisavos de celda. */
  readonly uv: Uint16Array;
  /** Hueso, luz propia (0 a 255), si es la cara y si no hace sombra. */
  readonly dato: Uint8Array;
  /** Para dónde se infla cada punta al dibujar el contorno de tinta: el promedio de las caras que se juntan ahí. */
  readonly tinta: Int8Array;
}

/** El contorno de una vuelta, en la unidad. Empieza atrás a la izquierda, pasa por adelante y vuelve por la derecha. */
function contorno(lados: 4 | 6 | 8, b: number): readonly (readonly [number, number])[] {
  const c = 1 - b;
  // El cuadrado que ocupa lo mismo que el octógono que reemplaza, y no el que lo encierra.
  if (lados === 4) return [[-0.86, -0.86], [-0.86, 0.86], [0.86, 0.86], [0.86, -0.86]];
  if (lados === 6) return [[-c, -1], [-1, 0], [-c, 1], [c, 1], [1, 0], [c, -1]];
  return [[-c, -1], [-1, -c], [-1, c], [-c, 1], [c, 1], [1, c], [1, -c], [c, -1]];
}

const resta = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const largo = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unidad = (a: V3): V3 => {
  const l = largo(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A qué parte del alto queda cada anillo, de 0 a 1, midiendo por el perfil: donde se mete para adentro la tela no se estira. */
function perfil(anillos: readonly Anillo[]): number[] {
  const hasta = [0];
  for (let i = 1; i < anillos.length; i++) {
    const [y0, x0, z0] = anillos[i - 1] as Anillo, [y1, x1, z1] = anillos[i] as Anillo;
    hasta.push((hasta[i - 1] as number) + Math.hypot(y1 - y0, (x1 - x0 + z1 - z0) / 2));
  }
  return hasta.map((v) => v / (hasta[hasta.length - 1] || 1));
}

/** Los puntos de un perfil que hacen falta para que no se aparte más de `margen`: con los otros, de lejos, no cambia nada. */
function losQueImportan(p: readonly (readonly number[])[], margen: number): number[] {
  const busca = (a: number, b: number): number[] => {
    const A = p[a] as readonly number[], B = p[b] as readonly number[], d = B.map((v, i) => v - (A[i] as number)), l2 = d.reduce((n, v) => n + v * v, 0) || 1;
    let peor = 0, cual = -1;
    for (let k = a + 1; k < b; k++) {
      const q = (p[k] as readonly number[]).map((v, i) => v - (A[i] as number)), t = Math.max(0, Math.min(1, q.reduce((n, v, i) => n + v * (d[i] as number), 0) / l2)), lejos = Math.hypot(...q.map((v, i) => v - (d[i] as number) * t));
      if (lejos > peor) [peor, cual] = [lejos, k];
    }
    return peor > margen ? [...busca(a, cual), cual, ...busca(cual, b)] : [];
  };
  return [0, ...busca(0, p.length - 1), p.length - 1];
}

/** Lo que tapa la luz del cielo: una bola por la cabeza y otra por el cuerpo, en el lugar que tienen con la persona parada. */
export interface Bulto {
  readonly c: V3;
  readonly r: number;
  /** Los huesos que no oscurece: los suyos. */
  readonly salvo: (hueso: number) => boolean;
}

export class Molde {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly dato: number[] = [];
  private mueve: ((p: V3) => V3) | null = null;
  /** El hueso de lo que se está armando. */
  hueso = 0;
  /** Lo que se arma no hace sombra: el ala de un sombrero le taparía los ojos a su dueño. */
  sinSombra = false;
  /** Lo que se arma no lleva contorno de tinta: las puntas que quedan metidas adentro de otra pieza lo asomarían. */
  sinTinta = false;

  /** La persona de cerca. Sin eso, la de atrás, con la mitad de las caras o menos. */
  readonly fino: boolean;

  constructor(fino: boolean) {
    this.fino = fino;
  }

  /** Lo que se arma adentro va corrido y girado (primero gira en z, después en x y al final en y). */
  en(lugar: V3, [ax, ay, az]: V3, armar: () => void): void {
    const antes = this.mueve, [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
    this.mueve = ([x, y, z]) => {
      const x1 = x * cz - y * sz, y1 = x * sz + y * cz, y2 = y1 * cx - z * sx, z2 = y1 * sx + z * cx;
      const p: V3 = [x1 * cy + z2 * sy + lugar[0], y2 + lugar[1], z2 * cy - x1 * sy + lugar[2]];
      return antes ? antes(p) : p;
    };
    armar();
    this.mueve = antes;
  }

  /** Una cara de tres puntas, vista de afuera en contra del reloj. Con tela, `t` dice dónde cae cada punta. */
  tri(a: V3, b: V3, c: V3, tono: Tono, t?: readonly [number, number, number, number, number, number]): void {
    if (largo(cruz(resta(b, a), resta(c, a))) < 1e-4) return;
    const m = this.mueve, puntas = m ? [m(a), m(b), m(c)] : [a, b, c], esTela = typeof tono === "object";
    puntas.forEach((p, i) => {
      this.pos.push(p[0], p[1], p[2]);
      if (esTela) this.uv.push(tono.cara ? (t?.[i * 2] ?? 0) : tono.x + (t?.[i * 2] ?? 0), tono.cara ? (t?.[i * 2 + 1] ?? 0) : tono.y + (t?.[i * 2 + 1] ?? 0));
      else this.uv.push(tono + 0.5, 0.5);
      this.dato.push(this.hueso, 255, esTela && tono.cara ? 1 : 0, (this.sinSombra ? 1 : 0) + (this.sinTinta ? 2 : 0));
    });
  }

  /** Cuatro puntas. `otra` la parte por la otra diagonal, para que las caras vecinas no queden todas iguales. */
  cuadro(a: V3, b: V3, c: V3, d: V3, tono: Tono, t?: readonly [number, number, number, number, number, number, number, number], otra = false): void {
    if (otra) {
      this.tri(a, b, d, tono, t && [t[0], t[1], t[2], t[3], t[6], t[7]]);
      this.tri(b, c, d, tono, t && [t[2], t[3], t[4], t[5], t[6], t[7]]);
    } else {
      this.tri(a, b, c, tono, t && [t[0], t[1], t[2], t[3], t[4], t[5]]);
      this.tri(a, c, d, tono, t && [t[0], t[1], t[4], t[5], t[6], t[7]]);
    }
  }

  /** Une dos filas de puntos con caras, y cada fila puede cerrar la vuelta. Es la base de casi todo. */
  piel(filas: readonly (readonly V3[])[], tono: Tono | ((fila: number, columna: number) => Tono), cierra = true, tela?: (fila: number, columna: number) => readonly [number, number]): void {
    for (let f = 0; f + 1 < filas.length; f++) {
      const abajo = filas[f] as readonly V3[], arriba = filas[f + 1] as readonly V3[], n = abajo.length;
      for (let i = 0; i < (cierra ? n : n - 1); i++) {
        const j = (i + 1) % n, t = typeof tono === "function" ? tono(f, i) : tono;
        const uv = tela && typeof t === "object" ? ([...tela(f, i), ...tela(f, i + 1), ...tela(f + 1, i + 1), ...tela(f + 1, i)] as unknown as [number, number, number, number, number, number, number, number]) : undefined;
        this.cuadro(abajo[i] as V3, abajo[j] as V3, arriba[j] as V3, arriba[i] as V3, t, uv, (f + i) % 2 > 0);
      }
    }
  }

  /** Una tapa plana, en abanico. `arriba` dice hacia dónde mira. No lleva tinta: el borde ya se lo dan los costados. */
  tapa(puntas: readonly V3[], tono: Tono, arriba: boolean): void {
    const a = puntas[0] as V3, antes = this.sinTinta;
    this.sinTinta = true;
    for (let i = 1; i + 1 < puntas.length; i++) this.tri(a, puntas[arriba ? i : i + 1] as V3, puntas[arriba ? i + 1 : i] as V3, tono);
    this.sinTinta = antes;
  }

  /** Un volumen que da la vuelta, de abajo para arriba: el cuerpo, una manga, la copa de un sombrero. */
  vuelta(todos: readonly Anillo[], pinta: Tono | ((fila: number, columna: number) => Tono), { bisel = 0.3, lados = 8, abajo, arriba }: OpcionesVuelta = {}): void {
    const van = this.fino ? todos.map((_, i) => i) : losQueImportan(todos.map(([y, rx, rz, cz = 0, cx = 0]) => [y, rx, rz, cz, cx]), 1.1), anillos = van.map((i) => todos[i] as Anillo);
    // De lejos una vuelta tiene seis caras, y una manga, cuatro. Quien pinta sigue contando las filas y las ocho caras de siempre.
    const caras = this.fino ? lados : lados === 8 ? 6 : 4, forma = contorno(caras, caras === 4 ? 0 : bisel), n = forma.length, deOcho = [[], [], [], [], [1, 3, 5, 7], [], [1, 2, 3, 5, 6, 7]][caras] as number[] | undefined;
    const tono = typeof pinta === "function" ? (f: number, c: number): Tono => pinta(van[f] as number, this.fino ? c : (deOcho?.[c] ?? c)) : pinta;
    const filas = anillos.map(([y, rx, rz, cz = 0, cx = 0]) => forma.map(([x, z]): V3 => [x * rx + cx, y, z * rz + cz]));
    // La tela se reparte según lo que mide cada cara en el anillo más ancho, y así las rayas no se abren ni se cierran.
    const [, RX, RZ] = anillos.reduce((a, b) => (b[1] + b[2] > a[1] + a[2] ? b : a));
    const hasta = [0];
    for (let i = 0; i < n; i++) {
      const [x0, z0] = forma[i] as readonly [number, number], [x1, z1] = forma[(i + 1) % n] as readonly [number, number];
      hasta.push((hasta[i] as number) + Math.hypot((x1 - x0) * RX, (z1 - z0) * RZ));
    }
    const total = hasta[n] as number, alto = perfil(anillos);
    const tela = (f: number, i: number): readonly [number, number] => {
      const t = typeof tono === "function" ? tono(Math.min(f, anillos.length - 2), i % n) : tono;
      return typeof t === "object" ? [((hasta[i] as number) / total) * t.w, (1 - (alto[f] as number)) * t.h] : [0, 0];
    };
    this.piel(filas, tono, true, tela);
    if (abajo !== undefined && this.fino) this.tapa(filas[0] as V3[], abajo, false);
    if (arriba !== undefined) this.tapa(filas[filas.length - 1] as V3[], arriba, true);
  }

  /**
   * Un paño pegado a la cara de adelante de una vuelta, apenas salido: la llamita de la gorra, el cierre de una campera, la camisa
   * que se ve entre las solapas. `ancho` es el medio ancho a cada altura, y sin decirlo ocupa la cara entera.
   */
  frente(anillos: readonly Anillo[], bisel: number, tono: Tono, sale = 0.14, ancho: (y: number, entero: number) => number = (_, e) => e): void {
    const alto = perfil(anillos), W = anillos.map(([y, rx]) => ancho(y, rx * (1 - bisel))), mayor = Math.max(...W);
    const tela = typeof tono === "object" ? tono : { w: 0, h: 0 }, u = (x: number): number => (x / mayor / 2 + 0.5) * tela.w;
    for (let f = 0; f + 1 < anillos.length; f++) {
      const [a, b] = [anillos[f] as Anillo, anillos[f + 1] as Anillo], [wa, wb] = [W[f] as number, W[f + 1] as number], [za, zb] = [a[2] + (a[3] ?? 0) + sale, b[2] + (b[3] ?? 0) + sale], [ca, cb] = [a[4] ?? 0, b[4] ?? 0];
      const [va, vb] = [(1 - (alto[f] as number)) * tela.h, (1 - (alto[f + 1] as number)) * tela.h];
      this.cuadro([ca - wa, a[0], za], [ca + wa, a[0], za], [cb + wb, b[0], zb], [cb - wb, b[0], zb], tono, [u(-wa), va, u(wa), va, u(wb), vb, u(-wb), vb]);
    }
  }

  /** Una placa recortada, de `z0` a `z1`, vista de frente en contra del reloj: un bolsillo, una credencial, el marco de los lentes. */
  placa(puntas: readonly (readonly [number, number])[], z0: number, z1: number, frente: Tono, canto: number, atras = false): void {
    const xs = puntas.map((p) => p[0]), ys = puntas.map((p) => p[1]), x0 = Math.min(...xs), y1 = Math.max(...ys), tela = typeof frente === "object" ? frente : { w: 0, h: 0 };
    const kx = tela.w / (Math.max(...xs) - x0 || 1), ky = tela.h / (y1 - Math.min(...ys) || 1), n = puntas.length;
    const en = (i: number, z: number): V3 => [xs[i % n] as number, ys[i % n] as number, z], uv = (i: number): [number, number] => [((xs[i] as number) - x0) * kx, (y1 - (ys[i] as number)) * ky];
    for (let i = 1; i + 1 < n; i++) {
      this.tri(en(0, z1), en(i, z1), en(i + 1, z1), frente, [...uv(0), ...uv(i), ...uv(i + 1)]);
      if (atras) this.tri(en(0, z0), en(i + 1, z0), en(i, z0), canto);
    }
    if (this.fino) for (let i = 0; i < n; i++) this.cuadro(en(i, z0), en(i + 1, z0), en(i + 1, z1), en(i, z1), canto);
  }

  /**
   * Una tira que sigue un camino: un mechón, una trenza, una correa, la patilla de los lentes. En cada punto dice cuánto mide de
   * ancho y de grueso; `lado` es para dónde va el ancho. Un mechón tiene lomo (`lomo`), y una correa es chata.
   */
  tira(todos: readonly V3[], gordos: readonly (readonly [ancho: number, grueso: number])[], lado: V3, tono: Tono, lomo = true): void {
    const ancho = (i: number): readonly [number, number] => (gordos[i] ?? gordos[gordos.length - 1]) as readonly [number, number], van = this.fino ? todos.map((_, i) => i) : losQueImportan(todos.map((p, i) => [...p, ...ancho(i)]), 2);
    const puntos = van.map((i) => todos[i] as V3), filas = puntos.map((p, i): V3[] => {
      const eje = unidad(resta(puntos[Math.min(i + 1, puntos.length - 1)] as V3, puntos[Math.max(i - 1, 0)] as V3));
      const fuera = unidad(cruz(lado, eje)), costado = cruz(eje, fuera), [a, g] = ancho(van[i] as number);
      const q = (s: number, t: number): V3 => [p[0] + costado[0] * s + fuera[0] * t, p[1] + costado[1] * s + fuera[1] * t, p[2] + costado[2] * s + fuera[2] * t];
      if (!this.fino) return [q(-a / 2, -g / 2), q(0, g / 2), q(a / 2, -g / 2)];
      return lomo ? [q(-a / 2, 0), q(0, g / 2), q(a / 2, 0), q(0, -g / 2)] : [q(-a / 2, -g / 2), q(-a / 2, g / 2), q(a / 2, g / 2), q(a / 2, -g / 2)];
    });
    const n = filas.length - 1, W = typeof tono === "object" ? tono.w : 0, H = typeof tono === "object" ? tono.h : 0;
    // La tela de una tira se ve de los dos lados, y en los cantos sigue el borde.
    this.piel(filas, tono, true, (f, i) => [(!this.fino ? [0, W / 2, W, 0] : lomo ? [0, W / 2, W, W / 2, 0] : [0, 0, W, W, 0])[i] as number, (f / n) * H]);
    if (!this.fino) return;
    this.tapa(filas[0] as V3[], tono, false);
    this.tapa(filas[n] as V3[], tono, true);
  }

  /** Una bola tallada: un rulo, un pompón, la cuenta de una trenza. */
  bola([x, y, z]: V3, rx: number, ry: number, rz: number, tono: number, giro = 0): void {
    const n = this.fino ? 6 : 4, anillo = (h: number, r: number, g: number): V3[] =>
      Array.from({ length: n }, (_, i): V3 => {
        const a = ((i + g) / n) * Math.PI * 2 + giro;
        return [x - Math.sin(a) * rx * r, y + ry * h, z - Math.cos(a) * rz * r];
      });
    const punta = (h: number): V3[] => Array.from({ length: n }, (): V3 => [x, y + ry * h, z]);
    this.piel(this.fino ? [punta(-1), anillo(-0.42, 0.92, 0), anillo(0.42, 0.92, 0.5), punta(1)] : [punta(-1), anillo(0, 1, 0), punta(1)], tono);
  }

  /**
   * La pieza terminada. Cada cara lleva además una luz propia, que no depende de la luz del juego: se oscurece lo que queda debajo
   * de la cabeza o contra el cuerpo, y cada cara se aparta un poco de la de al lado, como en algo cortado a mano.
   */
  cerrar(reposo: readonly V3[], bultos: readonly Bulto[], semilla = 0): Pieza {
    const n = this.pos.length / 3, pos = Float32Array.from(this.pos), nor = new Int8Array(n * 4), dato = Uint8Array.from(this.dato);
    const uv = Uint16Array.from(this.uv, (v) => Math.round(v * 16)), tinta = new Int8Array(n * 4), juntas = new Map<string, [number, number, number]>();
    const llave = (i: number): string => `${dato[i * 4]} ${Math.round((pos[i * 3] as number) * 16)} ${Math.round((pos[i * 3 + 1] as number) * 16)} ${Math.round((pos[i * 3 + 2] as number) * 16)}`;
    const p = (i: number): V3 => [pos[i * 3] as number, pos[i * 3 + 1] as number, pos[i * 3 + 2] as number];
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = [p(i), p(i + 1), p(i + 2)], N = unidad(cruz(resta(b, a), resta(c, a))), hueso = dato[i * 4] as number, base = reposo[hueso] ?? [0, 0, 0];
      // De 0,94 a 1, según la cara. La del rostro queda pareja: ahí manda el dibujo.
      const propia = dato[i * 4 + 2] ? 1 : 0.94 + (((Math.imul(i + 7 + semilla * 131, 0x9e3779b1) >>> 24) % 16) / 15) * 0.06;
      [a, b, c].forEach((q, k) => {
        const x = q[0] + base[0], y = q[1] + base[1], z = q[2] + base[2];
        let luz = propia * (0.8 + 0.2 * Math.min(1, Math.max(0, y / 14)));
        for (const { c: centro, r, salvo } of bultos) {
          if (salvo(hueso)) continue;
          const d: V3 = [centro[0] - x, centro[1] - y, centro[2] - z], l = Math.max(r * 0.7, largo(d));
          luz *= 1 - 0.62 * Math.max(0, 0.25 + 0.75 * ((d[0] * N[0] + d[1] * N[1] + d[2] * N[2]) / l)) * Math.min(1, (r * r) / (l * l));
        }
        nor.set([Math.round(N[0] * 127), Math.round(N[1] * 127), Math.round(N[2] * 127)], (i + k) * 4);
        dato[(i + k) * 4 + 1] = Math.round(Math.max(0.3, luz) * 255);
        const j = juntas.get(llave(i + k)) ?? [0, 0, 0];
        juntas.set(llave(i + k), [j[0] + N[0], j[1] + N[1], j[2] + N[2]]);
      });
    }
    for (let i = 0; i < n; i++) if ((dato[i * 4 + 3] as number) < 2) {
      const [a, b, c] = unidad(juntas.get(llave(i)) as [number, number, number]);
      tinta.set([Math.round(a * 127), Math.round(b * 127), Math.round(c * 127)], i * 4);
    }
    return { n, pos, nor, uv, dato, tinta };
  }
}
