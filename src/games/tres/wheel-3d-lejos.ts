import { Color } from "three";
import { hash } from "./ids";
import type { Hora } from "./wheel-3d-hora";
import { Taller, type Punto } from "./wheel-3d-taller";
import type { Plano } from "./wheel-3d-plano";

/**
 * Lo que se ve lejos desde la kermés: las laderas de La Paz, llenas de casas hasta el borde de El Alto, y el Illimani con sus cumbres
 * nevadas. Va en grados sobre el horizonte y no en metros: así cae en el mismo lugar del cielo en cualquier pantalla. Con su propia luz
 * y su bruma ya puestas en cada vértice.
 */

const GRAD = Math.PI / 180;
const c01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Cómo queda un color de lejos con la ciudad a oscuras: en silueta, con la bruma de esa hora. `u`, de 0 (cerca) a 1 (arriba de todo). */
const silueta = (H: Hora): ((c: Color, u: number) => Color) => {
  const s = new Color(H.aOscuras.silueta), b = new Color(H.aOscuras.bruma), sale = new Color();
  return (c, u) => sale.copy(c).multiplyScalar(0.3).lerp(s, H.aOscuras.cuanto).lerp(b, 0.05 + 0.32 * u);
};

export interface Lejania {
  /** Hasta cuántos grados a cada lado hay algo dibujado. */
  semi: number;
  /** Dónde están el nevado y la luna (o el sol), en grados a la derecha del medio, y cuánto sube todo en una pantalla parada. */
  nevado: number;
  luna: number;
  sube: number;
  /** El punto a `az` grados del medio, `el` sobre el horizonte y `dist` de la cámara. */
  en(az: number, el: number, dist: number): Punto;
}

export function alLejos(p: Plano): Lejania {
  return {
    semi: Math.atan(Math.tan(18 * GRAD) * p.aspecto) / GRAD + (p.alta ? 5 : 8),
    nevado: p.alta ? 2.2 * p.lado : p.lado > 0 ? 17.5 : -14,
    luna: p.alta ? -5.1 * p.lado : p.lado > 0 ? -18 : -24.5,
    sube: p.alta ? 1.3 : 0,
    en: (az, el, dist) => [p.miraX + dist * Math.tan(az * GRAD), p.ojoY + (dist / Math.cos(az * GRAD)) * Math.tan(el * GRAD), p.dist - dist],
  };
}

export function armarLoLejano(p: Plano, H: Hora, noche: boolean): { ladera: Taller; luces: { p: Punto; r: number; color: number }[] } {
  const VELO = noche ? 0.46 : 0.3;
  const t = new Taller((_x, _y, _z, _nx, _ny, _nz, s) => s.setScalar(1)), { semi, nevado, sube, en } = alLejos(p), bruma = new Color(H.bruma);
  const CERCA = p.dist + 15, HONDO = 46;
  /** Hasta dónde sube la ladera: el borde de El Alto, con la quebrada por donde asoma el nevado. */
  const borde = (az: number): number => {
    const d = (az - nevado) / (p.alta ? 7 : 11);
    // La Paz es una olla: a los costados las laderas suben más.
    return sube + 5.1 + (p.alta ? 1.6 : 4) * Math.pow(Math.abs(az) / semi, 1.6) + 1.1 * Math.sin(az * 0.13 + 1) + 0.5 * Math.sin(az * 0.41) + 0.22 * Math.sin(az * 1.3) - 2.5 * Math.exp(-d * d);
  };
  const el0 = Math.atan((p.piso - p.ojoY) / CERCA) / GRAD;
  const enLadera = (az: number, u: number): Punto => en(az, el0 + (borde(az) - el0) * Math.pow(u, 0.86), CERCA + HONDO * u);

  /* la tierra de la ladera */
  const NA = 36, NU = 7, c = new Color(), aOscuras = silueta(H);
  for (let i = 0; i < NA; i++) for (let j = 0; j < NU; j++) {
    const a0 = -semi + (2 * semi * i) / NA, a1 = a0 + (2 * semi) / NA, u0 = j / NU, u1 = (j + 1) / NU;
    c.setHex(H.ladera).multiplyScalar(0.82 + 0.3 * hash(i, 520 + j)).lerp(bruma, 0.12 + 0.5 * u1);
    t.crudo(enLadera(a0, u0), enLadera(a1, u0), enLadera(a1, u1), enLadera(a0, u1), c, aOscuras(c, u1));
  }

  /* las casas */
  const luces: { p: Punto; r: number; color: number }[] = [];
  const FILAS = 15, lado = new Color(), techo = new Color(), vidrio = new Color(), vidrioApagado = new Color(H.aOscuras.silueta).multiplyScalar(0.7);
  for (let f = 0; f < FILAS; f++) {
    const u = (f + 0.35) / FILAS, w = 0.92 + 0.62 * u, paso = (w / (CERCA + HONDO * u) / GRAD) * 1.06, n = Math.ceil((2 * semi) / paso);
    for (let i = 0; i < n; i++) {
      const s = f * 137 + i, az = -semi + (i + 0.5 + 0.5 * (hash(s, 531) - 0.5)) * paso, [x, y, z] = enLadera(az, c01(u + 0.03 * (hash(s, 532) - 0.5)));
      if (hash(s, 533) < 0.06) {
        // Un árbol entre las casas.
        c.setHex(H.arbol).lerp(bruma, 0.2 + 0.5 * u);
        t.crudo([x - w * 0.3, y, z], [x + w * 0.3, y, z], [x + w * 0.1, y + w * 1.1, z], [x - w * 0.1, y + w * 1.1, z], c, aOscuras(c, u));
        continue;
      }
      const a = w * (0.36 + 0.2 * hash(s, 534)), h = w * (0.5 + 0.55 * hash(s, 535)), prof = w * 0.4, abajo = y - 0.4 * w, d = az > 0 ? -1 : 1;
      c.setHex(H.casas[Math.floor(hash(s, 536) * H.casas.length)] ?? 0xc9774f).multiplyScalar(0.86 + 0.28 * hash(s, 537));
      lado.copy(c).multiplyScalar(noche ? 0.62 : 0.7).lerp(bruma, 0.1 + VELO * u);
      c.lerp(bruma, 0.06 + VELO * u);
      techo.setHex(H.techo).lerp(bruma, 0.1 + VELO * u);
      t.crudo([x - a, abajo, z], [x + a, abajo, z], [x + a, y + h, z], [x - a, y + h, z], c, aOscuras(c, u));
      t.crudo([x - a, y + h, z], [x + a, y + h, z], [x + a - d * 0.05, y + h + prof * 0.22, z - prof], [x - a - d * 0.05, y + h + prof * 0.22, z - prof], techo, aOscuras(techo, u));
      t.crudo([x + d * a, abajo, z], [x + d * a, abajo, z - prof], [x + d * a, y + h, z - prof], [x + d * a, y + h, z], lado, aOscuras(lado, u));
      // Las ventanas: de noche, casi todas prendidas.
      const pisos = h > w * 0.75 ? 2 : 1;
      for (let k = 0; k < pisos * 2; k++) {
        const prendida = noche && hash(s * 4 + k, 538) > 0.3, vx = x + (k % 2 ? 0.42 : -0.42) * a, vy = y + h * (pisos === 2 ? (k < 2 ? 0.2 : 0.62) : 0.4), r = w * 0.085;
        vidrio.setHex(prendida ? (hash(s * 4 + k, 539) > 0.22 ? 0xffca78 : 0xfff0cf) : noche ? 0x2f2450 : 0x4c5a70).lerp(bruma, prendida ? 0.12 * u : 0.4 * u);
        t.crudo([vx - r, vy, z + 0.02], [vx + r, vy, z + 0.02], [vx + r, vy + r * 2.1, z + 0.02], [vx - r, vy + r * 2.1, z + 0.02], vidrio, prendida ? vidrioApagado : aOscuras(vidrio, u));
      }
      if (noche && hash(s, 540) > 0.62) luces.push({ p: [x + a * 0.9, y + h * 0.4, z + 0.1], r: w * (0.42 + 0.3 * hash(s, 541)), color: hash(s, 542) > 0.25 ? 0xffb25a : 0xffe6c0 });
    }
  }

  nevadoIllimani(t, p, H, bruma);
  return { ladera: t, luces };
}

/** Las cumbres del Illimani, de izquierda a derecha: dónde está cada una en su ancho, su altura y lo abierta que es. La del sur es la más alta. */
const CUMBRES = [[-0.56, 0.8, 0.34], [-0.33, 0.7, 0.2], [-0.05, 0.88, 0.3], [0.2, 0.74, 0.2], [0.42, 1, 0.36], [0.68, 0.6, 0.3]] as const;

function nevadoIllimani(t: Taller, p: Plano, H: Hora, bruma: Color): void {
  const { nevado, sube, en } = alLejos(p), DIST = 118, ancho = DIST * Math.tan((p.alta ? 9.5 : 15) * GRAD), alto = DIST * Math.tan((p.alta ? 7.2 : 8.6) * GRAD), NX = 64, NY = 15;
  const [ox, , oz] = en(nevado, 0, DIST), oy = p.ojoY + DIST * Math.tan((sube + 1.6) * GRAD);
  const cresta = (u: number): number => {
    let y = 0;
    for (const [cu, h, w] of CUMBRES) y = Math.max(y, h * Math.max(0, 1 - Math.pow(Math.abs(u - cu) / (w * 1.75), 1.12)));
    return Math.max(0.02, y + 0.028 * Math.sin(u * 47) + 0.02 * Math.sin(u * 91 + 1)) * Math.min(1, (1 - Math.abs(u)) * 4);
  };
  const puntos: Punto[][] = Array.from({ length: NY + 1 }, (_, j) => Array.from({ length: NX + 1 }, (_, i): Punto => {
    const u = -1 + (2 * i) / NX, k = j / NY, brusco = hash(i * 31 + j, 561) - 0.5;
    // Los contrafuertes bajan de cada cumbre y se abren: dan las caras con sol y las que quedan a la sombra.
    const filo = Math.abs(((((u * 7.5 + 0.7 * Math.sin(k * 3 + u * 5)) % 1) + 1) % 1) - 0.5) * 2;
    const y = cresta(u) * Math.pow(1 - k, 0.92) * (1 + 0.07 * brusco * Math.min(1, k * 4) * (1 - k));
    return [ox + (u + 0.012 * brusco * k) * ancho, oy + y * alto, oz + k * alto * 1.1 + (filo * 0.32 + brusco * 0.14) * Math.min(1, k * 3) * alto * 0.62];
  }));
  const [n1, n2, r1, r2] = [...H.nieve, ...H.roca].map((q) => new Color(q)) as [Color, Color, Color, Color], c = new Color(), roca = new Color(), aOscuras = silueta(H), punta = new Color(H.aOscuras.punta), sinLuz = new Color();
  const cara = (a: Punto, b: Punto, d: Punto): void => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz) || 1;
    const f = c01(0.5 + 0.95 * ((-0.72 * nx + 0.42 * ny + 0.55 * nz) / l - 0.38));
    const y = ((a[1] + b[1] + d[1]) / 3 - oy) / alto, ruido = 0.16 * (hash(Math.round(a[0] * 7), Math.round(a[1] * 11)) - 0.5);
    c.copy(n2).lerp(n1, f);
    c.lerp(roca.copy(r2).lerp(r1, f), 1 - c01((y + ruido - 0.27) * 9 + (ny / l - 0.35) * 2.2)).lerp(bruma, c01(0.72 - y * 1.7) * 0.92 + 0.05);
    // A oscuras queda azul, menos la punta: ahí está la única luz.
    sinLuz.copy(aOscuras(c, 0.9)).lerp(punta, c01((y - 0.42) * 2.6) * (0.35 + 0.65 * f));
    t.triangulo(a, b, d, c, sinLuz);
  };
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const [a, b, d, e] = [puntos[j]?.[i], puntos[j]?.[i + 1], puntos[j + 1]?.[i], puntos[j + 1]?.[i + 1]] as [Punto, Punto, Punto, Punto];
    if ((i + j) % 2) {
      cara(d, b, a);
      cara(d, e, b);
    } else {
      cara(d, e, a);
      cara(e, b, a);
    }
  }
}
