import { USDC_MAINNET } from "../stellar/pagos";

/** Ayudas para las pruebas del pago: nada de esto se importa desde la página. */

/** Una cuenta de cobros de prueba con la forma de una cuenta de verdad (la clave pública de 56 caracteres con su control). */
export const DESTINO_DE_PRUEBA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";

/**
 * El enlace de pago como lo arma el servidor (`enlaceDePago`, `workers/patrocinio/src/cobros.ts`): la cuenta, el monto, el
 * USDC de Circle, la nota de texto y nada más. Con una cuenta que no es una cuenta o sin la moneda y la nota, el cliente
 * no lo daría por bueno (`enlaceConMonto` devuelve `null`), y el pago a medias con enlace no se probaría.
 */
export function enlaceDePagoDePrueba(o: { destino: string; usdc: string; nota: string }): string {
  const q = new URLSearchParams({ destination: o.destino, amount: o.usdc, asset_code: USDC_MAINNET.code, asset_issuer: USDC_MAINNET.issuer, memo: o.nota, memo_type: "MEMO_TEXT" });
  return `web+stellar:pay?${q.toString()}`;
}
