/**
 * Lee el pago de un premio que el panel armó y le manda a la sala al apartarlo (issue 804). La sala lo necesita entero, y no solo su
 * huella, para saber después si todavía puede entrar en la red: hasta qué hora vale, qué cuenta paga y con qué secuencia. La huella la
 * calcula ella. Sin firmar alcanza: las firmas no la cambian. No firma ni manda nada, y nunca lanza.
 */
import { FeeBumpTransaction, Networks, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { esCuentaValida } from "./logica";

/** Quién emite el dólar digital en cada red. Una prueba lo compara con el del sitio. */
export const USDC_DE_LA_RED = {
  mainnet: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  testnet: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
} as const;

export type RedDelPago = keyof typeof USDC_DE_LA_RED;

const PASSPHRASE: Record<RedDelPago, string> = { mainnet: Networks.PUBLIC, testnet: Networks.TESTNET };

/** Lo que hace falta para saber si un pago todavía puede entrar. */
export interface LimiteDelPago {
  /** La cuenta que paga. */
  origen: string;
  /** La secuencia con que va: entrar en la red la gasta, también si falla. */
  secuencia: string;
  /** Su hora límite (Unix, segundos): en un bloque que cierra después ya no entra. */
  vence: number;
}

/** El monto de un pago en stroops, como lo escribe el archivo de la campaña, o `null` si no tiene su forma. */
function enStroops(monto: string): string | null {
  const m = /^(\d{1,13})\.(\d{7})$/.exec(monto);
  return m ? BigInt(`${m[1]}${m[2]}`).toString() : null;
}

type OperacionDelPago = Transaction["operations"][number];
/** Si esa operación es un pago en el dólar digital de la red, desde la misma cuenta de la transacción. */
const esPagoEnDolares = (op: OperacionDelPago, red: RedDelPago): op is Extract<OperacionDelPago, { type: "payment" }> =>
  op.type === "payment" && op.source === undefined && op.asset.getCode() === "USDC" && op.asset.getIssuer() === USDC_DE_LA_RED[red];

/**
 * Si esa transacción, como la devuelve un nodo, le pagó a `destino` el `monto` de un premio (stroops, en texto) en el dólar digital de esa
 * red. La pudo armar cualquier billetera: puede llevar otras operaciones, venir envuelta en otra o pagar en nombre de otra cuenta. Nunca lanza.
 */
export function pagaEsePremio(sobre: unknown, { red, destino, monto }: { red: RedDelPago; destino: string | null; monto: string | null }): boolean {
  if (typeof sobre !== "string" || destino === null || monto === null) return false;
  try {
    const t = TransactionBuilder.fromXDR(sobre, PASSPHRASE[red]);
    const { operations, source } = t instanceof FeeBumpTransaction ? t.innerTransaction : t;
    return operations.some(
      (op) =>
        op.type === "payment" &&
        op.destination === destino &&
        (op.source ?? source) !== destino &&
        op.asset.getCode() === "USDC" &&
        op.asset.getIssuer() === USDC_DE_LA_RED[red] &&
        enStroops(op.amount) === BigInt(monto).toString(),
    );
  } catch {
    return false;
  }
}

/**
 * El pago de un premio, o `null` si no es exactamente eso: un solo pago a `destino` por `monto` (stroops, en texto, quizás con ceros
 * adelante, que el archivo de la campaña los acepta), en el dólar digital de esa red, y a lo sumo uno más, a otra cuenta, que es el costo
 * del envío. El costo no pasa de `costoMaximo` (stroops), salvo que sea, exacto, el de mandar un premio (`costoDelPremio`): con cualquier
 * otro número, adentro podría ir otro premio que la sala no vería salir. Quien paga
 * no puede ser quien recibe: un pago así entra bien y no mueve nada, y el premio quedaría mandado. Con hora límite: uno sin ella puede
 * entrar siempre.
 */
export function leerPagoArmado(sobre: string, red: RedDelPago, destino: string, monto: string, costoMaximo: bigint, costoDelPremio: bigint | null = null): (LimiteDelPago & { tx: string }) | null {
  try {
    const t = TransactionBuilder.fromXDR(sobre, PASSPHRASE[red]);
    if (t instanceof FeeBumpTransaction || !esCuentaValida(t.source) || t.source === destino) return null;
    const [premio, costo, ...demas] = t.operations;
    if (!premio || demas.length > 0) return null;
    if (!esPagoEnDolares(premio, red) || premio.destination !== destino || enStroops(premio.amount) !== BigInt(monto).toString()) return null;
    if (costo) {
      if (!esPagoEnDolares(costo, red) || costo.destination === destino) return null;
      const cuesta = enStroops(costo.amount);
      if (cuesta === null || (BigInt(cuesta) > costoMaximo && BigInt(cuesta) !== costoDelPremio)) return null;
    }
    const vence = Number(t.timeBounds?.maxTime ?? 0);
    if (!Number.isSafeInteger(vence) || vence <= 0) return null;
    const tx = Array.from(t.hash(), (b) => b.toString(16).padStart(2, "0")).join("");
    return { tx, origen: t.source, secuencia: BigInt(t.sequence).toString(), vence };
  } catch {
    return null;
  }
}
