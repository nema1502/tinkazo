/**
 * La luz de la carrera: de qué color es el cielo, el piso y los cerros según el tema de la página, para el 2D
 * (`carrera.ts`) y para el 3D (`carrera-3d.ts`). Puro, sin DOM ni three.js, para probarlo en Node.
 *
 * - **Claro: las ocho de la mañana en el altiplano.** Cielo celeste claro, sol bajo a la izquierda, sombras largas, paja dorada, camino de tierra y,
 *   en el 3D, el Illimani nevado al fondo y las gradas de adobe.
 * - **Oscuro: el atardecer** (cielo `#1d2248` a naranja, sol bajo). En el 3D el sol se pone detrás de quien mira y enciende
 *   la nieve del Illimani.
 *
 * El tema solo cambia colores y luces. Las llamas, los obstáculos, el reloj y el orden de llegada salen del plan
 * (`carrera-show.ts`), que no lee el tema: la misma ronda cuenta la misma carrera de día y de noche.
 *
 * El contraste de lo que se lee (las fichas de nombre, el cartel del ganador y la bandera de la meta) se mide en
 * `scripts/audit-lavado.mjs`, también con la pantalla lavada de un proyector pobre (`?lavado=1`): ver `docs/motores.md`.
 */

import type { Terreno } from "./carrera-tiempos";

export type TemaCarrera = "claro" | "oscuro";
export type ZonaDeSuelo = Terreno | "corral" | "recta";

export interface LuzCarrera {
  tema: TemaCarrera;
  /** El cielo del 2D, en franjas de arriba abajo. */
  franjas: readonly number[];
  /** La bruma del 3D, donde lo lejano se pierde. El cielo y la montaña tienen su paleta en `carrera-3d-telon.ts`, y el campo, en `carrera-3d-altiplano.ts`. */
  horizonte: number;
  /** El sol del 2D: color, opacidad, y dónde está en la pantalla (fracción del ancho y del alto). */
  sol: { color: number; alfa: number; x: number; y: number; halo: boolean };
  /** Los cerros: dos tonos que se alternan. Con `nieve`, las cumbres altas llevan un casquete blanco. */
  cerros: readonly [number, number];
  nieve: boolean;
  /** El suelo de cada tramo y el color con que se adorna (matas, piedras, banderitas). */
  terreno: Readonly<Record<ZonaDeSuelo, number>>;
  acento: Readonly<Record<ZonaDeSuelo, number>>;
  /** Los charcos de lodo del barro (manchas más oscuras que el piso). */
  charco: number;
  /** El agua de los charcos en el 3D: el cielo que se refleja. */
  agua: number;
  /** Las luces del 3D: la hemisférica (cielo, suelo, fuerza) y el sol (color, fuerza, de dónde cae respecto de lo que se mira). */
  hemi: { cielo: number; suelo: number; fuerza: number };
  luzSol: { color: number; fuerza: number; desde: readonly [number, number, number] };
  /** Las gradas del 3D: el adobe, de a dos tonos. */
  tribuna: readonly [number, number];
  /** Qué tan opacas son las fichas de nombre (tinta con letra crema) sobre el piso: de día el piso es claro y la ficha tiene que tapar más. */
  fichaAlfa: number;
  fichaEchadaAlfa: number;
}

const OSCURO: LuzCarrera = {
  tema: "oscuro",
  franjas: [0x1d2248, 0x2d2c5e, 0x4b3b6e, 0x7b4a73, 0xb06a6a, 0xe0956a],
  horizonte: 0xd98a64,
  sol: { color: 0xffe9a8, alfa: 0.9, x: 0.82, y: 0.2, halo: false },
  cerros: [0x3a3566, 0x2d2a52],
  nieve: false,
  terreno: { corral: 0x8a6a4a, cuesta: 0x6b8f3f, barro: 0x6a4a32, piedras: 0x7a7a84, viento: 0xb4c49a, recta: 0x94653f },
  acento: { corral: 0xd9b36b, cuesta: 0x2f9e44, barro: 0xa86f3f, piedras: 0xcfd2dc, viento: 0x7ad0e8, recta: 0xffc629 },
  charco: 0x3e2a1c,
  agua: 0x8c6482,
  // El sol se pone detrás de quien mira, bajo y a la izquierda: dora las caras de las llamas y estira las sombras.
  hemi: { cielo: 0xe2c6dc, suelo: 0xb88468, fuerza: 1.95 },
  luzSol: { color: 0xffc48c, fuerza: 3.3, desde: [-82, 52, 62] },
  tribuna: [0xa5664a, 0x8f5540],
  // Antes 0,62 y 0,78. Con la pantalla lavada de un proyector, la letra crema sobre la ficha al 62 % bajaba de 4,5 a 1 sobre
  // el piso claro del viento (3,3) y sobre el horizonte del cielo (3,6): con 0,82 la peor queda en 4,5.
  fichaAlfa: 0.82,
  fichaEchadaAlfa: 0.95,
};

/**
 * El día. El piso va en un tono medio (ni el blanco de las llamas claras ni el café de las oscuras se confunden con él) y
 * las fichas de nombre son más opacas: con la tinta al 62 % sobre un piso claro, la letra crema bajaba de 4,5 a 1 en
 * cuanto un proyector lavaba la imagen.
 */
const CLARO: LuzCarrera = {
  tema: "claro",
  franjas: [0x5aa6df, 0x78b8e6, 0x9ccbea, 0xbcdcee, 0xdcecef, 0xfff0d6],
  horizonte: 0xfff0d6,
  sol: { color: 0xfffbe6, alfa: 1, x: 0.17, y: 0.13, halo: true },
  cerros: [0x9db3cf, 0xb8a27a],
  nieve: true,
  terreno: { corral: 0xc9a56e, cuesta: 0xa3aa5c, barro: 0x946d4a, piedras: 0xaaa59b, viento: 0xd9c38f, recta: 0xb5804f },
  acento: { corral: 0xe3c88f, cuesta: 0x5f8a38, barro: 0x6e4a2e, piedras: 0x7a756c, viento: 0x00a896, recta: 0xffc629 },
  charco: 0x6e4d2e,
  agua: 0x8fb7c2,
  // Blanco cálido arriba y tierra abajo: con el celeste de la otra paleta el piso rojo viraba al rosa.
  hemi: { cielo: 0xf1f4f8, suelo: 0xdcc6a2, fuerza: 1.7 },
  luzSol: { color: 0xffe6b8, fuerza: 2.7, desde: [-86, 62, 58] },
  tribuna: [0xd2a27a, 0xbf8d66],
  fichaAlfa: 0.88,
  fichaEchadaAlfa: 0.95,
};

/** El rosado hondo de la ficha de quien se quedó de picnic. Más claro, lavado por un proyector, la letra crema no llega a 4,5 a 1. */
export const FICHA_ECHADA = 0x700f40;

export const LUCES: Readonly<Record<TemaCarrera, LuzCarrera>> = { claro: CLARO, oscuro: OSCURO };

/** La luz del tema de la página: `oscuro` si el escenario lo pide, `claro` si no. */
export const luzDe = (tema: TemaCarrera): LuzCarrera => LUCES[tema];

/**
 * El filtro de `?lavado=1` (`styles.css`: `contrast(0.6) brightness(1.1)`): la pantalla de un proyector pobre con luz en la sala.
 * `contrast(0,6)` sube el negro a un 20 % de gris y baja el blanco a un 80 %; `brightness(1,1)` lo aclara un poco. Solo para
 * auditar: el mismo cálculo de `scripts/lib/contraste.mjs`.
 */
export const LAVADO = { contraste: 0.6, brillo: 1.1 } as const;

/** Cómo queda un color 0xRRGGBB después del lavado, canal por canal en sRGB (como lo hace CSS). */
export function lavar(c: number): number {
  const k = (v: number): number => Math.round(255 * Math.max(0, Math.min(1, ((v / 255 - 0.5) * LAVADO.contraste + 0.5) * LAVADO.brillo)));
  return (k((c >> 16) & 255) << 16) | (k((c >> 8) & 255) << 8) | k(c & 255);
}

/** El color que resulta de poner `arriba` con opacidad `alfa` sobre `abajo` (mezcla en sRGB, como PixiJS). */
export function sobre(arriba: number, alfa: number, abajo: number): number {
  const k = (s: number): number => Math.round(((arriba >> s) & 255) * alfa + ((abajo >> s) & 255) * (1 - alfa));
  return (k(16) << 16) | (k(8) << 8) | k(0);
}

/** La luminancia relativa de WCAG 2.x de un color 0xRRGGBB (0 a 1). */
export function luminancia(c: number): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((c >> 16) & 255) + 0.7152 * lin((c >> 8) & 255) + 0.0722 * lin(c & 255);
}

/** El contraste de WCAG 2.x entre dos colores (1 a 21). */
export function contraste(a: number, b: number): number {
  const x = luminancia(a), y = luminancia(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
