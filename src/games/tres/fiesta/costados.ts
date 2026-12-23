import { ALTO_DE_ALGUIEN, podiosDe, porFilaDe, separaDe } from "./pasos";

/**
 * La fiesta con la gente que el juego ya tenía en su lugar. Con muy pocas personas, quien ganó le queda justo delante a la otra y parece
 * que desapareció: se corre al costado, y con ella cualquiera que no se vea. Con más gente siempre hay a quién ver, y nadie se muda.
 */

/** Hasta cuántas personas en la lista se corre a quien queda tapado. */
export const POCOS = 6;
/** De la cámara a la tarima, y cuánto se ve de alto en total, en las unidades del muñeco: más o menos, para saber quién tapa a quién. */
const LEJOS = 480, SE_VE = 250;
/** Medio ancho de quien ganó con los brazos en alto, de una cara y de alguien entero. */
const BRAZOS = 27, MEDIA_CARA = 11, LADO = 15;

export interface EnElPiso {
  readonly persona: number;
  readonly x: number;
  readonly z: number;
}

/**
 * A dónde se corre cada persona que no se ve, en las unidades de `otros`. Quien ya se ve no se mueve y no está en lo que devuelve.
 * `delante`, dónde está la tarima, `alto`, lo que mide alguien, y `aspecto`, el ancho de la pantalla sobre su alto.
 */
export function alCostado(otros: readonly EnElPiso[], ganan: number, o: { readonly delante: number; readonly alto: number; readonly aspecto: number }): Map<number, number> {
  const van = new Map<number, number>(), retrato = o.aspecto < 1 / 1.05, podio = podiosDe(ganan, porFilaDe(ganan, retrato), separaDe(ganan, retrato)), u = ALTO_DE_ALGUIEN / o.alto, borde = (SE_VE / 2) * o.aspecto;
  // Como se ven: en el plano de la tarima.
  const vistos = otros.map(({ persona, x, z }) => {
    const f = LEJOS / Math.max(LEJOS * 0.5, LEJOS - (z - o.delante) * u);
    return { persona, f, x: x * u * f };
  });
  const seVe = (x: number, f: number): boolean => Math.abs(x) <= borde - LADO * f && podio.every((p) => Math.abs(x - p.x) >= BRAZOS + MEDIA_CARA * f);
  const ocupan = vistos.filter((q) => seVe(q.x, q.f)).map((q) => q.x);
  for (const q of vistos) {
    if (seVe(q.x, q.f)) continue;
    // El lugar libre más cerca, con lugar para todo el cuerpo. Si no hay, alcanza con que se le vea la cara.
    for (const aire of [2 * LADO, 2 * MEDIA_CARA]) {
      let mejor = Infinity;
      for (let x = -borde; x <= borde; x += 1) if (seVe(x, q.f) && ocupan.every((y) => Math.abs(x - y) >= aire * q.f) && Math.abs(x - q.x) < Math.abs(mejor - q.x)) mejor = x;
      if (mejor === Infinity) continue;
      ocupan.push(mejor);
      van.set(q.persona, mejor / q.f / u);
      break;
    }
  }
  return van;
}
