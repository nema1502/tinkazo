import { readRule } from "../packages/sdk/src/rule";

/** Los lugares que salieron, según lo que se selló: quienes ganan, quienes quedan de suplentes y qué se sorteaba, sin la regla. */
export interface Reparto {
  readonly ganan: number[];
  readonly suplentes: number[];
  readonly que: string;
}

/**
 * La regla se escribe con palabras en el texto que se sella (`packages/sdk/src/rule.ts`), antes de que exista el número. Sin suplentes ahí,
 * gana cada lugar y el texto queda como está, como en cualquier sorteo.
 */
export function repartir(sellado: string, lugares: readonly number[]): Reparto {
  const { alternates, winners, what } = readRule(sellado, lugares.length);
  return alternates ? { ganan: lugares.slice(0, winners), suplentes: lugares.slice(winners), que: what } : { ganan: [...lugares], suplentes: [], que: sellado };
}
