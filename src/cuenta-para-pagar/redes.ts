/**
 * Las redes donde vive la cuenta para pagar, una fila por cada una (#486). La fábrica, la cuenta y la caja son las mismas en todas (`red.ts`): lo
 * que cambia es su número, su dólar y cómo se llama ese dólar adentro de la firma. Con una sola de las tres mal, la firma no vale.
 *
 * Lo que alguien autoriza en una red no sirve en otra. Cómo se cobra en cada una, con qué servidores y cuánto se espera lo sabe solo el servicio
 * (`workers/patrocinio/src/qr-pack/redes-cobro.ts`).
 */
import { DOLAR, RED } from "./red";

/** Las que se ofrecen para depositar, en el orden en que se muestran. */
export const REDES_DE_DEPOSITO = ["base", "polygon"] as const;
export type RedDeDeposito = (typeof REDES_DE_DEPOSITO)[number];
export type ClaveDeRed = RedDeDeposito | "base-de-prueba" | "polygon-de-prueba";

export interface RedDelDolar {
  clave: ClaveDeRed;
  /** Como lo dice la app de quien manda. */
  nombre: string;
  numero: number;
  /** El dólar de Circle, con 6 decimales. */
  dolar: string;
  /** Cómo se llama ese contrato adentro de la firma. En las de prueba es otro: con el equivocado, la firma no vale. */
  seLlama: "USD Coin" | "USDC";
  /** Con dinero de verdad. Las otras son para ensayar, y en Oficial no se aceptan. */
  deVerdad: boolean;
}

export const REDES: Readonly<Record<ClaveDeRed, Readonly<RedDelDolar>>> = Object.freeze({
  base: Object.freeze({ clave: "base", nombre: "Base", numero: 8453, dolar: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", seLlama: "USD Coin", deVerdad: true }),
  polygon: Object.freeze({ clave: "polygon", nombre: "Polygon", numero: RED, dolar: DOLAR, seLlama: "USD Coin", deVerdad: true }),
  "base-de-prueba": Object.freeze({ clave: "base-de-prueba", nombre: "Base de prueba", numero: 84532, dolar: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", seLlama: "USDC", deVerdad: false }),
  "polygon-de-prueba": Object.freeze({ clave: "polygon-de-prueba", nombre: "Polygon de prueba", numero: 80002, dolar: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582", seLlama: "USDC", deVerdad: false }),
});

/** La fila de una red. Sin decirla es Polygon, la única donde cobra el QR del banco. */
export const redDe = (clave?: ClaveDeRed): Readonly<RedDelDolar> => REDES[clave ?? "polygon"];

export const esRedDeDeposito = (x: unknown): x is RedDeDeposito => REDES_DE_DEPOSITO.some((r) => r === x);

/** La cuenta que se enlaza con el QR del banco, y la de los depósitos. Son dos cuentas de la misma huella: lo que manda otra persona nunca entra a la primera. */
export const CUENTA_DEL_QR = 0;
export const CUENTA_DEL_DEPOSITO = 1;
