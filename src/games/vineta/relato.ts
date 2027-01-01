import { SE_VA, type Vineta } from "./reglas";

/**
 * La caja del relator y las viñetas. Mientras hay una, la caja se guarda. Acá se decide qué línea no va en la caja y cuándo la caja se puede volver a ver,
 * para que ninguna frase se prenda y se apague sin que se llegue a leer, ni vuelva a salir cuando la viñeta ya la contó. En segundos de reloj. Puro.
 *
 * Quien escucha con lector de pantalla recibe todas las frases igual.
 */

/** Lo menos que tiene que quedar a la vista una frase para que se lea. */
export const SE_LEE = 0.9;
/** Lo más que una frase tapada espera a que haya lugar. Después ya cuenta algo viejo. */
const ESPERA = 3;

export interface RelatoConVinetas {
  /** Justo antes de decir una línea que nombra a `quien`: si no va en la caja, porque tapa a otra persona o no se llegaría a leer. */
  calla(quien: number, reloj: number): boolean;
  /** En cada cuadro, con lo que dice la caja ahora: si se la ve. */
  seVe(reloj: number, dice: string): boolean;
}

/** `cuales`: las viñetas que de verdad se ven en esta pantalla. En una donde no entran, ninguna. */
export function relatoConVinetas(cuales: () => readonly Vineta[]): RelatoConVinetas {
  let texto = "", dicha = -Infinity, contada = false, nombrada = -Infinity;
  return {
    calla(quien, reloj) {
      const cerca = cuales().filter((v) => reloj > v.abre - SE_LEE && reloj < v.cierra + SE_VA);
      if (!cerca.length) return false;
      if (!cerca.some((v) => v.pasos.some((p) => p.quien === quien))) return true;
      // Es la de la viñeta: queda en la caja, que está guardada, y no hace falta volver a mostrarla.
      nombrada = reloj;
      return false;
    },
    seVe(reloj, dice) {
      if (dice !== texto) [texto, dicha, contada] = [dice, reloj, Math.abs(reloj - nombrada) < 0.02];
      const vinetas = cuales();
      if (vinetas.some((v) => reloj >= v.abre && reloj < v.cierra + SE_VA)) return false;
      if (contada) return !vinetas.length;
      // El primer rato libre en el que se llega a leer: el que tiene ahora, o el que queda después de una viñeta.
      let desde = dicha;
      for (const v of vinetas) {
        if (v.cierra + SE_VA <= desde) continue;
        if (v.abre - desde >= SE_LEE - 1e-6) return reloj >= desde && reloj < v.abre;
        desde = v.cierra + SE_VA;
        if (desde - dicha > ESPERA) return false;
      }
      return reloj >= desde;
    },
  };
}
