/**
 * Lo que devuelve una billetera se mira antes de mandarlo: tiene que ser la misma transacción que se le pidió firmar, para la misma red, y con
 * la firma de la cuenta que entró. Hay billeteras que firman con la cuenta que tengan abierta, aunque no sea esa, y una que devolviera otra
 * cosa mandaría algo que nadie pidió.
 */
export const FIRMO_OTRA = "wallet-firmo-otra";
/** La billetera firmó, pero con otra cuenta u otra cosa: no es lo mismo que no haber aprobado, y se arregla de otra forma. */
export const firmoOtra = (e: unknown): boolean => e instanceof Error && e.message === FIRMO_OTRA;

export async function exigirLoPedido(pedido: string, firmado: string, passphrase: string, cuenta: string): Promise<void> {
  const { Keypair, TransactionBuilder } = await import("@stellar/stellar-sdk");
  let vale = false;
  let causa: unknown;
  try {
    const hash = TransactionBuilder.fromXDR(pedido, passphrase).hash(), vuelta = TransactionBuilder.fromXDR(firmado, passphrase), quien = Keypair.fromPublicKey(cuenta);
    // El hash cubre todo menos las firmas, y también la red.
    vale = iguales(vuelta.hash(), hash) && vuelta.signatures.some((f) => quien.verify(hash, f.signature));
  } catch (e) {
    causa = e;
  }
  if (!vale) throw new Error(FIRMO_OTRA, { cause: causa });
}

const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
