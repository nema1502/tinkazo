import { BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, LatheGeometry, SphereGeometry, Vector2 } from "three";
import { hash } from "./ids";
import { mezcla } from "./wheel-3d-hora";
import { entre, lugar, type Punto, type Taller } from "./wheel-3d-taller";

/**
 * Los puestos de la kermés de la ruleta: el de api morado con pastel, el de los premios (llamitas de peluche y algodón de azúcar) y los
 * de más atrás, con su toldo a rayas y su tela de aguayo adelante. Solo piezas: la luz la pone el taller.
 */
export interface Colores {
  magenta: number;
  naranja: number;
  teal: number;
  violeta: number;
  crema: number;
  madera: number;
  noche: boolean;
}

export interface Puesto {
  x: number;
  z: number;
  suelo: number;
  ancho: number;
  toldo: number;
  que: "api" | "premios" | "fondo";
}

/** Lo que el puesto deja para que otro lo dibuje: su foco, el vapor de la olla y lo que cuelga. */
export interface AlSalir {
  foco(p: Punto): void;
  humo(p: Punto): void;
  taza(p: Punto, r: number, color: number): void;
}

/** Una tela de aguayo que mira al frente: franjas a lo ancho, con una guarda de rombos en el medio. */
export function telaDeAguayo(t: Taller, c: Colores, x0: number, x1: number, y0: number, y1: number, z: number): void {
  const TINTA = 0x2a1a3c;
  const FRANJAS: readonly (readonly [number, number])[] = [[c.magenta, 3], [c.crema, 0.6], [c.teal, 1.6], [TINTA, 0.6], [c.naranja, 2], [TINTA, 4.4], [c.naranja, 2], [TINTA, 0.6], [c.violeta, 1.6], [c.crema, 0.6], [c.magenta, 3]];
  const total = FRANJAS.reduce((a, [, k]) => a + k, 0), alto = y1 - y0;
  let y = y0;
  for (const [color, k] of FRANJAS) {
    const h = (alto * k) / total;
    t.cuadro([x0, y, z], [x1, y, z], [x1, y + h, z], [x0, y + h, z], color);
    if (k > 4) {
      const n = Math.max(2, Math.min(26, Math.round((x1 - x0) / (h * 1.15)))), w = (x1 - x0) / n;
      for (let i = 0; i < n; i++) {
        const cx = x0 + (i + 0.5) * w, cy = y + h / 2, r = Math.min(w, h) * 0.42;
        const rombo = (q: number, zz: number, color: number): void => void t.cuadro([cx - q, cy, zz], [cx, cy - q, zz], [cx + q, cy, zz], [cx, cy + q, zz], color);
        rombo(r, z + 0.004, i % 2 ? 0xffb03a : 0x35d0bd);
        rombo(r * 0.5, z + 0.008, i % 2 ? c.magenta : c.crema);
      }
    }
    y += h;
  }
}

/** Una llama de peluche de alto `k`, sentada y mirando al frente. */
function peluche(t: Taller, c: Colores, x: number, y: number, z: number, k: number, color: number): void {
  const bola = (dx: number, dy: number, dz: number, rx: number, ry: number, rz: number, tono = color): void =>
    void t.pieza(new SphereGeometry(1, 6, 4), tono, { en: lugar(x + dx * k, y + dy * k, z + dz * k, 0, 0, 0, rx * k, ry * k, rz * k), suave: true });
  bola(0, 0.27, 0, 0.3, 0.27, 0.26);
  bola(0, 0.62, 0.05, 0.15, 0.3, 0.14);
  bola(0, 0.9, 0.09, 0.19, 0.15, 0.17);
  bola(0, 0.86, 0.24, 0.09, 0.07, 0.07, 0xffe9d2);
  bola(0, 0.46, 0.08, 0.2, 0.06, 0.18, color === c.magenta ? c.teal : c.magenta);
  for (const s of [-1, 1]) {
    t.pieza(new ConeGeometry(0.055 * k, 0.2 * k, 5), color, { en: lugar(x + s * 0.12 * k, y + 1.09 * k, z + 0.06 * k, 0, 0, -s * 0.2) });
    bola(s * 0.16, 0.08, 0.2, 0.1, 0.09, 0.13);
    bola(s * 0.085, 0.94, 0.235, 0.03, 0.035, 0.02, 0x191919);
  }
}

export function armarPuesto(liso: Taller, tabla: Taller, c: Colores, { x, z, suelo, ancho, toldo, que }: Puesto, sale: AlSalir): void {
  const m = ancho / 2, hondo = 1.05, alto = 0.78, techo = 2.15;
  const caja = (t: Taller, w: number, h: number, d: number, px: number, py: number, pz: number, color: number): void => void t.pieza(new BoxGeometry(w, h, d), color, { en: lugar(px, py, pz) });
  // El mostrador, la pared de atrás y los cuatro palos.
  caja(tabla, ancho, 0.07, hondo * 0.55, x, suelo + alto, z + hondo * 0.32, c.madera);
  caja(tabla, ancho - 0.06, alto - 0.04, 0.06, x, suelo + (alto - 0.04) / 2, z + hondo * 0.5, mezcla(c.madera, 0x3a1c10, 0.25));
  for (const dx of [-1, 1]) for (const dz of [0.52, -0.48]) {
    const h = techo + (dz > 0 ? -0.12 : 0.12);
    caja(tabla, 0.07, h, 0.07, x + dx * (m - 0.03), suelo + h / 2, z + dz * hondo, c.madera);
  }
  caja(liso, ancho, techo * 0.95, 0.04, x, suelo + techo * 0.475, z - hondo * 0.5, mezcla(toldo, 0x2a1838, c.noche ? 0.45 : 0.2));
  // El toldo a rayas, con las ondas que cuelgan adelante.
  const N = Math.max(6, Math.round(ancho / 0.26)), w = (ancho + 0.36) / N, za = z + hondo * 0.86, zb = z - hondo * 0.6, ya = suelo + techo - 0.2, yb = suelo + techo + 0.34;
  for (let i = 0; i < N; i++) {
    const a = x - (ancho + 0.36) / 2 + i * w, color = i % 2 ? c.crema : toldo;
    liso.cuadro([a, ya, za], [a + w, ya, za], [a + w, yb, zb], [a, yb, zb], color, false, [0, 0.9, 0.45]);
    liso.cuadro([a, ya - 0.12, za + 0.01], [a + w, ya - 0.12, za + 0.01], [a + w, ya, za], [a, ya, za], color, false, [0, 0.2, 1]);
    liso.pieza(new CircleGeometry(w / 2, 8, Math.PI, Math.PI), color, { en: lugar(a + w / 2, ya - 0.12, za + 0.01) });
  }
  sale.foco([x, suelo + techo - 0.3, z + 0.32]);
  if (que === "fondo") {
    for (let i = 0; i < 4; i++) {
      const h = 0.18 + 0.12 * hash(i, 501);
      caja(liso, 0.2, h, 0.2, x - m * 0.7 + i * m * 0.46, suelo + alto + 0.035 + h / 2, z + 0.3, [c.teal, c.violeta, c.magenta, c.naranja][i] ?? c.teal);
    }
    return;
  }
  telaDeAguayo(liso, c, x - m + 0.05, x + m - 0.05, suelo + 0.06, suelo + alto - 0.06, z + hondo * 0.5 + 0.036);
  const y = suelo + alto + 0.035, zz = z + hondo * 0.34;
  if (que === "api") {
    mesaDeApi(liso, c, x, y, zz, m, sale);
    // La repisa de atrás, con los vasos servidos y los pasteles recién fritos, y las tazas colgadas debajo.
    const yr = suelo + alto + 0.62, zr = z - hondo * 0.3;
    caja(tabla, ancho - 0.16, 0.05, 0.28, x, yr, zr, c.madera);
    for (let i = 0; i < 9; i++) {
      const px = x - m * 0.84 + i * m * 0.21;
      if (i % 3 === 2) pastel(liso, px, yr + 0.085, zr, i);
      else vaso(liso, px, yr + 0.025, zr, 1.25);
    }
    for (let i = 0; i < 7; i++) sale.taza([x - m * 0.78 + i * m * 0.26, yr - 0.13, zr + 0.08], 0.062, [c.teal, c.naranja, c.crema][i % 3] ?? c.teal);
  } else {
    // Dos repisas de llamitas, y algodón de azúcar en sus palitos.
    for (const [f, ry] of [[0, 0.36], [1, 0.86]] as const) {
      caja(tabla, ancho - 0.16, 0.05, 0.26, x, suelo + alto + ry - 0.12, z - hondo * 0.3, c.madera);
      const k = Math.max(4, Math.floor(ancho / 0.38));
      for (let i = 0; i < k; i++) peluche(liso, c, x - m + (i + 0.5) * (ancho / k), suelo + alto + ry - 0.095, z - hondo * 0.28, 0.3, [0xfff2dc, c.magenta, 0x35d0bd, 0xffb03a, 0xb79bff][(i + f * 2) % 5] ?? c.crema);
    }
    for (let i = 0; i < 4; i++) {
      const ax = x - m * 0.72 + i * m * 0.48, color = i % 2 ? 0xffb3da : 0xa8e4ff;
      liso.pieza(new CylinderGeometry(0.5, 0.5, 1, 6), c.crema, { en: entre([ax, y, zz + 0.05], [ax, y + 0.26, zz + 0.05], 0.022), suave: true });
      for (const [dx, dy, r] of [[0, 0.34, 0.115], [-0.07, 0.29, 0.08], [0.07, 0.3, 0.085], [0.015, 0.43, 0.075]] as const) liso.pieza(new IcosahedronGeometry(r, 1), color, { en: lugar(ax + dx, y + dy, zz + 0.05), suave: true });
    }
  }
}

/** La olla de api morado con su cucharón, los vasos servidos, y los pasteles inflados en su fuente. */
function mesaDeApi(t: Taller, c: Colores, x: number, y: number, z: number, m: number, sale: AlSalir): void {
  const olla = [[0, 0], [0.2, 0], [0.235, 0.05], [0.235, 0.27], [0.255, 0.29], [0.225, 0.3], [0.21, 0.26], [0, 0.25]].map(([r, h]) => new Vector2(r, h));
  const xo = x - m * 0.56, xf = x + m * 0.66;
  t.pieza(new LatheGeometry(olla, 16), 0xb9c2cc, { en: lugar(xo, y, z), suave: true });
  t.pieza(new CircleGeometry(0.212, 16), 0x7a2380, { en: lugar(xo, y + 0.264, z, -Math.PI / 2) });
  t.pieza(new CylinderGeometry(0.5, 0.5, 1, 6), 0xc9a26a, { en: entre([xo + 0.06, y + 0.24, z], [xo + 0.2, y + 0.52, z + 0.05], 0.022), suave: true });
  sale.humo([xo, y + 0.36, z]);
  for (let i = 0; i < 4; i++) vaso(t, x - m * 0.12 + i * 0.15, y, z + 0.12 - (i % 2) * 0.14, 1);
  t.pieza(new CylinderGeometry(0.27, 0.2, 0.04, 14), 0xf1f1ec, { en: lugar(xf, y + 0.02, z), suave: true });
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047, arriba = i === 5;
    pastel(t, xf + (arriba ? 0 : Math.cos(a) * 0.14), y + (arriba ? 0.185 : 0.085), z + (arriba ? 0 : Math.sin(a) * 0.11), a);
  }
}

/** Un pastel de queso, inflado y dorado. */
const pastel = (t: Taller, x: number, y: number, z: number, giro: number): void =>
  void t.pieza(new SphereGeometry(0.115, 10, 6), (px) => (px > 0.05 ? 0xf0b252 : 0xe39a3c), { en: lugar(x, y, z, 0, giro, 0, 1, 0.52, 0.78), suave: true });

/** Un vaso de api morado, con su borde claro. */
function vaso(t: Taller, x: number, y: number, z: number, k: number): void {
  t.pieza(new CylinderGeometry(0.052 * k, 0.04 * k, 0.15 * k, 10, 1), 0x85288c, { en: lugar(x, y + 0.075 * k, z), suave: true });
  t.pieza(new CylinderGeometry(0.054 * k, 0.052 * k, 0.022 * k, 10, 1), 0xf3e9ff, { en: lugar(x, y + 0.158 * k, z), suave: true });
}
