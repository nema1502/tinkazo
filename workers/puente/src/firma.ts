/**
 * La única firma de la cuenta de paso. Firma dos cosas y nada más: el permiso al mensajero de Circle sobre el dólar de
 * Circle, con tope, y el pase hacia la cuenta de destino por el reenviador de Circle. Quien llama dice qué y cuánto:
 * nunca pasa datos ya armados, y nadie de afuera puede pedir la firma de otra cosa.
 */
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { StrKey } from "@stellar/stellar-sdk/base";
import { TECHO_DE_GAS, revisarSobre } from "./lector";
import { DOLAR } from "./montos";
import { aHex, deHex } from "./octetos";
import { type ClaveDeRed, LLEGADAS, ORIGENES, type RedDeLlegada, type RedDeOrigen } from "./redes";
import { type Comision, datosDelPase, datosDelPermiso, numeroDe, sobreConFirma, sobreSinFirma } from "./sobre";

/** Lo más que se le deja tomar al mensajero de Circle, y por eso lo más que puede llevar un pase. */
export const TOPE_DEL_PERMISO = 1_000n * DOLAR;

export type Intencion = { que: "permiso" | "pase"; monto: bigint };

export interface Firmada {
  /** El número con el que la red la va a conocer. */
  numero: string;
  /** Lo que se manda, en hexadecimal. */
  cruda: string;
}

/** No se firmó. La palabra dice por qué y nunca lleva datos de la llave. */
export class NoSeFirma extends Error {
  constructor(readonly palabra: string) {
    super(`no-se-firma:${palabra}`);
    this.name = "NoSeFirma";
  }
}

export class FirmanteDeOrigen {
  /** La cuenta de paso, en minúsculas. */
  readonly cuenta: string;
  readonly red: RedDeOrigen;
  readonly llegada: RedDeLlegada;
  readonly #llave: Uint8Array;

  /** La red va por su nombre en la tabla: no se puede firmar para una que no esté en `redes.ts`. */
  constructor(llave: string, clave: ClaveDeRed, readonly destino: string, readonly topeDeComision: bigint) {
    if (!/^(?:0x)?[0-9a-fA-F]{64}$/.test(llave) || !secp256k1.utils.isValidSecretKey(deHex(llave))) throw new NoSeFirma("llave");
    if (!Object.hasOwn(ORIGENES, clave)) throw new NoSeFirma("red");
    this.red = ORIGENES[clave];
    this.llegada = LLEGADAS[this.red.etapa];
    if (!StrKey.isValidEd25519PublicKey(destino) || (this.llegada.destinoFijo !== null && destino !== this.llegada.destinoFijo)) throw new NoSeFirma("destino");
    this.#llave = deHex(llave);
    this.cuenta = aHex(keccak_256(secp256k1.getPublicKey(this.#llave, false).slice(1)).slice(12));
  }

  /** La llamada que corresponde a la intención, para que la red la simule antes de firmar. */
  llamada(i: Intencion): { a: string; datos: string } {
    const { a, datos } = this.#armar(i);
    return { a, datos: aHex(datos) };
  }

  #armar(i: Intencion): { a: string; datos: Uint8Array } {
    if (typeof i.monto !== "bigint" || i.monto <= 0n || i.monto > TOPE_DEL_PERMISO) throw new NoSeFirma("monto");
    switch (i.que) {
      case "permiso":
        return { a: this.red.dolar, datos: datosDelPermiso(this.red, i.monto) };
      case "pase":
        return { a: this.red.mensajero, datos: datosDelPase(this.red, this.llegada, this.destino, i.monto) };
      default:
        throw new NoSeFirma("intencion");
    }
  }

  /**
   * Null si lo firmado dice exactamente lo pedido. Se corre también antes de cada envío, con lo que salió del libro. Ahí
   * `topeDeComision` es el que se firmó: el de hoy puede ser más bajo, y eso no quiere decir que alguien haya cambiado lo guardado.
   */
  revisar(f: Firmada, i: Intencion, nonce: number, topeDeComision = this.topeDeComision): string | null {
    return revisarSobre(f.cruda, f.numero, { red: this.red, llegada: this.llegada, cuenta: this.cuenta, destino: this.destino, que: i.que, monto: i.monto, nonce, topeDeComision });
  }

  firmar(i: Intencion, c: Comision): Firmada {
    const { a, datos } = this.#armar(i);
    if (!Number.isSafeInteger(c.nonce) || c.nonce < 0 || c.gas <= 0n || c.gas > TECHO_DE_GAS[i.que] || c.propina < 0n || c.propina > c.tope || c.tope > this.topeDeComision) throw new NoSeFirma("comision");
    const resumen = keccak_256(sobreSinFirma(this.red.cadena, c, a, datos));
    // `prehash` apagado: el resumen de esta red es keccak, no el que la librería haría sola.
    const s = secp256k1.Signature.fromBytes(secp256k1.sign(resumen, this.#llave, { prehash: false, format: "recovered" }), "recovered");
    const bytes = sobreConFirma(this.red.cadena, c, a, datos, { paridad: s.recovery as number, r: s.r, s: s.s });
    const firmada = { numero: numeroDe(bytes), cruda: aHex(bytes) };
    const mal = this.revisar(firmada, i, c.nonce);
    if (mal) throw new NoSeFirma(`releida-${mal}`);
    return firmada;
  }
}
