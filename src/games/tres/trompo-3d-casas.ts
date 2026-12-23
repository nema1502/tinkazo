import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Vector3 } from "three";
import { hash } from "./ids";

/**
 * Lo construido del barrio del trompo: las casas de ladrillo visto a medio terminar, el cholet, el muro pintado con rayas de
 * aguayo, el arco y los postes de luz con sus cables. Solo geometría con sus colores: todo termina junto en tres dibujos.
 * Las medidas van en radios del ruedo.
 */

type P3 = readonly [number, number, number];
type P2 = readonly [number, number];

/** Junta caras de colores en una sola geometría. */
export class Obra {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly c = new Color();
  private readonly m = new Matrix4();
  private readonly v = new Vector3();
  private readonly n = new Vector3();

  get vacia(): boolean {
    return this.pos.length === 0;
  }
  /** Desde acá todo va corrido a `(x, y, z)` y girado. */
  en(x: number, y: number, z: number, giro = 0): this {
    this.m.makeRotationY(giro).setPosition(x, y, z);
    return this;
  }
  /** Una cara de tres o cuatro puntas, en el orden contrario al reloj vista desde afuera. */
  cara(color: number, normal: P3, p: readonly P3[], uv?: readonly P2[]): void {
    this.c.setHex(color);
    this.n.set(...normal).transformDirection(this.m);
    for (const k of p.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) {
      this.v.set(...(p[k] as P3)).applyMatrix4(this.m);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.nor.push(this.n.x, this.n.y, this.n.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.uv.push(...(uv?.[k] ?? [0.1, 0.1]));
    }
  }
  /** Una cara que mira de frente, a la profundidad `z`. */
  frente(color: number, p: readonly P2[], z: number): void {
    this.cara(color, [0, 0, 1], p.map(([x, y]) => [x, y, z] as const));
  }
  /** Una caja sin la cara de atrás ni la de abajo, que nunca se ven. */
  caja(color: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, arriba = color): void {
    const K = 2.6;
    const lado = (n: P3, a: P3, b: P3, ua: number, ub: number): void =>
      this.cara(color, n, [[a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]]], [[ua * K, y0 * K], [ub * K, y0 * K], [ub * K, y1 * K], [ua * K, y1 * K]]);
    lado([0, 0, 1], [x0, 0, z1], [x1, 0, z1], x0, x1);
    lado([1, 0, 0], [x1, 0, z1], [x1, 0, z0], z1, z0);
    lado([-1, 0, 0], [x0, 0, z0], [x0, 0, z1], z0, z1);
    this.cara(arriba, [0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
  }
  geo(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

/** Las tres obras del barrio: el ladrillo, todo lo demás, y lo que está prendido. */
export interface Obras {
  ladrillo: Obra;
  liso: Obra;
  luz: Obra;
}

export const LADRILLO = [0xc8663a, 0xbd5a34, 0xd07448, 0xb96a45];
/** Los colores de un aguayo. */
export const AGUAYO = [0xe5308f, 0xffc629, 0x0fa58f, 0xff7a1a, 0x6c4ce0, 0xfff2d8, 0xd8263f];
const CEMENTO = 0xa9a096, VIDRIO = 0x31405c, MARCO = 0xf0e6d4;
/** Lo que mide de alto un piso. */
const PISO = 0.4;

const mezcla = (a: number, b: number, k: number): number => new Color(a).lerp(new Color(b), k).getHex();
const cuadro = (x: number, y0: number, y1: number, m: number): P2[] => [[x - m, y0], [x + m, y0], [x + m, y1], [x - m, y1]];

/** Una casa como casi todas: columnas y losas de cemento, y arriba calamina, o una terraza con los fierros que esperan otro piso y su tanque de agua. */
export function casa(o: Obras, i: number, x: number, z: number, w: number, d: number, pisos: number, giro: number, prendida: boolean): void {
  const { ladrillo, liso, luz } = o, color = LADRILLO[i % 4] as number, H = pisos * PISO, a = w / 2, b = d / 2;
  for (const q of [ladrillo, liso, luz]) q.en(x, 0, z, giro);
  ladrillo.caja(color, -a, a, 0, H, -b, b);
  for (let p = 1; p <= pisos; p++) liso.caja(CEMENTO, -a - 0.015, a + 0.015, p * PISO - 0.045, p * PISO, -b, b + 0.015);
  for (const s of [-1, 1]) liso.caja(CEMENTO, s * a - 0.03, s * a + 0.03, 0, H, b - 0.03, b + 0.02);
  const vanos = Math.max(2, Math.round(w / 0.42));
  for (let p = 0; p < pisos; p++) for (let k = 0; k < vanos; k++) {
    const cx = -a + (w * (k + 0.5)) / vanos, y0 = p * PISO + 0.12;
    if (p === 0 && k === i % vanos) {
      liso.caja(AGUAYO[(i * 3) % 5] as number, cx - 0.09, cx + 0.09, 0, 0.33, b, b + 0.012);
      continue;
    }
    const y1 = y0 + 0.17, prende = prendida && hash(i * 31 + p * 7 + k, 61) > 0.42;
    liso.caja(MARCO, cx - 0.1, cx + 0.1, y0 - 0.014, y1 + 0.014, b, b + 0.012);
    (prende ? luz : liso).frente(prende ? (hash(i + p * 3 + k, 62) > 0.3 ? 0xffd070 : 0xffeeb8) : VIDRIO, cuadro(cx, y0, y1, 0.085), b + 0.016);
    liso.caja(MARCO, cx - 0.006, cx + 0.006, y0, y1, b + 0.012, b + 0.022);
  }
  if (i % 3 === 0) {
    // Calamina a un agua, con sus canales.
    const n = Math.round(w / 0.07), chapa = (i % 9 === 0 ? 0xb5533c : i % 2 ? 0x7d95a2 : 0x9fb0b8), sombra = mezcla(chapa, 0x2a2436, 0.22);
    for (let k = 0; k < n; k++) {
      const x0 = -a - 0.05 + ((w + 0.1) * k) / n, x1 = x0 + (w + 0.1) / n;
      liso.cara(k % 2 ? chapa : sombra, [0, 0.95, 0.3], [[x0, H + 0.015, b + 0.08], [x1, H + 0.015, b + 0.08], [x1, H + 0.2, -b], [x0, H + 0.2, -b]]);
    }
    liso.frente(mezcla(chapa, 0x2a2436, 0.45), cuadro(0, H, H + 0.02, a + 0.05), b + 0.08);
    return;
  }
  ladrillo.caja(color, -a, a, H, H + 0.07, b - 0.05, b, CEMENTO);
  for (const s of [-1, 0, 1]) for (const k of [-0.012, 0.012]) {
    const X = s * (a - 0.03) + k;
    liso.caja(0x6b4a3c, X - 0.004, X + 0.004, H, H + 0.2 + 0.05 * hash(i + s, 63), b - 0.04, b - 0.032);
  }
  const tx = (hash(i, 64) - 0.5) * w * 0.5, tanque = i % 2 ? 0x23262f : 0x2f7fc4, r = 0.085;
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2, m = (a0 + a1) / 2;
    const en = (an: number, y: number): P3 => [tx + Math.sin(an) * r, y, -0.02 + Math.cos(an) * r];
    liso.cara(tanque, [Math.sin(m), 0, Math.cos(m)], [en(a0, H + 0.05), en(a1, H + 0.05), en(a1, H + 0.23), en(a0, H + 0.23)]);
    liso.cara(tanque, [0, 1, 0], [en(a0, H + 0.23), en(a1, H + 0.23), [tx, H + 0.27, -0.02]]);
  }
}

/** Lo que mide de ancho el cholet. */
export const ANCHO_CHOLET = 1.5;

/** El cholet: la casa de colores de la arquitectura neoandina, con sus ventanas escalonadas, sus rombos y su chalet en la punta. */
export function cholet({ liso, luz }: Obras, x: number, z: number, giro: number, prendida: boolean): void {
  const a = ANCHO_CHOLET / 2, b = 0.5, H = PISO * 3, f = b + 0.02, vivo = prendida ? luz : liso;
  liso.en(x, 0, z, giro);
  luz.en(x, 0, z, giro);
  liso.caja(0x0f9a7e, -a, a, 0, H, -b, b, 0xffc629);
  const rombo = (c: number, X: number, Y: number, rx: number, ry: number, en: number): void => liso.frente(c, [[X - rx, Y], [X, Y - ry], [X + rx, Y], [X, Y + ry]], en);
  // La planta baja, con sus persianas.
  for (const X of [-0.48, 0, 0.48]) {
    liso.frente(0xffc629, cuadro(X, 0, 0.34, 0.19), f);
    liso.frente(0x3a4f7a, cuadro(X, 0, 0.3, 0.16), f + 0.004);
  }
  // Los dos pisos del salón.
  for (const p of [1, 2]) {
    liso.caja(p === 1 ? 0xe5308f : 0xff7a1a, -a - 0.03, a + 0.03, p * PISO - 0.03, p * PISO + 0.03, -b, b + 0.04);
    const y = p * PISO + 0.08, vidrio = prendida ? (p === 1 ? 0xffe08a : 0xff9fd0) : 0x5fa8d8;
    for (const X of [-0.46, 0, 0.46]) {
      liso.frente(0xfff2d8, cuadro(X, y, y + 0.2, 0.19), f);
      liso.frente(0xfff2d8, cuadro(X, y + 0.2, y + 0.29, 0.12), f);
      vivo.frente(vidrio, cuadro(X, y + 0.025, y + 0.18, 0.16), f + 0.004);
      vivo.frente(vidrio, cuadro(X, y + 0.18, y + 0.265, 0.095), f + 0.004);
    }
    for (const X of [-0.23, 0.23]) {
      rombo(0xffc629, X, y + 0.13, 0.05, 0.14, f + 0.002);
      rombo(0xe5308f, X, y + 0.13, 0.028, 0.08, f + 0.006);
    }
  }
  liso.caja(0xffc629, -a - 0.04, a + 0.04, H - 0.02, H + 0.05, -b, b + 0.05);
  // El chalet de arriba.
  liso.caja(0xff7a1a, -0.42, 0.42, H, H + 0.26, -b, b - 0.12);
  liso.frente(0xff7a1a, [[-0.42, H + 0.26], [0.42, H + 0.26], [0, H + 0.5]], b - 0.12);
  liso.frente(0xfff2d8, cuadro(0, H + 0.07, H + 0.21, 0.12), b - 0.112);
  vivo.frente(prendida ? 0xffe08a : 0x5fa8d8, cuadro(0, H + 0.085, H + 0.195, 0.1), b - 0.106);
  liso.cara(0xd8263f, [0.5, 0.85, 0.1], [[0.48, H + 0.225, b - 0.06], [0.48, H + 0.225, -b], [0, H + 0.52, -b], [0, H + 0.52, b - 0.06]]);
  liso.cara(0xd8263f, [-0.5, 0.85, 0.1], [[-0.48, H + 0.225, -b], [-0.48, H + 0.225, b - 0.06], [0, H + 0.52, b - 0.06], [0, H + 0.52, -b]]);
}

/** El muro de la cancha, pintado por el barrio con las rayas y los rombos de un aguayo. */
export function muro(o: Obra, x0: number, x1: number, z: number): void {
  const MORADO = 0x5b2f8e, franjas: readonly P2[] = [[0.05, 0xe5308f], [0.035, 0xff7a1a], [0.012, 0xfff2d8], [0.11, MORADO], [0.012, 0xfff2d8], [0.035, 0xffc629], [0.05, 0x0fa58f]];
  o.en(0, 0, z);
  let y = 0;
  franjas.forEach(([h, c], i) => {
    o.caja(c, x0, x1, y, y + h, -0.05, 0, i === franjas.length - 1 ? 0xd9cdb8 : c);
    y += h;
  });
  const yM = 0.152, n = Math.round((x1 - x0) / 0.17);
  for (let k = 0; k < n; k++) {
    const X = x0 + ((x1 - x0) * (k + 0.5)) / n;
    ([[0.078, 0.05, AGUAYO[(k * 2) % 4]], [0.042, 0.027, 0xfff2d8], [0.018, 0.012, MORADO]] as [number, number, number][])
      .forEach(([rx, ry, c], j) => o.frente(c, [[X - rx, yM], [X, yM - ry], [X + rx, yM], [X, yM + ry]], 0.003 * (j + 1)));
  }
}

/** El arco de la cancha: tres caños blancos con sus tirantes. */
export function arco(o: Obra, x: number, z: number, giro: number): void {
  const BLANCO = 0xf6f0e4;
  o.en(x, 0, z, giro);
  o.caja(BLANCO, -0.642, 0.642, 0.62, 0.664, -0.02, 0.024);
  for (const s of [-0.62, 0.62]) {
    o.caja(BLANCO, s - 0.022, s + 0.022, 0, 0.62, -0.02, 0.024);
    o.cara(0xd8cfc0, [0, 0.6, 0.8], [[s - 0.012, 0, -0.36], [s + 0.012, 0, -0.36], [s + 0.012, 0.64, -0.02], [s - 0.012, 0.64, -0.02]]);
  }
}

/** A qué altura está el foco de un poste. */
export const ALTO_POSTE = 1.42;
/** Dónde va cada poste a lo ancho, y a qué profundidad. */
export const POSTES = [-7.6, -3.55, 2.95, 7.4] as const;
export const FONDO_POSTES = -3.75;

/** Los postes, con el foco que mira a la cancha, y los cables que van de uno a otro. */
export function postes({ liso, luz }: Obras, prendida: boolean): void {
  const alto = ALTO_POSTE, foco = prendida ? luz : liso;
  for (const X of POSTES) {
    liso.en(X, 0, FONDO_POSTES);
    foco.en(X, 0, FONDO_POSTES);
    liso.caja(0x8a7666, -0.028, 0.028, 0, alto, -0.028, 0.028);
    liso.caja(0x6b5a50, -0.16, 0.16, alto - 0.14, alto - 0.11, -0.02, 0.02);
    liso.caja(0x5a5560, -0.018, 0.018, alto - 0.03, alto, 0, 0.3);
    liso.caja(0x46424e, -0.05, 0.05, alto - 0.045, alto + 0.012, 0.24, 0.4);
    foco.caja(prendida ? 0xfff0c0 : 0xf2ead8, -0.04, 0.04, alto - 0.07, alto - 0.045, 0.255, 0.385);
  }
  liso.en(0, 0, FONDO_POSTES);
  const T = 9;
  for (let k = 0; k < POSTES.length - 1; k++) for (const [dx, y] of [[-0.14, 0], [0.14, 0]] as const) {
    const a = (POSTES[k] as number) + dx, b = (POSTES[k + 1] as number) + dx, y0 = alto - 0.11 + y;
    const en = (q: number): P2 => [a + (b - a) * q, y0 - 0.68 * q * (1 - q)];
    for (let q = 0; q < T; q++) {
      const [xa, ya] = en(q / T), [xb, yb] = en((q + 1) / T);
      liso.frente(0x2c2432, [[xa, ya - 0.005], [xb, yb - 0.005], [xb, yb + 0.005], [xa, ya + 0.005]], 0);
    }
  }
}
