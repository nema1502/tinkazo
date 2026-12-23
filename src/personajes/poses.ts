/**
 * Lo que se le pide a una figura, y las medidas de cada pose. Dibujarla es de `trazos.ts`.
 *
 * Las medidas van en celdas, la unidad de todos los que ponen una figura en su lugar: la foto, el video, el show y las páginas. La figura
 * quieta mide 16 por 18, o 48 por 54 la grande. El marco de una pose es más ancho y más alto: deja a los costados el lugar de los brazos
 * y arriba el de lo que se sostiene, y nada se corta.
 */

/** Hay dos tamaños, y el grande no es el chico ampliado: lleva más detalle. */
export type Nivel = "chico" | "grande";
/** El gesto es de un momento y lo pide quien dibuja. Sin gesto, la figura está quieta. */
export type Gesto = "saluda" | "gana" | "parpadea";
/** Un cuadro con los brazos en movimiento. Ganar es la pose de los brazos arriba, riéndose y con el resplandor. */
export interface Pose {
  /**
   * De 0, con los brazos abajo, a 1, con las manos arriba. La chica tiene tres alturas y toma la más cercana. En la grande lo del
   * medio es solo de paso: alguien quieto ahí parece que se rinde.
   */
  readonly sube: number;
  /** Sin decirlo, se ríe. Con `saluda` levanta una sola mano: es el saludo de cuerpo entero. */
  readonly cara?: "rie" | "sorpresa" | "contenta" | "saluda";
  /** El resplandor es solo de quien ganó. */
  readonly brillo?: boolean;
}

/** El aire que se le suma a la figura quieta, a cada costado y arriba. */
export const AIRE: Readonly<Record<Nivel, { readonly lado: number; readonly arriba: number }>> = { chico: { lado: 7, arriba: 17 }, grande: { lado: 16, arriba: 38 } };

/** El lugar de lo que se sostiene, un cuadrado en celdas desde la esquina de arriba a la izquierda del marco. */
export interface Lugar {
  readonly x: number;
  readonly y: number;
  readonly lado: number;
}
/** Dónde va lo que se sostiene con las manos arriba: apoyado en una mano, al costado de la cara y entero adentro del marco. */
export const LUGAR: Readonly<Record<Nivel, Lugar>> = { chico: { x: 19, y: 12, lado: 11 }, grande: { x: 52, y: 22, lado: 28 } };

/**
 * El muñeco (`games/tres/gente`) levanta lo suyo con una mano, al costado de la cara. En unidades de su retrato de cuerpo entero, que mide
 * `cuadro` de lado y pisa a `pisa` del borde: el medio de lo que sostiene, dónde apoya en su palma, y su lado. Y cuánto se corre a la
 * izquierda quien lo levanta, para que en un celular parado entre también lo que sostiene.
 */
export const TROFEO = { cuadro: 72, pisa: 2, x: 27, y: 41, lado: 30, corre: 7 } as const;
/** Lo mismo en un cuadrado de la página, en partes de su lado: el retrato, un poco a la izquierda, y lo que sostiene. También en `EN_EL_CUADRO` y en las hojas de estilo. */
export const EN_ALTO = { persona: { x: -0.013, abajo: -0.02, lado: 0.84 }, cosa: { x: 0.547, y: 0.17, lado: 0.35 } } as const;

/**
 * En cuántos pasos suben los brazos. En la chica son sus tres alturas, y en la grande la mano corre menos de una celda por paso.
 * Quien guarda lo dibujado lo busca por el paso: con todos los decimales, cada cuadro de un movimiento sería otro dibujo.
 */
export function enPasos(nivel: Nivel, sube: number): number {
  const pasos = nivel === "grande" ? 50 : 2;
  return Math.round(Math.max(0, Math.min(1, sube || 0)) * pasos) / pasos;
}
