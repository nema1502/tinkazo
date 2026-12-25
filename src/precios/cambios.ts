/**
 * A cuánto está el dólar en cada moneda, para decir al lado de un precio en dólares cuánto es más o menos en la de cada persona
 * (`en-tu-moneda.ts`). Es una ayuda para entender el precio y no una promesa: el cambio de verdad lo pone la app con que paga.
 *
 * Para ponerlo al día: se mira a cuánto se vende el dólar, se cambian `porDolar`, `rango` y `fecha`, y nada más. `porDolar` va
 * apenas para arriba, y `rango` dice entre qué números tiene sentido ese día: uno con un cero de más queda afuera y no se muestra. Pasados
 * `DIAS_QUE_VALE` días de su fecha, esa moneda deja de mostrarse y queda solo el dólar. Una prueba avisa `DIAS_DE_AVISO` días antes.
 */
export type Moneda = "BOB" | "ARS" | "BRL" | "MXN" | "COP" | "PEN" | "CLP" | "UYU" | "PYG";

export interface Cambio {
  /** Cuánto vale un dólar, con dos decimales como mucho. */
  readonly porDolar: number;
  /** El día en que se miró, en hora universal. */
  readonly fecha: string;
  /** Entre qué números tiene sentido ese día. */
  readonly rango: readonly [number, number];
}

export const CAMBIOS: Readonly<Record<Moneda, Cambio>> = {
  BOB: { porDolar: 12, fecha: "2026-12-24", rango: [11, 13] },
  ARS: { porDolar: 1750, fecha: "2026-12-24", rango: [1605, 1755] },
  BRL: { porDolar: 5.7, fecha: "2026-12-24", rango: [5.4, 6] },
  MXN: { porDolar: 20, fecha: "2026-12-24", rango: [19, 21] },
  COP: { porDolar: 3480, fecha: "2026-12-24", rango: [3420, 3500] },
  PEN: { porDolar: 3.5, fecha: "2026-12-24", rango: [3.4, 3.6] },
  CLP: { porDolar: 1020, fecha: "2026-12-24", rango: [1010, 1030] },
  UYU: { porDolar: 42.6, fecha: "2026-12-24", rango: [40, 43] },
  PYG: { porDolar: 6250, fecha: "2026-12-24", rango: [6100, 6400] },
};

export const DIAS_QUE_VALE = 45;
export const DIAS_DE_AVISO = 10;
