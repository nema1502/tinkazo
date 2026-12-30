import { PROOF_VERSION, decodeFragment, decodeProof, encodeProof, type Proof } from "../../../src/protocol/proof";
import { canonicalList } from "../../../src/protocol/canonical";
import { modoDelComprobante } from "../../../src/modos/turnos";
import { withMode } from "../../../src/modos/bandera";
import { TinkazoError } from "./errors";

/** Dónde se comprueba. El enlace lleva la lista después del `#`, y eso no llega a ningún servidor. */
export const SITE = "https://tinkazo.app";

/** El mismo enlace que arma la página, con el modo en que se cuenta (por persona, o como un orden). */
export const receiptLink = async (proof: Proof, places: number): Promise<string> => linkOf(await encodeProof(proof), proof, places);

/** El enlace de un comprobante ya escrito, de lo que va después del `#`. */
export const linkOf = (fragment: string, proof: Proof, places: number): string =>
  withMode(`${SITE}/verificar.html#${fragment}`, modoDelComprobante(proof.names, places, proof.prize ?? "", true));

const SITE_HOSTS = [new URL(SITE).host, `www.${new URL(SITE).host}`];

/**
 * Si en un texto hay un enlace corto, el que el sitio comparte (`tinkazo.app/c/<id>#<clave>`). No lleva la lista: lo que tiene después del
 * `#` es la clave para abrirlo, y leído como comprobante parecía uno cortado.
 */
export const hasShortLink = (text: string): boolean =>
  text.split(/[\s"'<>()=]+/).some((word) => {
    if (word.length > 300 || !word.includes("/c/")) return false;
    try {
      const { host, pathname } = new URL(word.includes("://") ? word : `https://${word}`);
      return SITE_HOSTS.includes(host) && /^\/c\/[0-9A-Za-z]{8}(?![0-9A-Za-z])/.test(pathname);
    } catch {
      return false;
    }
  });

export const shortLink = (cause?: unknown): TinkazoError =>
  new TinkazoError("receipt-unreadable", "That is the short link of a receipt, and it does not carry the list.", "Open it in a browser, and when the page loads copy its whole address, with everything that comes after the #.", { reason: "short-link" }, cause);

/**
 * Si la lista de un comprobante está escrita como se sella, un nombre por renglón. La huella sola no lo dice: es la de todos los renglones
 * juntos, así que dos nombres pegados en uno dan la misma, y con un lugar menos quienes salen serían otras personas.
 */
export function writtenAsSealed(names: readonly string[]): boolean {
  const lines = canonicalList(names.join("\n"));
  return lines.length === names.length && lines.every((line, i) => line === names[i]);
}

/** El de un evento con varios sorteos. Los de después todavía no existen. */
const EVENT_VERSION = 3;

const otherVersion = (version: number): TinkazoError =>
  version === EVENT_VERSION
    ? new TinkazoError("receipt-unreadable", "This receipt covers an event with several draws.", "Open it at tinkazo.app. Here only the receipt of a single draw can be read.", { reason: "event" })
    : new TinkazoError("receipt-unreadable", "This receipt uses a newer version.", "Open it at tinkazo.app, or update this package.", { reason: "newer-version" });

/**
 * Lee un comprobante: el enlace entero, o lo que va después del `#`.
 *
 * Es la única puerta de entrada: comprobar, retomar, terminar, los códigos y el asistente pasan por acá. La versión se mira antes que nada,
 * porque uno de un evento o de una versión que todavía no existe puede traer también nombres y ronda, y no es un sorteo de estos.
 */
export async function readReceipt(receipt: string): Promise<Proof> {
  let version: unknown;
  try {
    if (typeof receipt !== "string") throw new Error("not text");
    const fragment = receipt.slice(receipt.indexOf("#") + 1).trim();
    version = ((await decodeFragment(fragment)) as { v?: unknown } | null)?.v;
    if (!(typeof version === "number" && version > PROOF_VERSION)) return await decodeProof(fragment);
  } catch (e) {
    if (typeof receipt === "string" && hasShortLink(receipt)) throw shortLink(e);
    throw new TinkazoError("receipt-unreadable", "That is not a Tinkazo receipt, or it was cut.", "Copy the whole link, with everything that comes after the #.", {}, e);
  }
  throw otherVersion(version);
}
