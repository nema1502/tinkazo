import type { CobroDelEvento } from "../cobro-evento";
import { DOLAR } from "../comision-cuenta";

/**
 * Cuánto pone la empresa en total: lo que cuesta organizar su sorteo, los premios y lo de mandarlos. Lo de organizar es un solo precio
 * (`CobroDelEvento`), el mismo que después cobran el panel de la portada y la sala, así ninguna pantalla dice otro número.
 */

export interface PremiosDeLaCampana {
  /** Dólares digitales que se lleva cada persona. */
  monto: number;
  ganan: number;
}

/** Lo que cobra Tinkazo por activar la campaña, en dólares digitales. Sin el cobro configurado va en null. */
export interface ComisionDeLaCampana {
  dolares: number;
}

/** Lo que cuesta organizar un sorteo, de la configuración del build, o `null` sin cobro configurado. */
export const comisionDelArmado = (cobro: Pick<CobroDelEvento, "precio"> | null): ComisionDeLaCampana | null =>
  cobro === null ? null : { dolares: Number(cobro.precio) / Number(DOLAR) };

export interface CostoDeLaCampana {
  premios: number;
  /** Null sin cobro configurado: entonces no hay renglón. */
  comision: number | null;
  /**
   * Lo que cuesta mandar los premios, en dólares digitales. Solo en una campaña de personas con el premio en dólares, donde
   * quien organiza le manda el premio a cada persona que gana. Sin envíos la clave no está y no hay renglón.
   */
  envios?: number;
  total: number;
}

/** Un monto en dólares, pasado a centavos enteros para sumar sin perder ninguno. */
const centavos = (dolares: number): number => Math.round(dolares * 100);

/**
 * Los renglones de lo que la empresa pone: los premios, lo que cuesta organizar si se cobra, el envío de los premios si hay y el total.
 * `porEnvio` es lo que cuesta mandar cada premio: sin él, o en cero, no hay envíos. Con premio en mano, `premios` va en `null`.
 */
export function costoDeLaCampana(o: { premios: PremiosDeLaCampana | null; comision: ComisionDeLaCampana | null; porEnvio?: number }): CostoDeLaCampana {
  const premios = o.premios ? centavos(o.premios.monto) * o.premios.ganan : 0;
  const envios = o.premios && o.porEnvio !== undefined && o.porEnvio > 0 ? centavos(o.porEnvio) * o.premios.ganan : 0;
  const total = premios + centavos(o.comision?.dolares ?? 0) + envios;
  return { premios: premios / 100, comision: o.comision?.dolares ?? null, ...(envios > 0 ? { envios: envios / 100 } : {}), total: total / 100 };
}
