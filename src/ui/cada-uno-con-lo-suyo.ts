import { premioDeLugarEn } from "./lugares-de-meta";
import { ordenDeMuestra, premiosDistintos } from "./orden-de-premios";

/** Uno de los que ganaron: su lugar en lo sellado, contando desde cero, y lo que se lleva. */
export interface ConLoSuyo {
  lugar: number;
  premio: string;
}

/**
 * Quién se lleva qué, en el orden en que salió, cuando cada lugar tiene su premio. `null` si todos se llevan lo mismo: ahí alcanza
 * con decir el premio una vez. Lo sellado no se toca: el lugar 1 sigue siendo el primero que eligió el número.
 */
export function cadaUnoConLoSuyo(premio: string, cuantos: number): ConLoSuyo[] | null {
  if (cuantos < 2 || !premiosDistintos(premio)) return null;
  return ordenDeMuestra(cuantos, premio).map((lugar) => ({ lugar, premio: premioDeLugarEn(premio, lugar + 1) ?? "" }));
}

/** El premio de cada uno de los que ganaron, en el mismo orden en que vienen: el de su lugar, o el de todos si es uno solo. */
export const premioDeCadaUno = (premio: string, cuantos: number): string[] =>
  Array.from({ length: cuantos }, (_, k) => premioDeLugarEn(premio, k + 1) ?? premio);
