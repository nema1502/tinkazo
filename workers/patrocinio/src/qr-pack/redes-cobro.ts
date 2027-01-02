/**
 * Cómo se cobra en cada red: con qué servidores, cuánto se espera y cuánto se ofrece de comisión. Lo que también sabe la página (el número, el
 * dólar) está en `src/cuenta-para-pagar/redes.ts`.
 *
 * **Nada va contado en bloques.** Base saca cinco por segundo y Polygon uno cada dos: diez bloques no quieren decir lo mismo en las dos.
 *
 * Nada de acá se cambia con una variable.
 */
import { type ClaveDeRed, REDES, type RedDelDolar } from "../../../../src/cuenta-para-pagar/redes";
import { type RedDeOrigen, ORIGENES } from "../../../puente/src/redes";

const SEGUNDO = 1_000;
const MINUTO = 60 * SEGUNDO;
const GWEI = 10n ** 9n;
const ETER = 10n ** 18n;

/**
 * Cuándo se da por cobrado. `firme`: su bloque ya no se deshace. `seguro`: ya lo escribió en la red de abajo. `segundos`: tiene tantos encima, y
 * cuando quede firme se vuelve a mirar.
 */
export type Firmeza = { que: "firme" } | { que: "seguro" } | { que: "segundos"; cuantos: number };

export interface OtraMoneda {
  que: string;
  contrato: string;
  decimales: number;
}

export interface RedDelCobro extends Readonly<RedDelDolar> {
  rpc: readonly string[];
  /** Cada cuánto saca un bloque: solo para pasar a bloques un rato que va en segundos. */
  bloqueMs: number;
  /** Cuánto puede quedar atrás un servidor antes de que no cuente. */
  alDiaMs: number;
  /** Cuánto se espera a que otro servidor vea un aviso que vio uno solo. */
  esperaMs: number;
  firmeza: (monto: number) => Firmeza;
  /** Cuánto se espera antes de mandar otra vez, con más comisión, una que no entró. */
  reemplazarMs: number;
  /** Lo más que se ofrece por unidad de gas, y con un cobro que espera hace más de media hora. */
  tope: bigint;
  topeConEspera: bigint;
  propinaMinima: bigint;
  /** La comisión que le queda a la cuenta que cobra: con menos de la primera sale un correo, y con menos de la segunda se cierra esa red. */
  comisionAvisa: bigint;
  comisionCierra: bigint;
  moneda: string;
  /** El puente lleva lo que entra a la caja. Donde no llega todavía se vacía a mano, así que tiene tope y se compara con lo cobrado. */
  laVaciaElPuente: boolean;
  /** Con menos que esto para completar lo que descuenta una app, sale un correo. En millonésimas de dólar. */
  fondoAvisa: number;
  /** Otros dólares que alguien puede mandar por error a la misma dirección. No se cobran: se miran para decirle dónde quedaron. */
  otras: readonly OtraMoneda[];
}

/** Hasta cuánto se entrega con unos segundos encima. Más que esto espera al bloque seguro. */
const HASTA_ACA_RAPIDO = 20_000_000;
const enBase = (monto: number): Firmeza => (monto <= HASTA_ACA_RAPIDO ? { que: "segundos", cuantos: 10 } : { que: "seguro" });
const siempreFirme = (): Firmeza => ({ que: "firme" });

const DE_POLYGON = {
  bloqueMs: 2 * SEGUNDO,
  alDiaMs: 10 * MINUTO,
  esperaMs: 30 * MINUTO,
  firmeza: siempreFirme,
  reemplazarMs: 30 * SEGUNDO,
  tope: 1_000n * GWEI,
  topeConEspera: 1_000n * GWEI,
  propinaMinima: 25n * GWEI,
  comisionAvisa: 5n * ETER,
  comisionCierra: ETER,
  moneda: "POL",
  laVaciaElPuente: true,
  fondoAvisa: 1_000_000,
} as const;
const DE_BASE = {
  bloqueMs: 200,
  alDiaMs: MINUTO,
  esperaMs: 30 * MINUTO,
  firmeza: enBase,
  reemplazarMs: 20 * SEGUNDO,
  tope: GWEI / 20n,
  topeConEspera: GWEI / 5n,
  propinaMinima: GWEI / 1_000n,
  comisionAvisa: ETER / 2_000n,
  comisionCierra: ETER / 5_000n,
  moneda: "ETH",
  laVaciaElPuente: false,
  fondoAvisa: 2_000_000,
} as const;

export const COBROS: Readonly<Record<ClaveDeRed, RedDelCobro>> = Object.freeze({
  base: Object.freeze({
    ...REDES.base,
    ...DE_BASE,
    // Públicos y sin clave, de empresas distintas. Los cuatro contestan cien saldos en una pregunta.
    rpc: ["https://base-rpc.publicnode.com", "https://mainnet.base.org", "https://base.drpc.org", "https://gateway.tenderly.co/public/base"],
    otras: [
      { que: "USDT", contrato: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2", decimales: 6 },
      { que: "USDbC", contrato: "0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA", decimales: 6 },
    ],
  }),
  polygon: Object.freeze({
    ...REDES.polygon,
    ...DE_POLYGON,
    rpc: ORIGENES.polygon.rpc,
    otras: [
      { que: "USDT", contrato: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", decimales: 6 },
      { que: "USDC.e", contrato: "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", decimales: 6 },
    ],
  }),
  "base-de-prueba": Object.freeze({ ...REDES["base-de-prueba"], ...DE_BASE, rpc: ["https://sepolia.base.org", "https://base-sepolia-rpc.publicnode.com", "https://base-sepolia.drpc.org"], otras: [] }),
  "polygon-de-prueba": Object.freeze({ ...REDES["polygon-de-prueba"], ...DE_POLYGON, rpc: ["https://rpc-amoy.polygon.technology", "https://polygon-amoy-bor-rpc.publicnode.com", "https://polygon-amoy.drpc.org"], otras: [] }),
});

/** Lo que se ofrece por unidad de gas con el precio de ahora: lo que pide la red, un cuarto más por si sube, y la propina. */
export const loQueSeOfrece = (precio: { base: bigint; propina: bigint }): bigint => precio.base + precio.base / 4n + precio.propina;

/** La fila de una red, o nada si es de prueba y se está con dinero de verdad. Es la única puerta a las filas de prueba. */
export function redDelCobro(clave: ClaveDeRed, oficial: boolean): RedDelCobro {
  const red = COBROS[clave];
  if (oficial && !red.deVerdad) throw new Error("red-de-prueba");
  return red;
}

const CERO = `0x${"0".repeat(40)}`;
/** La misma red como la lee `OrigenPorRpc`, que es del puente. Acá no se usa nada de Circle: sus contratos van en cero para que no sirvan. */
export const comoOrigen = (r: RedDelCobro): RedDeOrigen => ({
  etapa: r.deVerdad ? "mainnet" : "testnet",
  nombre: r.nombre,
  cadena: r.numero,
  dominio: -1,
  dolar: r.dolar.toLowerCase(),
  mensajero: CERO,
  acunador: CERO,
  rpc: r.rpc,
  comisionEnDolares: false,
  resto: 0n,
  propinaMinima: r.propinaMinima,
  topeDeComision: r.topeConEspera,
});
