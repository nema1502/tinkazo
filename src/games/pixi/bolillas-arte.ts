import type { Datos } from "./bolillas-plan";

/**
 * Bolillas: los colores de cada vidrio y su dibujo plano, puro. Los usan el 3D, el dibujo plano y el mundo sin WebGL, así la bolilla de
 * alguien es siempre la misma.
 */

/** Cómo se ve el vidrio de una bolilla: el color de fondo, las dos llamas de adentro y el borde. */
export interface ArteCanica {
  base: number;
  llama: number;
  llama2: number;
  oscuro: number;
}

/**
 * Los doce vidrios, todos distintos. Cada uno, con las dos llamas que remolinan adentro, de su misma familia: así la luz que deja en la
 * tierra es de su color. Ninguno es dorado, que es de quien gana.
 */
const VIDRIOS: readonly (readonly [base: number, llama: number, llama2: number])[] = [
  [0xe93d9c, 0xffa3d4, 0x7d3fd6], // fucsia
  [0x00a896, 0x86f0de, 0x1f74d0], // turquesa
  [0xc3d92b, 0xf1ffa0, 0x2fae5a], // limón
  [0x2f6fe0, 0x93ccff, 0x5b3fd0], // azul
  [0xff7a1a, 0xffc291, 0xe0342f], // naranja
  [0x7a4fe0, 0xcbb4ff, 0xe93d9c], // violeta
  [0x3fae3a, 0xb8f08e, 0x00a08e], // verde
  [0xe0342f, 0xff9c8c, 0xff7a1a], // rojo
  [0x35c4e0, 0xc9f5ff, 0x2f7fe0], // celeste
  [0xf48fc0, 0xffdcec, 0xe0479c], // rosa
  [0xa9713c, 0xf2cba2, 0xd9572f], // miel
  [0xd3dcea, 0xffffff, 0x8fa8d0], // blanco
];

/** Vuelve un color hacia el negro. */
const oscurece = (c: number, f: number): number => {
  const r = (c >> 16) & 0xff, g = (c >> 8) & 0xff, b = c & 0xff;
  return (((r * (1 - f)) | 0) << 16) | (((g * (1 - f)) | 0) << 8) | ((b * (1 - f)) | 0);
};

/** Los colores de uno de los doce vidrios. */
export function coloresCanica(cual: number): ArteCanica {
  const [base, llama, llama2] = VIDRIOS[cual % VIDRIOS.length] as (typeof VIDRIOS)[number];
  return { base, llama, llama2, oscuro: oscurece(base, 0.42) };
}

/** Cuál de los doce vidrios es el de una persona. Los doce que tiran de a uno van con uno distinto cada uno. */
export function vidrioDePersona(d: Pick<Datos, "finalistas">, persona: number): number {
  const cual = d.finalistas.indexOf(persona);
  return cual >= 0 ? cual : (persona * 5 + 2) % VIDRIOS.length;
}

/** El color de la bolilla de cada persona, para donde no hay vidrio: el mundo sin WebGL. El mismo del 3D. */
export const pintaDe = (d: Pick<Datos, "finalistas">) => (persona: number): string => `#${coloresCanica(vidrioDePersona(d, persona)).base.toString(16).padStart(6, "0")}`;

/** Lo mínimo que hace falta para dibujar una bolilla: el `Graphics` de PixiJS o el doble que anota los trazos en la prueba. */
export interface Pincel {
  circle(x: number, y: number, r: number): void;
  fill(estilo: unknown): void;
  stroke(estilo: unknown): void;
}

/** Una bolilla de vidrio de radio `r`, plana y centrada en (0, 0): el cuerpo, las dos llamas, el brillo y el contorno, que va por adentro. */
export function dibujarCanica(pincel: Pincel, r: number, arte: ArteCanica, tinta: number): void {
  pincel.circle(0, 0, r);
  pincel.fill(arte.base);
  pincel.circle(0, 0, r * 0.78);
  pincel.stroke({ width: Math.max(1, r * 0.2), color: arte.oscuro, alpha: 0.35 });
  // Manchas rellenas y no arcos: en algunas placas el arco se dibujaba como un rayo que cruzaba la pantalla.
  pincel.circle(0.02 * r, 0.28 * r, r * 0.31);
  pincel.fill({ color: arte.llama, alpha: 0.7 });
  pincel.circle(-0.1 * r, -0.12 * r, r * 0.17);
  pincel.fill({ color: arte.llama2, alpha: 0.6 });
  pincel.circle(-0.3 * r, -0.35 * r, r * 0.28);
  pincel.fill({ color: 0xffffff, alpha: 0.5 });
  pincel.circle(0, 0, r * 0.9);
  pincel.stroke({ width: Math.max(1, r * 0.2), color: tinta });
}
