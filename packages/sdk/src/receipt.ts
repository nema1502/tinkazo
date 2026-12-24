import { decodeProof, proofUrl, type Proof } from "../../../src/protocol/proof";
import { modoDelComprobante } from "../../../src/modos/turnos";
import { withMode } from "../../../src/modos/bandera";
import { TinkazoError } from "./errors";

/** Dónde se comprueba. El enlace lleva la lista después del `#`, y eso no llega a ningún servidor. */
export const SITE = "https://tinkazo.app";

/** El mismo enlace que arma la página, con el modo en que se cuenta (por persona, o como un orden). */
export async function receiptLink(proof: Proof, places: number): Promise<string> {
  return withMode(await proofUrl(proof, SITE), modoDelComprobante(proof.names, places, proof.prize ?? "", true));
}

/** Lee un comprobante: el enlace entero, o lo que va después del `#`. */
export async function readReceipt(receipt: string): Promise<Proof> {
  try {
    if (typeof receipt !== "string") throw new Error("not text");
    const hash = receipt.indexOf("#");
    return await decodeProof(hash < 0 ? receipt.trim() : receipt.slice(hash + 1).trim());
  } catch (e) {
    throw new TinkazoError("receipt-unreadable", "That is not a Tinkazo receipt, or it was cut.", "Copy the whole link, with everything that comes after the #.", {}, e);
  }
}
