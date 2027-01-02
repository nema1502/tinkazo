/** Los números de la venta con QR, todos juntos. Ninguno es un precio: los precios y los topes en dólares son variables (`config-qr-pack.ts`). */
const SEGUNDO = 1_000;
const MINUTO = 60 * SEGUNDO;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

export const FRENOS = {
  /** Cuántas compras empieza una persona en una hora, y cuántas veces prepara y firma. */
  comprasPorHora: 6,
  prepararPorHora: 60,
  firmarPorHora: 30,
  /** Los QR sin pagar ocupan como mucho esta parte del tope de la semana, entre todos. */
  parteSinPagar: 0.1,
  /** Cuánto espera quien mandó afuera lo de una compra sin terminar. */
  mandadoMs: 7 * DIA,
  /** Los créditos del proveedor: con menos del primero se cierra la venta, y con menos del segundo sale un correo. */
  creditosCierra: 100,
  creditosAvisa: 500,
  /** La comisión de la cuenta que cobra, en la unidad chica de la red (18 decimales). */
  comisionCierra: 10n ** 18n,
  comisionAvisa: 5n * 10n ** 18n,
  /** Cuánto no se ofrece un producto que el proveedor no quiso. */
  descansoMs: 5 * MINUTO,
  /** El proveedor no contesta: lecturas seguidas sin respuesta, o pagos vistos sin dólares en ese rato. Y cuánto tiene que andar bien. */
  sinRespuesta: 3,
  vistosSinDolares: 3,
  vistosSinDolaresMs: 15 * MINUTO,
  andaBienMs: 10 * MINUTO,
  /** El adelanto: cuántos por día entre todos, y hasta cuánto vale cada uno, en millonésimas de dólar. */
  adelantosPorDia: 5,
  adelantoTope: 20_000_000,
  /** Cuánto puede pasar lo que llegó, o el precio nuevo, de lo autorizado. En millonésimas de dólar. */
  deMas: 20_000,
  /** Cuánto se espera que el proveedor diga cuál de dos compras se pagó. */
  cualMs: MINUTO,
  /** Hasta cuándo vale un pago autorizado, y cuánto le tiene que quedar para usarlo con un QR nuevo. */
  autorizadoMs: 8 * DIA,
  autorizadoMinimoMs: 7 * DIA,
  /** Cuánto se mira una cuenta después de su último QR. */
  miradaMs: 8 * DIA,
  /** Cada cuánto se mira una cuenta: con alguien mirando o un pago visto, en la primera media hora del QR, el primer día y después. */
  cadaMirandoMs: 4 * SEGUNDO,
  cadaPrimeroMs: 15 * SEGUNDO,
  primeroMs: 30 * MINUTO,
  cadaDiaMs: 5 * MINUTO,
  cadaDespuesMs: HORA,
  /** Un pago visto que no aparece en la red en este rato se mira más despacio, y pasado el segundo lo ve una persona. */
  vistoLentoMs: 15 * MINUTO,
  demoradaMs: 2 * HORA,
  /** Cuántos cobros lleva una transacción, cuánto se espera antes de reemplazarla y lo más que se ofrece de comisión. */
  cobrosJuntos: 8,
  reemplazarMs: 30 * SEGUNDO,
  topeDeComision: 1_000n * 10n ** 9n,
  /** Cuántas veces puede fallar un cobro antes de que lo mire una persona. */
  fallasDeCobro: 3,
  /** Cuándo sale el correo de Falta un toque. */
  faltaUnToqueMs: 2 * MINUTO,
  /** Lo que alguien se manda: desde cuánto, y cuántas veces por día. */
  salidaMinima: 100_000,
  salidasPorDia: 2,
  /** Los correos de la semana: a qué parte del tope salen. */
  semanaAvisa: [0.6, 0.85] as readonly number[],
  /** Cuántos packs tienen que quedar cubiertos con el XLM guardado antes del correo que avisa con tiempo. */
  packsDeMargen: 10,
};

export type Frenos = typeof FRENOS;
export { DIA, HORA, MINUTO, SEGUNDO };
