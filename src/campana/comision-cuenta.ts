/**
 * La cuenta de lo que pone una empresa por su sorteo: los totales, lo que tiene que llegar y cómo se escriben. Va aparte de
 * `comision.ts`, que suma la nota del pago, porque la nota calcula una huella: con las dos cosas juntas, cada página que solo
 * escribe un monto (la del celular, las de lectura) bajaba también esa librería.
 *
 * Todo en `bigint` de stroops. Quien necesite todo lo sigue importando de `comision.ts`.
 */

/** Los stroops de un dólar digital. */
export const DOLAR = 10_000_000n;
/** Los stroops de un centavo. */
export const CENTAVO = 100_000n;
/**
 * Lo menos que tiene que llegar con un retiro con costo: es el piso del camino por el que viaja este cobro. Se define una sola vez,
 * en `stellar/retiro-config.ts`, y de ahí salen también el mínimo de la ventana del saldo y lo que dicen los textos.
 */
export { LLEGA_MINIMO_DEL_RETIRO } from "../stellar/retiro-config";

/** La suma de los premios, redondeada hacia arriba al centavo. */
export function totalDePremios(premios: readonly bigint[]): bigint {
  let total = 0n;
  for (const p of premios) {
    if (p < 0n) throw new Error("comision: premio negativo");
    total += p;
  }
  return ((total + CENTAVO - 1n) / CENTAVO) * CENTAVO;
}

/** Lo que la empresa tiene que cargar en total: los premios más lo que cobra Tinkazo. */
export const totalACargar = (premios: readonly bigint[], comision: bigint): bigint => totalDePremios(premios) + comision;

/**
 * Lo que tiene que cargar quien organiza una campaña de personas con premios en dólares: los premios, la comisión y el costo de
 * mandar cada premio (`costoPorEnvio`), que se suma encima para que el premio llegue entero. Es la cuenta que
 * hace el panel (`estadoDeComision`) y exige la sala al activar.
 */
export const totalConEnvios = (premios: readonly bigint[], comision: bigint, costoPorEnvio: bigint): bigint =>
  totalACargar(premios, comision) + costoPorEnvio * BigInt(premios.length);

/** Lo que alcanza a ver la red para dar por pagada la comisión: lo que llega al destino, que es la comisión menos el costo del retiro. */
export const umbralPagado = (comision: bigint, costo: bigint): bigint => comision - costo;

/**
 * El costo con que se cuenta si un pago alcanza. Mientras dura un cambio, un evento puede haberse pagado desde una página abierta
 * antes, con el costo de antes: llega eso de menos y está pagado igual. Vale el mayor de los dos, y el de antes solo si con él podía
 * salir ese pago (tenía que llegar 1 dólar): así lo que tiene que llegar nunca baja de ahí. Sin cambio, es el costo de siempre.
 */
export const costoQueSeDescuenta = (comision: bigint, costo: bigint, antes: bigint | null | undefined): bigint =>
  typeof antes === "bigint" && antes > costo && comision - antes >= DOLAR ? antes : costo;

/** Lo que falta cargar para llegar al total, o cero. */
export const falta = (saldo: bigint, total: bigint): bigint => (total > saldo ? total - saldo : 0n);

/** ¿Un monto está escrito en centavos justos? */
export const esDeCentavosJustos = (monto: bigint): boolean => monto % CENTAVO === 0n;

/** El monto en dólares con dos decimales como mínimo (hasta siete si hacen falta), coma en español y punto en inglés. */
export function dolaresEnTexto(stroops: bigint, idioma: "es" | "en"): string {
  const enteros = (stroops / DOLAR).toString();
  const decimales = (stroops % DOLAR).toString().padStart(7, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${enteros}${idioma === "es" ? "," : "."}${decimales}`;
}
