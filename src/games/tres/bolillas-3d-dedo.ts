import type { ComoPosa, Pose } from "./gente/gente";
import type { Postura } from "./gente/poses";
import { suave } from "./bolillas-3d-mira";

/**
 * Cómo se tira una bolilla: una rodilla en la tierra, el cuerpo hacia adelante y el dedo que resbala sobre el pulgar. Es el tincazo: según
 * el Diccionario de americanismos, en Bolivia, impulsar la bola con la uña del pulgar en el juego de las canicas.
 *
 * Los muñecos no tienen una pose así y no se tocan: se arma acá, desde `senala`, que trae la mano que apunta, con `arregla` de `posar()`.
 */

/** Lo que tarda en agacharse antes de tirar, y en pararse después, en segundos de verdad. */
export const SE_AGACHA = 0.3, SE_PARA = 0.32;
/** Cuánto se echa hacia adelante, en radianes, y lo que baja la cadera con la rodilla en la tierra. */
const ECHADO = 0.72, BAJA = 5;
/** A cuánto de los pies queda la mano, en las unidades del muñeco (mide 56): ahí adelante espera la bolilla. */
export const MANO_ADELANTE = 19;

const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Un punto del piso visto desde el pecho, que está echado hacia adelante: los brazos se dicen desde ahí. */
function desdeElPecho(x: number, y: number, z: number, echado: number, baja: number): [number, number, number] {
  const c = Math.cos(echado), s = Math.sin(echado), dy = y + baja - 14;
  return [x, 14 + dy * c + z * s, -dy * s + z * c];
}
const haciaElPecho = (y: number, z: number, echado: number): [number, number] => [y * Math.cos(echado) + z * Math.sin(echado), -y * Math.sin(echado) + z * Math.cos(echado)];

/**
 * La postura de quien está en la raya. `k`, de 0 (de pie) a 1 (con la rodilla en la tierra). `u`, los segundos desde el ¡TINK!: antes, el
 * dedo está apretado contra el pulgar y tiembla apenas. En cero sale disparado.
 */
export function enLaRaya(p: Postura, k: number, u: number, t: number): void {
  const e = ECHADO * k, baja = BAJA * k, sale = suave(u / 0.05), vuelve = suave((u - 0.1) / 0.3), aprieta = suave((u + 0.3) / 0.25) * (1 - sale);
  p.y = mezcla(p.y, -baja, k);
  p.cuerpo = [0, 0, p.cuerpo[2] * (1 - k)];
  p.pecho = [e, 0.1 * k, 0];
  p.cabeza = [-0.62 * k, 0.05 * k, 0];
  // La rodilla de atrás en la tierra y el otro pie adelante.
  p.piernas = [
    [[0.3 * k, mezcla(-1, -0.95, k), -0.12 * k], [0.1 * k, mezcla(-1, -0.14, k), -k]],
    [[0.55 * k, mezcla(-1, 0.02, k), 0.95 * k], [0.05 * k, -1, 0.05 * k]],
  ];
  const tiembla = 0.18 * Math.sin(t * 41) * aprieta;
  const [mx, my, mz] = desdeElPecho(3.4 + tiembla, 5.6 + 1.2 * sale - 0.6 * vuelve, MANO_ADELANTE - 1.8 * aprieta + 2.4 * sale - 2.4 * vuelve, e, baja), [dy, dz] = haciaElPecho(-0.12 + 0.5 * sale * (1 - vuelve), 1, e), [py, pz] = haciaElPecho(-0.9, 0.1, e);
  const quieta = p.brazos[0].mano;
  // La otra mano, apoyada en la rodilla de adelante.
  const [ox, oy, oz] = desdeElPecho(8.6, 12.6, 8.6, e, baja), otra = p.brazos[1].mano;
  p.brazos = [
    { mano: [mezcla(quieta[0], mx, k), mezcla(quieta[1], my, k), mezcla(quieta[2], mz, k)], codo: [1, 0.1, -0.5], dedos: [-0.05, dy, dz], palma: [-0.25, py, pz], fija: k },
    { mano: [mezcla(otra[0], ox, k), mezcla(otra[1], oy, k), mezcla(otra[2], oz, k)], codo: [1, 0, -0.6], dedos: [-0.5, -0.3, 0.8], palma: [0, -1, 0.1], fija: k },
  ];
  // Hasta que sale, la mano está cerrada: el dedo se ve recién cuando resbala.
  p.apunta = k > 0.5 && sale > 0.5 && u < 0.75;
  p.puno = [p.apunta ? 0 : 0.92 * k, 0.1];
  p.boca = u < 0 ? 5 : 1;
  p.ojos = 0;
}

/** Quien tira, a `u` segundos de su ¡TINK!. */
export const posturaDelTiro = (k: number, u: number, t: number): { pose: Pose; como: ComoPosa } => ({ pose: "senala", como: { arregla: (p) => enLaRaya(p, k, u, t) } });

/** Sentado en el pasto, con las piernas estiradas. Se pide con `sentar` a ras del piso. */
export function enElPasto(p: Postura): void {
  p.piernas = [[[0.34, -0.02, 1], [0.16, -0.12, 1]], [[0.34, -0.02, 1], [0.1, -0.1, 1]]];
}

/** Las manos en la cabeza, con los ojos bien abiertos: así esperan los del último tiro. */
export function noLoPuedeCreer(p: Postura): void {
  p.ojos = 0;
  p.boca = 4;
}
