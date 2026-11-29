import type { CobroDelEvento } from "../campana/cobro-evento";
import { comisionDelBuild, leerMinimo, minimoPosible } from "./comision-config";

/**
 * La configuración del costo del evento de una campaña de personas (`src/campana/cobro-evento.ts`). Son cuatro variables, con
 * los mismos nombres en el sitio (con `VITE_` delante) y en la sala, y nacen apagadas y vacías:
 *
 * - `EVENTO_AL_PAGAR`: solo con `1`, la campaña de personas con premio en mano se activa sola al pagar el evento.
 * - `EVENTO_CON_DOLARES`: solo con `1`, la campaña de personas con premios en dólares paga también el evento.
 * - `EVENTO_PRECIO_CHICO` y `EVENTO_PRECIO_GRANDE`: lo que cuesta el evento de hasta 150 y de hasta 300 personas, en dólares
 *   digitales con punto y hasta dos decimales, como el mínimo de la comisión.
 *
 * El pago viaja por el mismo camino que la comisión, a su misma cuenta y con su mismo costo: sin la comisión configurada no hay
 * cobro del evento. Cada precio tiene que poder pagarse por ese camino (el costo del retiro más 1 dólar como mínimo) y el
 * grande no puede ser menor que el chico. Con cualquier cosa que no cuadre la lectura es `null` y todo queda como hoy: nunca se
 * cobra con un monto dudoso.
 *
 * Es un archivo sin nada del navegador a propósito: lo leen el sitio y la sala.
 */

/** Las cuatro variables, ya sacadas del entorno que corresponda. */
export interface CrudoDelEvento {
  enMano: unknown;
  conDolares: unknown;
  chico: unknown;
  grande: unknown;
}

/**
 * El cobro del evento, o `null` si los dos interruptores están apagados o algún precio no sirve. Solo el texto `1` exacto prende
 * un interruptor. `costo` es el costo del retiro por el que viaja el pago, en stroops.
 */
export function leerElCobroDelEvento(crudo: CrudoDelEvento, costo: bigint): CobroDelEvento | null {
  const enMano = crudo.enMano === "1";
  const conDolares = crudo.conDolares === "1";
  if (!enMano && !conDolares) return null;
  const chico = leerMinimo(crudo.chico);
  const grande = leerMinimo(crudo.grande);
  if (chico.tipo !== "valido" || grande.tipo !== "valido") return null;
  const piso = minimoPosible(costo);
  if (chico.valor < piso || grande.valor < piso || grande.valor < chico.valor) return null;
  return { enMano, conDolares, precios: { 150: chico.valor, 300: grande.valor } };
}

/** El cobro del evento del sitio, de las variables del build: exige además la comisión configurada. */
export function eventoDelBuild(env: Record<string, unknown>): CobroDelEvento | null {
  const comision = comisionDelBuild(env);
  if (comision === null) return null;
  return leerElCobroDelEvento(
    {
      enMano: env.VITE_EVENTO_AL_PAGAR,
      conDolares: env.VITE_EVENTO_CON_DOLARES,
      chico: env.VITE_EVENTO_PRECIO_CHICO,
      grande: env.VITE_EVENTO_PRECIO_GRANDE,
    },
    comision.costo,
  );
}
