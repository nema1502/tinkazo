import type { WalletAdapter } from "../stellar/wallet-lite";

/**
 * Quién firma un pedido de la v3. Entra como dato: quien manda no sabe qué billetera hay detrás.
 *
 * Por ahora son dos, la cuenta de prueba y Varial. Las dos pagan su comisión y firman la transacción entera, así que la cuenta que
 * firma es también la que figura en el sello, y sin esa transacción el pedido no puede entrar de ninguna forma: cuando ella ya no puede,
 * se arma otra o se dice que no enseguida. Quien firme la autorización aparte, para que la mande otro, tiene que esperar hasta la hora
 * límite, porque la misma autorización puede entrar en otra transacción (docs/protocolo-v3.md §9.7).
 */
export interface Firmante {
  /** La cuenta que firma y paga. */
  readonly cuenta: string;
  /** Pide aprobar cada vez: se le pide una sola vez por toque, y nunca por algo que la persona no tocó. */
  readonly aMano: boolean;
  /** Firma una transacción armada, en XDR, y la devuelve firmada. No la manda. Si la persona dice que no, lanza. */
  firmar(sobre: string, passphrase: string): Promise<string>;
}

/**
 * El firmante de la billetera que está puesta, o null si todavía no sabe sellar la v3: la que manda por su cuenta. Quien llama lo
 * dice al armar la lista, antes del toque.
 */
export function firmanteDe(billetera: WalletAdapter | null): Firmante | null {
  const cuenta = billetera?.address ?? null;
  if (billetera === null || cuenta === null || (billetera as { readonly submitsItself?: unknown }).submitsItself === true) return null;
  return {
    cuenta,
    aMano: billetera.kind === "external",
    firmar: async (sobre, passphrase) => (await billetera.signTransaction(sobre, { networkPassphrase: passphrase, address: cuenta })).signedTxXdr,
  };
}
