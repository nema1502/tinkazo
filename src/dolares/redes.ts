/**
 * Lo que cambia entre la red de prueba y la de verdad para mover dólares desde una cuenta que se abre con la huella: dónde se
 * pregunta, qué contrato es el dólar y cuál es el puente de Circle. Dónde contesta Circle lo dice quien arma las `Fuentes` (`leer.ts`):
 * la política del sitio todavía no la deja cargar, y hoy le habla solo la página de salida.
 *
 * Son constantes en el código a propósito. Una dirección de estas que llegara por un enlace o por una variable podría ser la de otro
 * contrato. Cada red va en su propia constante, así un armado lleva una sola.
 *
 * Los contratos del puente son los de la lista de Circle (https://developers.circle.com/cctp/references/stellar-contracts). El del dólar
 * sale de su emisor, y una prueba lo calcula de nuevo. Los de Base salen de la misma documentación: los del puente, de su lista de contratos
 * (https://developers.circle.com/cctp/references/contract-addresses), y el del dólar, de la de USDC.
 */
import { Networks } from "@stellar/stellar-sdk/base";
import type { NombreDeRed } from "../llave/red-base";
import { CASAS_CONOCIDAS } from "./casas";

export interface RedDeDolares {
  nombre: NombreDeRed;
  passphrase: string;
  /** Dos servidores de la red, de dueños distintos. Se les pregunta lo mismo a los dos, porque uno puede estar caído, atrasado o mentir. */
  servidores: readonly [string, string];
  /** El tercer lugar donde se pregunta: la historia de los pagos. Sin la barra del final. */
  horizon: string;
  /** El contrato del dólar digital (USDC de Circle). */
  dolar: string;
  /** Quién lo emite. Lo que se le manda a esta cuenta se pierde. */
  emisor: string;
  /** El contrato de Circle que los lleva a otra red (TokenMessengerMinter). */
  puente: string;
  /** Del otro lado, en Base: el contrato del puente donde cualquiera puede terminar una entrega que quedó a medias. */
  terminaEnBase: string;
  /** Direcciones de Base que no son de nadie, en minúsculas: el propio dólar, que no acepta que le lleguen dólares, y los contratos del puente. */
  nuncaEnBase: readonly string[];
  /** Cuentas que ya se sabe que son de una casa de cambio. */
  casas: readonly string[];
}

export const DOLARES_DE_PRUEBA: Readonly<RedDeDolares> = /* @__PURE__ */ Object.freeze({
  nombre: "testnet",
  passphrase: Networks.TESTNET,
  servidores: ["https://soroban-testnet.stellar.org", "https://rpc.ankr.com/stellar_testnet_soroban"],
  horizon: "https://horizon-testnet.stellar.org",
  dolar: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  emisor: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  puente: "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
  terminaEnBase: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
  nuncaEnBase: [
    "0x036cbd53842c5426634e7929541ec2318f3dcf7e",
    "0x8fe6b999dc680ccfdd5bf7eb0974218be2542daa",
    "0xe737e5cebeeba77efe34d4aa090756590b1ce275",
    "0xb43db544e2c27092c107639ad201b3defabcf192",
  ],
  casas: [],
} as const);

export const DOLARES_DE_VERDAD: Readonly<RedDeDolares> = /* @__PURE__ */ Object.freeze({
  nombre: "mainnet",
  passphrase: Networks.PUBLIC,
  servidores: ["https://mainnet.sorobanrpc.com", "https://rpc.lightsail.network"],
  horizon: "https://horizon.stellar.org",
  dolar: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
  emisor: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  puente: "CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL",
  terminaEnBase: "0x81D40F21F12A8F0E3252Bccb954D722d4c464B64",
  nuncaEnBase: [
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    "0x28b5a0e9c621a5badaa536219b3a228c8168cf5d",
    "0x81d40f21f12a8f0e3252bccb954d722d4c464b64",
    "0xfd78ee919681417d192449715b2594ab58f5d002",
  ],
  casas: CASAS_CONOCIDAS,
} as const);

/** Un dólar, en la unidad más chica que guarda la red. */
export const UN_DOLAR = 10_000_000n;
/** Los números con que el puente conoce a cada red: Stellar, de donde salen, y Base, adonde llegan. */
export const STELLAR_EN_EL_PUENTE = 27;
export const BASE_EN_EL_PUENTE = 6;
/** Cada cuántos segundos cierra un bloque la red, si no lo dice ella (`ultimoBloque`, en `leer.ts`). Con esto se pasa de minutos a bloques. */
export const SEGUNDOS_POR_BLOQUE = 5;
