import type { Vineta } from "./reglas";
import { ENTRA, SE_VA } from "./reglas";

/**
 * Cómo está la viñeta en cada instante, en segundos de reloj: entra, muestra la causa, pasa el hecho con su palabra y se va. Puro.
 *
 * Hasta el hecho es igual para quien se va y para quien aguanta. Con menos movimiento pedido está quieta: aparece, cambia y se va, sin crecer ni volar.
 */
export interface PoseDeVineta {
  /** El tamaño del marco, con su rebote al entrar, y cuánto se ve. */
  readonly escala: number;
  readonly alfa: number;
  /** El globo con lo que le pasa, de 0 a 1. */
  readonly globo: number;
}
export interface PoseDelHecho {
  /** Cuánto se acercó la cámara a la cara: llega justo con el hecho. */
  readonly cerca: number;
  /** La palabra dibujada: su tamaño, y cuánto se ve. */
  readonly palabra: number;
  readonly alfa: number;
  /** Ya pasó: el nombre se despide, o el borde se pone verde. */
  readonly paso: boolean;
}

export const liso = (p: number): number => {
  const q = Math.max(0, Math.min(1, p));
  return q * q * (3 - 2 * q);
};
/** Llega de más y vuelve: el rebote de lo que se planta. */
export const rebote = (p: number): number => {
  const q = Math.max(0, Math.min(1, p)) - 1;
  return 1 + 2.7 * q * q * q + 1.7 * q * q;
};

/** Cuánto tarda la cámara en acercarse, y cuánto queda la palabra. */
const SE_ACERCA = 0.15, PALABRA = 0.62;

export function poseDeVineta(v: Pick<Vineta, "abre" | "cierra">, reloj: number, quieto = false): PoseDeVineta {
  const a = reloj - v.abre, sale = liso((reloj - v.cierra) / SE_VA);
  if (a < 0 || sale >= 1) return { escala: 0, alfa: 0, globo: 0 };
  if (quieto) return { escala: 1, alfa: liso(a / ENTRA) * (1 - sale), globo: 1 };
  return { escala: (0.55 + 0.45 * rebote(a / (1.6 * ENTRA))) * (1 - 0.4 * sale), alfa: liso(a / (0.6 * ENTRA)) * (1 - sale), globo: a > 0.1 ? rebote((a - 0.1) / 0.2) : 0 };
}

export function poseDelHecho(hecho: number, reloj: number, quieto = false): PoseDelHecho {
  const p = reloj - hecho, paso = p >= 0;
  if (quieto) return { cerca: 0, palabra: paso ? 1 : 0, alfa: paso ? 1 : 0, paso };
  return { cerca: liso((p + SE_ACERCA) / SE_ACERCA), palabra: paso ? 0.4 + 0.6 * rebote(p / 0.16) : 0, alfa: paso ? 1 - liso((p - PALABRA + 0.14) / 0.14) : 0, paso };
}
