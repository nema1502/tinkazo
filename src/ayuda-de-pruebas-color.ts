/**
 * Para las pruebas que miran colores: cuánto se separan dos para el ojo, cuánto contrastan y cómo los ve quien no distingue el rojo del
 * verde. Los colores van como números, `0xffcc22`.
 */

/** `#ffcc22` como número. */
export const numero = (hexa = ""): number => parseInt(hexa.slice(1), 16);

const canales = (c: number): [number, number, number] => [c >> 16, (c >> 8) & 255, c & 255].map((v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}) as [number, number, number];
export const luz = (c: number): number => canales(c).reduce((s, v, i) => s + v * ([0.2126, 0.7152, 0.0722][i] as number), 0);
/** El contraste entre dos colores, como lo mide la guía de accesibilidad. */
export const contraste = (a: number, b: number): number => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);

/** Cuánto se diferencian dos colores para el ojo (CIEDE2000): menos de 2 no se nota, y desde 10 se nota de un vistazo. */
export function distancia(a: number, b: number): number {
  const lab = (c: number): [number, number, number] => {
    const [r, g, z] = canales(c), f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const X = f((0.4124 * r + 0.3576 * g + 0.1805 * z) / 0.95047), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * z), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * z) / 1.08883);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
  };
  const G = Math.PI / 180, [L1, a1, b1] = lab(a), [L2, a2, b2] = lab(b), medio = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const sube = 1 + 0.5 * (1 - Math.sqrt(medio ** 7 / (medio ** 7 + 25 ** 7))), A1 = a1 * sube, A2 = a2 * sube, C1 = Math.hypot(A1, b1), C2 = Math.hypot(A2, b2);
  const h1 = (Math.atan2(b1, A1) / G + 360) % 360, h2 = (Math.atan2(b2, A2) / G + 360) % 360, dh = ((h2 - h1 + 540) % 360) - 180, dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * G);
  const L = (L1 + L2) / 2, C = (C1 + C2) / 2, h = (h1 + h2) / 2 + (Math.abs(h1 - h2) > 180 ? 180 : 0);
  const T = 1 - 0.17 * Math.cos((h - 30) * G) + 0.24 * Math.cos(2 * h * G) + 0.32 * Math.cos((3 * h + 6) * G) - 0.2 * Math.cos((4 * h - 63) * G);
  const l = (L2 - L1) / (1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2)), c = (C2 - C1) / (1 + 0.045 * C), k = dH / (1 + 0.015 * C * T);
  const gira = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * G);
  return Math.sqrt(l * l + c * c + k * k + gira * c * k);
}

/** La luz que ven los que no tienen los conos del rojo (`protan`) o del verde (`deutan`), según Machado, Oliveira y Fernandes (2009). */
const VEN = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
} as const;

/** Un color, como lo ve alguien que no distingue bien el rojo del verde. */
export function comoLoVe(quien: keyof typeof VEN, c: number): number {
  const luces = canales(c);
  return VEN[quien].reduce((n, fila) => {
    const v = Math.max(0, Math.min(1, fila.reduce((s, m, i) => s + m * (luces[i] as number), 0)));
    return n * 256 + Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  }, 0);
}
