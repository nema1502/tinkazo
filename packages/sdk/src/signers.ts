import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { TinkazoError } from "./errors";
import type { Signer } from "./types";

/**
 * Los firmantes que trae el paquete. La llave vive adentro de la función que firma y en ningún otro lado: no es una propiedad, no
 * se guarda, y mostrar el firmante en la consola o pasarlo a JSON no la muestra.
 */

const own = new WeakSet<Signer>();
/** Si firma en el acto. Lo que pasa quien integra puede ser una billetera, y ahí una persona tiene que leer y aprobar. */
export const signsAtOnce = (signer: Signer): boolean => own.has(signer);

const signerOf = (keypair: Keypair): Signer => {
  const address = keypair.publicKey();
  const signer: Signer = Object.freeze({
    getAddress: () => address,
    signTransaction: async (xdr: string, { networkPassphrase }: { networkPassphrase: string; address: string }) => {
      const tx = TransactionBuilder.fromXDR(xdr, networkPassphrase);
      tx.sign(keypair);
      return tx.toXDR();
    },
  });
  own.add(signer);
  return signer;
};

/** Signs with a secret key that you hold. Read it from your secret store; Tinkazo does not keep it or print it. */
export function keySigner(secret: string): Signer {
  let keypair: Keypair;
  try {
    keypair = Keypair.fromSecret(secret);
  } catch {
    // Sin la causa: el mensaje original podría traer lo que se pasó.
    throw new TinkazoError("signer-failed", "That is not a Stellar secret key.", "It starts with S and has 56 characters.");
  }
  return signerOf(keypair);
}

/** A new account with a key that is lost when the program ends. Only for the test network. */
export const throwawaySigner = (): Signer => signerOf(Keypair.random());
