import type { Graphics } from "pixi.js";

/**
 * Los dibujos de lo que le pasa a alguien: el del globo y el chico de la esquina de su cara en la fila. Todos con la línea del choclo: trazo de tinta
 * parejo y colores planos. Cada juego suma los suyos con una función por motivo, que dibuja en un alto `s` alrededor del cero.
 */
const TINTA = 0x171126;

/** Un choclo parado, con sus dos hojas. */
export function choclo(g: Graphics, s: number): void {
  g.ellipse(0, -0.06 * s, 0.2 * s, 0.42 * s).fill(0xffd977).stroke({ width: 0.05 * s, color: TINTA });
  for (const y of [-0.28, -0.12, 0.04]) for (const x of [-0.09, 0, 0.09]) g.circle(x * s, y * s, 0.036 * s).fill(0xe0a52e);
  for (const l of [-1, 1]) g.moveTo(0, 0.46 * s).quadraticCurveTo(l * 0.44 * s, 0.26 * s, l * 0.3 * s, -0.16 * s).quadraticCurveTo(l * 0.1 * s, 0.1 * s, 0, 0.46 * s).fill(0x5fae45).stroke({ width: 0.04 * s, color: TINTA });
}

/** La flor del toborochi, colgando de un hilo que se está cortando. */
export function hilo(g: Graphics, s: number): void {
  g.moveTo(-0.3 * s, -0.46 * s).lineTo(0.3 * s, -0.46 * s).stroke({ width: 0.09 * s, color: 0x7d6e58, cap: "round" });
  g.moveTo(0, -0.44 * s).quadraticCurveTo(0.07 * s, -0.34 * s, 0, -0.24 * s).moveTo(0, -0.17 * s).lineTo(0, -0.06 * s).stroke({ width: 0.045 * s, color: TINTA, cap: "round" });
  // Las hebras que ya se soltaron.
  for (const l of [-1, 1]) g.moveTo(0, -0.22 * s).lineTo(l * 0.1 * s, -0.27 * s).moveTo(0, -0.18 * s).lineTo(l * 0.09 * s, -0.12 * s).stroke({ width: 0.03 * s, color: TINTA, cap: "round" });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    g.circle(Math.cos(a) * 0.15 * s, 0.2 * s + Math.sin(a) * 0.15 * s, 0.13 * s).fill(0xff8fc0).stroke({ width: 0.035 * s, color: TINTA });
  }
  g.circle(0, 0.2 * s, 0.1 * s).fill(0xfff4d6).stroke({ width: 0.03 * s, color: TINTA });
}

/** Cada motivo, con su dibujo y la clave de su palabra dibujada en `src/i18n.ts`. */
export const MOTIVOS = {
  choclo: { dibujo: choclo, palabra: "vinNam" },
  hilo: { dibujo: hilo, palabra: "vinUy" },
} as const;
export type Motivo = keyof typeof MOTIVOS;
export const motivoDe = (cual: string): (typeof MOTIVOS)[Motivo] => MOTIVOS[cual as Motivo] ?? MOTIVOS.choclo;
