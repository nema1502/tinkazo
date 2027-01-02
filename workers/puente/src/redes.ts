/**
 * Las redes que conoce el puente, con cada número y su fuente oficial al lado. Una red de origen más es una fila más en
 * `ORIGENES`: la máquina no se toca.
 *
 * Nada de acá se cambia con una variable del servicio. Un contrato, un dominio o un reenviador equivocado deja el dinero
 * trabado para siempre: https://developers.circle.com/cctp/references/stellar
 */

export type Etapa = "testnet" | "mainnet";

/** Una red de donde salen los dólares. Las direcciones van en minúsculas y con `0x`. */
export interface RedDeOrigen {
  etapa: Etapa;
  nombre: string;
  /** El número de la cadena, que va adentro de cada firma: lo firmado para una red no vale en otra. */
  cadena: number;
  /** El número de la red en el puente de Circle. */
  dominio: number;
  /** El dólar de Circle en esa red, con seis decimales. */
  dolar: string;
  /** TokenMessengerV2, el mensajero de Circle: el único que puede tomar los dólares y el único al que se le pide un pase. */
  mensajero: string;
  /** TokenMinterV2, el acuñador de Circle: adonde van los dólares al quemarlos. Lo dice `localMinter()` del mensajero. */
  acunador: string;
  /** Los servidores, en orden. Las preguntas que deciden algo van a todos. */
  rpc: readonly string[];
  /** En esta red la comisión se paga con los mismos dólares que se mueven. */
  comisionEnDolares: boolean;
  /** Lo que siempre queda sin mover, en la unidad del dólar de la red (seis decimales). */
  resto: bigint;
  /** La propina mínima por unidad de gas que la red pide para tomar una transacción. */
  propinaMinima: bigint;
  /** Lo máximo que se firma por unidad de gas si no se configura otra cosa. */
  topeDeComision: bigint;
}

/** La red adonde llegan: Stellar, con los contratos de Circle. */
export interface RedDeLlegada {
  etapa: Etapa;
  /** El nombre de la red que entra en cada firma de Stellar. */
  frase: string;
  dominio: number;
  /** CctpForwarder: recibe lo acuñado y lo entrega en la misma operación a la cuenta que dice el aviso. */
  reenviador: string;
  /** TokenMessengerMinter: quien atiende el mensaje en Stellar. */
  acunador: string;
  /** MessageTransmitter: comprueba el comprobante y anota los que ya se usaron. */
  transmisor: string;
  /** Quien emite el dólar de Circle en Stellar y el contrato de ese dólar. */
  emisorDolar: string;
  dolar: string;
  rpc: readonly string[];
  /** El servicio de Circle que firma los comprobantes. */
  circle: string;
  /** La única cuenta de destino que se acepta en esta red, o null si la elige la configuración (solo en la de prueba). */
  destinoFijo: string | null;
}

const GWEI = 1_000_000_000n;

const congelar = <T extends object>(x: T): Readonly<T> => Object.freeze(x);

export const ORIGENES = congelar({
  polygon: congelar<RedDeOrigen>({
    etapa: "mainnet",
    nombre: "Polygon",
    // https://docs.polygon.technology/pos/reference/rpc-endpoints/
    cadena: 137,
    // https://developers.circle.com/cctp/concepts/supported-chains-and-domains
    dominio: 7,
    // https://developers.circle.com/stablecoins/usdc-contract-addresses
    dolar: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
    // https://developers.circle.com/cctp/references/contract-addresses
    mensajero: "0x28b5a0e9c621a5badaa536219b3a228c8168cf5d",
    acunador: "0xfd78ee919681417d192449715b2594ab58f5d002",
    // Públicos y sin clave, de empresas distintas. Uno que se queda atrás no cuenta (`origen.ts`).
    rpc: ["https://polygon-bor-rpc.publicnode.com", "https://rpc-mainnet.matic.quiknode.pro", "https://gateway.tenderly.co/public/polygon", "https://polygon.drpc.org"],
    comisionEnDolares: false,
    resto: 0n,
    // 25 gwei: https://docs.polygon.technology/tools/gas/polygon-gas-station
    propinaMinima: 25n * GWEI,
    // La base está fija en 250 gwei. Con el margen se firma hasta unos 340, y esto deja lugar a varios reemplazos.
    topeDeComision: 1_000n * GWEI,
  }),
  "arc-de-prueba": congelar<RedDeOrigen>({
    etapa: "testnet",
    nombre: "Arc de prueba",
    // https://docs.arc.io/arc/references/connect-to-arc
    cadena: 5_042_002,
    dominio: 26,
    // El mismo saldo se ve con 6 decimales en este contrato y con 18 como moneda de la red.
    dolar: "0x3600000000000000000000000000000000000000",
    mensajero: "0x8fe6b999dc680ccfdd5bf7eb0974218be2542daa",
    acunador: "0xb43db544e2c27092c107639ad201b3defabcf192",
    // https://docs.arc.io/arc/references/rpc-endpoints
    rpc: ["https://rpc.testnet.arc.io", "https://rpc.drpc.testnet.arc.io", "https://rpc.quicknode.testnet.arc.io"],
    comisionEnDolares: true,
    resto: 500_000n,
    // La red no pide propina: https://docs.arc.io/arc/references/gas-and-fees
    propinaMinima: 1n * GWEI,
    // La base mínima es de 20 gwei.
    topeDeComision: 400n * GWEI,
  }),
});

export type ClaveDeRed = keyof typeof ORIGENES;

/** Los contratos de Circle en Stellar: https://developers.circle.com/cctp/references/stellar-contracts */
export const LLEGADAS: Readonly<Record<Etapa, Readonly<RedDeLlegada>>> = congelar({
  mainnet: congelar<RedDeLlegada>({
    etapa: "mainnet",
    frase: "Public Global Stellar Network ; September 2015",
    dominio: 27,
    reenviador: "CBZL2IH7F6BIDAA3WBNXYKIXSATJGMSW7K5P5MJ6STX5RXN47TZJDF5T",
    acunador: "CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL",
    transmisor: "CACMENFFJPJMSDAJQLX4R7K3SFZIW2LJSE3R2UMLGSWHFHS353FVXAZV",
    // https://www.circle.com/.well-known/stellar.toml
    emisorDolar: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    dolar: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
    rpc: ["https://mainnet.sorobanrpc.com", "https://rpc.lightsail.network"],
    // https://developers.circle.com/cctp/references/technical-guide
    circle: "https://iris-api.circle.com",
    // La cuenta de cobros de Tinkazo (CUENTA_COBROS en workers/patrocinio/wrangler.toml).
    destinoFijo: "GDMIGGM2J7GL24JL3UB5DLSTMMWFP5XTE3SDTTDZSPUFH7VMKFINKAO6",
  }),
  testnet: congelar<RedDeLlegada>({
    etapa: "testnet",
    frase: "Test SDF Network ; September 2015",
    dominio: 27,
    reenviador: "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
    acunador: "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
    transmisor: "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY",
    emisorDolar: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    dolar: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    rpc: ["https://soroban-testnet.stellar.org", "https://rpc.ankr.com/stellar_testnet_soroban"],
    circle: "https://iris-api-sandbox.circle.com",
    destinoFijo: null,
  }),
});

/** La fila de una red de origen, o null si no está en la tabla. */
export function origenDe(clave: string): Readonly<RedDeOrigen> | null {
  return Object.hasOwn(ORIGENES, clave) ? ORIGENES[clave as ClaveDeRed] : null;
}
