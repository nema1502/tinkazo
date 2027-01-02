/**
 * La firma de la cuenta que paga la llegada en Stellar. Es una cuenta chica, aparte de la de destino, que solo paga
 * comisiones: no tiene permiso sobre ningún dólar. Firma una sola cosa, la entrega de un mensaje de Circle por su
 * reenviador, y nada de afuera puede pedirle otra.
 */
import { bytesToHex } from "@noble/hashes/utils.js";
import { Account, Keypair, Operation, SorobanDataBuilder, StrKey, TransactionBuilder, type Transaction, xdr } from "@stellar/stellar-sdk/base";
import { NoSeFirma } from "./firma";
import { deHex } from "./octetos";
import type { RedDeLlegada } from "./redes";

/** Lo más que se ofrece por entrar en un bloque, aparte de los recursos, en stroops. La red cobra lo que piden ese día, no lo ofrecido. */
export const INCLUSION = 100_000;
/** Lo más que se paga por una llegada, en stroops: medio XLM. Lo normal son unas centésimas. */
export const TOPE_DE_LLEGADA = 5_000_000;

/** Lo que pide la red para una llegada, según su simulación. */
export interface Recursos {
  /** Lo que toca la operación, en base 64. */
  datos: string;
  /** El costo mínimo de los recursos, en stroops. */
  minimo: number;
}

/** Lo que se ofrece en total: los recursos con un sexto de más, por si el bloque que viene los encarece, y la inclusión. */
export const comisionDeLlegada = (minimo: number): number => Math.ceil((minimo * 7) / 6) + INCLUSION;

export interface LlegadaFirmada {
  numero: string;
  /** El sobre en base 64. */
  sobre: string;
  /** Cuándo deja de valer, en segundos de la red. */
  vence: number;
}

export class FirmanteDeLlegada {
  readonly cuenta: string;
  readonly #llave: Keypair;

  constructor(semilla: string, readonly red: RedDeLlegada) {
    if (!StrKey.isValidEd25519SecretSeed(semilla)) throw new NoSeFirma("llave");
    this.#llave = Keypair.fromSecret(semilla);
    this.cuenta = this.#llave.publicKey();
  }

  #armar(mensaje: string, comprobante: string, secuencia: string, vence: number, datos?: string): Transaction {
    const b = new TransactionBuilder(new Account(this.cuenta, secuencia), { fee: String(INCLUSION), networkPassphrase: this.red.frase }).addOperation(
      Operation.invokeContractFunction({
        contract: this.red.reenviador,
        function: "mint_and_forward",
        args: [xdr.ScVal.scvBytes(deHex(mensaje)), xdr.ScVal.scvBytes(deHex(comprobante))],
      }),
    );
    // El SDK suma lo de los recursos a la inclusión.
    if (datos) b.setSorobanData(datos);
    b.setTimebounds(0, vence);
    return b.build();
  }

  /** La misma llegada sin firmar, para que la red la simule. */
  paraSimular(mensaje: string, comprobante: string): string {
    return this.#armar(mensaje, comprobante, "0", 0).toXDR();
  }

  /** `simulada` es lo que pidió la red al simularla y `secuencia`, la última que usó la cuenta. */
  firmar(o: { mensaje: string; comprobante: string; secuencia: string; simulada: Recursos; vence: number }): LlegadaFirmada {
    if (!Number.isSafeInteger(o.vence) || o.vence <= 0) throw new NoSeFirma("vence");
    const total = comisionDeLlegada(o.simulada.minimo);
    if (total > TOPE_DE_LLEGADA) throw new NoSeFirma("comision");
    const datos = new SorobanDataBuilder(o.simulada.datos).setResourceFee(String(total - INCLUSION)).build().toXDR("base64");
    const tx = this.#armar(o.mensaje, o.comprobante, o.secuencia, o.vence, datos);
    if (Number(tx.fee) !== total) throw new NoSeFirma("comision");
    tx.sign(this.#llave);
    return { numero: bytesToHex(tx.hash()), sobre: tx.toXDR(), vence: o.vence };
  }
}
