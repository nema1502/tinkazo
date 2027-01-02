import { CENTAVO, DOLAR, costoQueSeDescuenta, totalDePremios, umbralPagado } from "./comision-cuenta";

/**
 * Lo que costaba un sorteo de empresa antes del precio fijo. No se cobra más ni se dice en ningún lado: está solo para que valga lo
 * que alguien pagó viendo ese precio y todavía no abrió. Lo usan la sala, que activa, y el panel, que no tiene que pedirle más plata a
 * quien ya pagó.
 *
 * Cuentan los pagos hechos hasta `HASTA_MS`. Uno posterior paga el precio de ahora, así nadie lo esquiva mandando el de antes a mano.
 * La fecha deja lugar para quien tenía la página abierta el día del cambio. **Si el precio nuevo se publica después de esa fecha, se
 * corre en ese mismo cambio, y la sala se despliega otra vez con ella** (docs/operacion.md, El precio fijo de una empresa). Como un pago se busca en la red hasta 30 días
 * atrás, este archivo se puede borrar 30 días después de ella.
 */
export const HASTA_MS = Date.UTC(2027, 0, 11, 4);

/** Lo que se cobraba por cada cien, con un mínimo, y los dos tamaños del evento con premio en mano. */
const POR_CIEN = 2n;
const MINIMO = 150n * CENTAVO;
const CHICO = 3n * DOLAR;
const GRANDE = 5n * DOLAR;
/**
 * Los tamaños que se vendían eran 150 y 300. Un premio en mano con otro lo trae de después: el armador de ahora pone el que se vende, y no se
 * sabe cuál era el suyo. Vale como el chico, así a quien ya pagó no se le pide más.
 */
const PERSONAS_DEL_GRANDE = 300;

export interface CampanaDeAntes {
  premios: readonly bigint[];
  enMano: boolean;
  aforo?: number;
}

/** Lo que costaba esta campaña con el precio de antes. */
export function servicioDeAntes(c: CampanaDeAntes): bigint {
  if (c.enMano) return (c.aforo ?? 0) >= PERSONAS_DEL_GRANDE ? GRANDE : CHICO;
  const unidad = 100n * CENTAVO;
  const parte = ((totalDePremios(c.premios) * POR_CIEN + unidad - 1n) / unidad) * CENTAVO;
  return parte > MINIMO ? parte : MINIMO;
}

/**
 * ¿Lo que llegó hasta `HASTA_MS` es el precio de antes y no el de ahora? `deAntes` y `deAhora` son lo que tenía que llegar con cada uno. En esos
 * días se pagó con los dos: el monto dice cuál vio quien pagó, y con él qué se le dijo que cuesta mandar cada premio.
 */
export const esPagoDeAntes = (llego: bigint, deAntes: bigint, deAhora: bigint): boolean => llego >= deAntes && (deAntes >= deAhora || llego < deAhora);

/** Lo que tenía que llegar para darla por pagada con el precio de antes. `costo` y `antes` son los del retiro, como en el de ahora. */
export function umbralDeAntes(c: CampanaDeAntes, costo: bigint, antes: bigint | null | undefined): bigint {
  const servicio = servicioDeAntes(c);
  return umbralPagado(servicio, costoQueSeDescuenta(servicio, costo, antes));
}
