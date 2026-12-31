import { ALTO_DE_SIEMPRE } from "./bolillas-tierra";

/**
 * Dónde se para cada persona de Bolillas alrededor del hoyo. Puro: lo usan la vista, su cámara y también el plan, que busca para cada tiro un
 * camino que no le pase por los pies a nadie.
 *
 * El hoyo es el (0, 0): `x` a la derecha, `y` para arriba y `z` hacia quien mira. Un punto del plan (`x`, `y`) es el (`x`, 0, `y`) de acá.
 */
const grados = (g: number): number => (g * Math.PI) / 180;

/** Dónde se para alguien: el piso que pisa, hacia dónde mira y cuánto mide. */
export interface Puesto {
  x: number;
  y: number;
  z: number;
  giro: number;
  alto: number;
}
/** El banco: un tronco caído. Dónde está, cuánto mide de alto el asiento, y desde dónde sube la loma de atrás. */
export const BANCO = { x: 0.46, z: -1.42, alto: 0.15 } as const;
const LOMA = { z: -1.5, hasta: 1.75 } as const;
/** Lo que sube la tierra ahí: atrás del banco hay una loma, y así se ve a quien está más atrás. Después baja al valle, y se ven los cerros y el cielo. */
export const lomaEn = (z: number): number => {
  const u = Math.max(0, LOMA.z - z), pasa = u - LOMA.hasta, sube = (x: number): number => (x < 0.2 ? 1.5 * x * x : x < 0.7 ? 0.06 + 0.6 * (x - 0.2) : 0.36 + 0.24 * (x - 0.7));
  return pasa <= 0 ? sube(u) : sube(LOMA.hasta) + 0.24 * pasa - 0.5 * Math.min(pasa, 3) ** 2 - Math.max(0, pasa - 3) * 2.8;
};
/** Lo que mide cada quien cuando son pocos: se ven más grandes. En una pantalla parada, donde manda el ancho, más todavía. `abierto`, con el banco del juego y no con el de la carta. */
export const altoDe = (n: number, parada = false, abierto = false): number => (n <= 3 ? 0.8 : n <= 5 ? 0.76 : n <= 8 ? 0.71 : ALTO_DE_SIEMPRE) * (parada ? (abierto ? 1.4 : 1.2) : 1);

/**
 * Al lado del hoyo van quienes tienen la suya adentro: `m` lugares, y uno más para quien tira el último. Con uno, cada uno de un lado. Con más,
 * en ronda desde adelante a la derecha hasta atrás a la izquierda: del lado de la raya no hay nadie, por ahí llegan las bolillas.
 */
export function alLadoDelHoyo(cual: number, m: number, alto: number): Puesto {
  if (m <= 1) return cual === 0 ? { x: 0.53, y: 0, z: -0.17, giro: -0.42, alto } : { x: -0.51, y: 0, z: -0.2, giro: 0.42, alto };
  const son = m + 1, chico = alto * (m > 6 ? 0.72 : m > 3 ? 0.88 : 1), junto = 0.62 * chico, abre = grados(son > 6 ? 188 : 150), r = Math.max(0.68 + 0.01 * m, (junto * (son - 1)) / abre), a = grados(son > 6 ? 60 : 32) - (abre * cual) / (son - 1);
  const x = r * Math.cos(a), z = 0.86 * r * Math.sin(a);
  return { x, y: 0, z, giro: Math.atan2(-x, 0.9 - z), alto: chico };
}
/** Cuántos quedan al lado del hoyo mientras tiran los demás grupos: los de los dos primeros, como mucho. */
const DE_LOS_GRUPOS = 8;
/**
 * Con más de doce, quienes ya tiraron y siguen esperan ahí, en su claro de sol, hasta que terminan los grupos: así se ve quién sigue y quién
 * todavía no tiró. En ronda, atrás y a la derecha, afuera del camino de las bolillas.
 */
export function juntoAlHoyo(cual: number, alto: number): Puesto {
  const r = 0.95, a = grados(18) - (grados(110) * cual) / (DE_LOS_GRUPOS - 1), x = r * Math.cos(a), z = 0.86 * r * Math.sin(a);
  return { x, y: 0, z, giro: Math.atan2(-x, 0.9 - z), alto };
}
/**
 * El pasto, del otro lado del hoyo: el lugar `cual` de `m`, en filas. En una pantalla ancha va a la derecha, y en una parada, adelante, a los dos
 * costados. Ahí quedan de perfil, para que no se les vea solo la espalda. Sin `abierto`, el de la carta de antes de empezar.
 */
export function enElPasto(cual: number, m: number, parada: boolean, alto: number, abierto = true): Puesto {
  const pocos = m <= 11, junto = alto * (pocos ? 0.68 : 0.58), fila = alto * (pocos ? 0.72 : 0.56);
  if (parada && pocos && abierto) {
    // De a tres por fila: dos a la izquierda y uno a la derecha, que es lo que deja la raya. Así son pocas filas, y nadie queda chico por ver a todos.
    const k = Math.floor(cual / 3), j = cual % 3, x = j === 0 ? -1.02 : j === 1 ? 0.84 : -1.5;
    return { x: x + (k % 2 ? 0.06 : 0) * (j === 1 ? -1 : 1), y: 0, z: (j === 2 ? 1.02 : j ? 0.76 : 0.86) + k * 0.39 * alto, giro: j === 1 ? -1.35 : 1.35, alto };
  }
  if (parada) {
    // Mitad de cada lado, y en el medio queda libre: por ahí mira la cámara al hoyo en el final.
    const lado = cual % 2 ? 1 : -1, i = Math.floor(cual / 2), cols = pocos ? 1 : Math.max(2, Math.min(5, Math.ceil(Math.sqrt(m / 9)))), j = i % cols, k = Math.floor(i / cols);
    const x = (lado > 0 ? 0.7 : -1.1) + lado * (j + (k % 2 ? 0.3 : 0)) * alto * 0.5, z = (lado > 0 ? 0.6 : 0.86) + k * fila * (pocos ? 0.66 : 0.86) + (j % 2) * fila * 0.43;
    return { x, y: 0, z, giro: -lado * 1.35, alto };
  }
  const cols = pocos ? (m <= 4 ? 2 : 3) : Math.max(3, Math.ceil(Math.sqrt(m / 1.9))), filas = Math.ceil(m / cols);
  // Se llena desde el hoyo hacia afuera, y del medio hacia las puntas.
  const j = cual % cols, k = Math.floor(cual / cols), medio = pocos ? 0.02 : -0.2, renglon = fila * (pocos ? 0.82 : 1);
  const f = (k % 2 ? 1 : -1) * Math.ceil(k / 2) + (filas % 2 ? 0 : 0.5), x = 1.16 + j * junto + (k % 2 ? junto * 0.4 : 0), z = medio + f * renglon;
  return { x, y: lomaEn(z), z, giro: Math.atan2(-x, 1.5 - 0.6 * z), alto };
}
/** Dónde se arrodilla quien tira desde `s` (un punto de la raya): atrás de su bolilla, de cara al hoyo. */
export function enLaRaya(s: { x: number; y: number }, alto: number): Puesto {
  const l = Math.hypot(s.x, s.y) || 1, atras = 0.55 * alto;
  return { x: s.x + (s.x / l) * atras, y: 0, z: s.y + (s.y / l) * atras, giro: Math.atan2(-s.x, -s.y), alto };
}
