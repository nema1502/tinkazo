/**
 * La llave de la cuenta de quien gana, que sale del secreto que devuelve su huella.
 *
 *   semilla = HKDF-SHA256(secreto de 32 bytes, sal, texto, 32 bytes)
 *   cuenta  = la llave pública ed25519 (RFC 8032) de esa semilla
 *
 * NADA DE ESTE CÁLCULO SE CAMBIA NUNCA, ni la sal, ni el texto, ni el largo. La cuenta no está anotada en ningún lado: se vuelve a calcular
 * cada vez. Con un byte distinto, la misma huella abre otra cuenta, vacía, y el dinero de la primera no lo alcanza nadie. Un cálculo nuevo es
 * otra versión, con otro nombre, que convive con esta. Los vectores están en `docs/vectores-dinero.json`.
 *
 * El secreto tampoco es siempre el mismo: lo da la huella según a qué dirección está atada y qué se le pide. Por eso esos dos datos están acá, con
 * la misma regla, y quien le pide el secreto a la huella los toma de acá. La huella se pide siempre con `userVerification: "required"`: hay
 * aparatos que dan otro secreto cuando no comprueban a la persona.
 *
 * El secreto y la semilla no se escriben en un error ni en un registro, y no se guardan. Los dos son bytes que se pisan con ceros, y los pisa
 * quien llama: el secreto con `pisar`, y la llave con `borrar`, siempre en un `finally`. Lo que copian adentro el motor del navegador y las
 * cuentas de la firma no se puede pisar desde acá.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { StrKey } from "@stellar/stellar-sdk/base";

/** A qué dirección está atada la huella (el RP ID): el nombre completo, que ninguna otra página puede pedir. Fijo para siempre. */
export const LUGAR_DE_LA_HUELLA = "dinero.tinkazo.app";
/** Lo que se le pide a la huella (`prf.eval.first`), en ASCII, con `pedidoALaHuella`. No se traduce. Fijo para siempre. */
export const PEDIDO_A_LA_HUELLA = "tinkazo dinero huella v1";
/** La sal y el texto del cálculo, en ASCII. Fijos para siempre. */
export const SAL_DE_LA_LLAVE = "tinkazo dinero sal v1";
export const TEXTO_DE_LA_LLAVE = "tinkazo dinero v1";
const LARGO = 32;

/** Pisa unos bytes con ceros. */
export function pisar(...bytes: Uint8Array[]): void {
  for (const b of bytes) b.fill(0);
}

/** Los bytes de un texto ASCII, uno por letra. */
const ascii = (texto: string): Uint8Array => Uint8Array.from(texto, (letra) => letra.charCodeAt(0));

/** Los bytes de `prf.eval.first`. Cada vez son nuevos: nadie los puede cambiar para el que sigue. */
export const pedidoALaHuella = (): Uint8Array => ascii(PEDIDO_A_LA_HUELLA);

/** Exige 32 bytes que no sean todos ceros: un secreto ya pisado daría a todo el mundo la misma cuenta. El error nunca dice qué recibió. */
function exigirSecreto(secreto: Uint8Array): void {
  if (!ArrayBuffer.isView(secreto) || secreto.BYTES_PER_ELEMENT !== 1 || secreto.length !== LARGO) {
    throw new Error("dinero: el secreto no son 32 bytes");
  }
  if (secreto.every((b) => b === 0)) throw new Error("dinero: el secreto está vacío");
}

/** La semilla ed25519 que sale de un secreto. Quien la recibe la pisa: para firmar alcanza con `llaveDe`. */
export function semillaDe(secreto: Uint8Array): Uint8Array {
  exigirSecreto(secreto);
  return hkdf(sha256, secreto, ascii(SAL_DE_LA_LLAVE), ascii(TEXTO_DE_LA_LLAVE), LARGO);
}

/** La llave de una cuenta. La semilla vive en un campo privado: no sale al convertirla en texto, ni en JSON, ni al copiarla. */
export class Llave {
  readonly direccion: string;
  readonly #semilla: Uint8Array;
  #viva = true;

  /** Se queda con estos mismos bytes, sin copiarlos: `borrar` los pisa. */
  constructor(semilla: Uint8Array) {
    this.#semilla = semilla;
    this.direccion = StrKey.encodeEd25519PublicKey(ed25519.getPublicKey(semilla));
  }

  /** La firma de los 32 bytes de una transacción. */
  firmar(hash: Uint8Array): Uint8Array {
    if (!this.#viva) throw new Error("dinero: la llave ya se borró");
    return ed25519.sign(hash, this.#semilla);
  }

  /** Pisa la semilla con ceros. Después no firma más. Se puede llamar dos veces. */
  borrar(): void {
    this.#viva = false;
    pisar(this.#semilla);
  }
}

/** La llave de la cuenta que sale de un secreto. No pisa el secreto: eso lo hace quien llama. */
export function llaveDe(secreto: Uint8Array): Llave {
  return new Llave(semillaDe(secreto));
}
