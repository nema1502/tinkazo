/**
 * La cuenta para pagar (#486): los números fijos de la red donde vive. Es la cuenta de quien compra, la abre solo su huella y desde ahí sale
 * el pago de lo que compra. La usan la página y el servicio de comisiones, y los dos tienen que hacer exactamente la misma cuenta.
 *
 * Nada de acá se cambia con una variable. Una dirección equivocada deja el dinero de alguien trabado para siempre.
 */

/** Polygon. Va adentro de cada firma: lo autorizado para una red no vale en otra. */
export const RED = 137;
/** El dólar de Circle, con 6 decimales. */
export const DOLAR = "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359";
/** La fábrica de la cuenta (Coinbase Smart Wallet 1.1) y la huella del código con que la abre. */
export const FABRICA = "0xBA5ED110eFDBa3D005bfC882d75358ACBbB85842";
export const INICIO = "0xa53d9968113cdf38ec78edc985b30bcb1a274ddaa221624c1d15604f70b0761a";
/** Varias llamadas en una (Multicall3). */
export const VARIAS = "0xcA11bde05977b3631167028862bE2a173976CA11";
/**
 * Nuestra cuenta de paso, adonde va cada pago. Es la misma que `PUENTE_CUENTA` de `workers/puente/wrangler.toml`: se cambian juntas, y una prueba
 * las compara. Nunca se enlaza en el proveedor: quien compra recibe sus dólares en su propia cuenta.
 */
export const CAJA = "0xe83e9edF290084A2ECc6B84E34bCc749465DE31e";

/** Los primeros cuatro bytes de cada llamada. */
export const LLAMADAS = {
  /** createAccount(bytes[],uint256) */
  abrir: "3ffba36f",
  /** isValidSignature(bytes32,bytes). Contesta con este mismo número si la firma vale. */
  vale: "1626ba7e",
  /** transferWithAuthorization, con la firma en bytes */
  cobrar: "cf092995",
  /** authorizationState(address,bytes32) */
  usado: "e94a0102",
  /** balanceOf(address) */
  saldo: "70a08231",
  /** aggregate3((address,bool,bytes)[]) */
  juntas: "82ad56cb",
  /** getBlockNumber() */
  bloque: "42cbb15c",
} as const;

/** Los avisos que deja el dólar: que se movió, y que se usó un número. */
export const AVISO_MOVIO = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export const AVISO_USADO = "0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5";

/** Cómo se escribe una cuenta. */
export const CUENTA = /^0x[0-9a-fA-F]{40}$/;
/** Una huella como dueña de la cuenta: su llave pública sin el primer byte, x y después y. */
export const DUENO = /^0x[0-9a-f]{128}$/;

/** Millonésimas que hay en un dólar. */
export const DOLAR_ENTERO = 1_000_000;
