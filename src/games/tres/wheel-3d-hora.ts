import { Color } from "three";
import type { LuzEn, Punto } from "./wheel-3d-taller";

/**
 * Las dos horas de la kermés de la ruleta, cada una antes y después de la ola. De noche, la hora azul con las casas en silueta, y después
 * la ciudad encendida. De día, el minuto antes del sol, con la punta del nevado ya dorada, y después la mañana. Los colores de cada una
 * y la cuenta de la luz que le llega a cada vértice.
 */
export interface AOscuras {
  cielo: readonly (readonly [number, number])[];
  arriba: Punto;
  abajo: Punto;
  lejos: Punto;
  /** Lo lejano: hacia qué color se va y cuánto, más de un lado que del otro según la distancia. */
  silueta: number;
  cuanto: number;
  bruma: number;
  /** La punta del nevado, que siempre tiene la primera o la última luz. */
  punta: number;
}

export interface Hora {
  aOscuras: AOscuras;
  /** El cielo, de abajo hacia arriba: los grados sobre el horizonte y el color. */
  cielo: readonly (readonly [number, number])[];
  bruma: number;
  /** La luz pareja de arriba y la de abajo, y la que viene de lejos (la luna o el sol) con su dirección. */
  arriba: Punto;
  abajo: Punto;
  lejos: Punto;
  desde: Punto;
  /** La nieve al sol y a la sombra, y la roca. */
  nieve: readonly [number, number];
  roca: readonly [number, number];
  casas: readonly number[];
  techo: number;
  ladera: number;
  piso: number;
  madera: number;
  arbol: number;
}

export const HORAS: Record<"oscuro" | "claro", Hora> = {
  oscuro: {
    aOscuras: {
      cielo: [[-12, 0x141834], [0, 0x7488c4], [2.2, 0x5b70b4], [5.5, 0x3f539c], [10, 0x2b3a7e], [17, 0x1c265c], [32, 0x111840], [90, 0x090c26]],
      arriba: [0.1, 0.135, 0.33], abajo: [0.04, 0.05, 0.13], lejos: [0.07, 0.1, 0.23],
      silueta: 0x161a3e, cuanto: 0.86, bruma: 0x34437f, punta: 0xc8d2ff,
    },
    cielo: [[-12, 0x3a2a55], [0, 0xf0926a], [2.2, 0xd9698a], [5.5, 0x8d4a98], [10, 0x4b3388], [17, 0x272262], [32, 0x151540], [90, 0x0b0c28]],
    bruma: 0x8a5a94,
    arriba: [0.36, 0.34, 0.68], abajo: [0.24, 0.16, 0.26], lejos: [0.34, 0.36, 0.62], desde: [-0.5, 0.62, 0.6],
    nieve: [0xffd9dc, 0x7f6cb8], roca: [0x8a6392, 0x4b3a78],
    casas: [0x8a4a58, 0x7a4258, 0x93545a, 0x6d4468, 0xa06a68, 0x5c4a7c], techo: 0x5a4a80, ladera: 0x3c2a58,
    piso: 0x8f7f92, madera: 0xb9783f, arbol: 0x3f6a58,
  },
  claro: {
    aOscuras: {
      cielo: [[-12, 0x5a6690], [0, 0xffdcae], [1.6, 0xf9c9b4], [4.5, 0xc9b6d6], [9, 0x8fa3dc], [18, 0x5f7dc6], [90, 0x37549e]],
      arriba: [0.21, 0.28, 0.5], abajo: [0.11, 0.13, 0.25], lejos: [0.07, 0.09, 0.16],
      silueta: 0x4a5a92, cuanto: 0.66, bruma: 0x8d9cce, punta: 0xffc46a,
    },
    cielo: [[-12, 0xd9dccf], [0, 0xf4eeda], [2, 0xcfe8f2], [5, 0x9dd3f0], [10, 0x5fb0e6], [18, 0x3a8fd6], [90, 0x1c62b4]],
    bruma: 0xb4d3ea,
    arriba: [0.6, 0.68, 0.82], abajo: [0.42, 0.36, 0.3], lejos: [0.86, 0.76, 0.58], desde: [-0.62, 0.72, 0.52],
    nieve: [0xffffff, 0x8db0dd], roca: [0x8b8fa6, 0x64709a],
    casas: [0xc4683f, 0xb25a38, 0xd17a50, 0xb9613f, 0xe8c48e, 0x7fb5a6], techo: 0xa9b2bb, ladera: 0xa88058,
    piso: 0xd9c8b0, madera: 0xc98a4e, arbol: 0x5f9a58,
  },
};

export const mezcla = (a: number, b: number, k: number): number => new Color(a).lerp(new Color(b), k).getHex();

/** Una lámpara que alumbra de verdad: dónde está, de qué color y con qué fuerza, y hasta dónde llega. */
export interface Lampara {
  p: Punto;
  c: Punto;
  r: number;
}

/** La luz que queda con la ciudad apagada: la del cielo y nada más. */
export const luzAOscuras = (H: Hora): LuzEn => luzDeLaHora({ ...H, ...{ arriba: H.aOscuras.arriba, abajo: H.aOscuras.abajo, lejos: H.aOscuras.lejos } }, []);

/** La cuenta de la luz de una hora con sus lámparas: la pareja, la que viene de lejos y la de cada foco, que se pierde con la distancia. */
export function luzDeLaHora(H: Hora, lamparas: readonly Lampara[]): LuzEn {
  const cielo = new Color(...H.arriba), tierra = new Color(...H.abajo), l0 = Math.hypot(...H.desde);
  const [lx, ly, lz] = H.desde.map((v) => v / l0) as [number, number, number];
  // Nada se quema: lo muy alumbrado se aplana hacia el tope.
  const suave = (v: number): number => v / (1 + Math.max(0, v - 0.85) * 0.8);
  return (x, y, z, nx, ny, nz, sale) => {
    sale.copy(tierra).lerp(cielo, 0.5 + 0.5 * ny);
    const f = Math.max(0, nx * lx + ny * ly + nz * lz);
    sale.r += H.lejos[0] * f; sale.g += H.lejos[1] * f; sale.b += H.lejos[2] * f;
    for (const l of lamparas) {
      const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1;
      if (d > l.r * 4) continue;
      const k = ((0.22 + 0.78 * Math.max(0, (nx * dx + ny * dy + nz * dz) / d)) / (1 + d2 / (l.r * l.r))) * (1 - d / (l.r * 4));
      sale.r += l.c[0] * k; sale.g += l.c[1] * k; sale.b += l.c[2] * k;
    }
    return sale.setRGB(suave(sale.r), suave(sale.g), suave(sale.b));
  };
}
