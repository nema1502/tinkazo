/**
 * La única firma de la cuenta que cobra. Firma una cosa y nada más: cobrar pagos que alguien ya autorizó con su huella, varios juntos.
 *
 * No recibe direcciones ni montos sueltos: recibe lo que está guardado en la base (`Cobro`), y antes de soltar lo firmado lo vuelve a abrir
 * `lector-cobro.ts`, que no usa nada de acá. Si roban esta llave, se llevan la comisión: cada pago dice a dónde va, y va firmado por su dueña.
 */
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { aHex, deHex, resumen } from "../../../../src/cuenta-para-pagar/abi";
import { llamadaDeCobrar } from "../../../../src/cuenta-para-pagar/autorizacion";
import { llamadaDeAbrir } from "../../../../src/cuenta-para-pagar/direccion";
import { DOLAR, FABRICA, RED, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { type Comision, numeroDe, sobreConFirma, sobreSinFirma } from "../../../puente/src/sobre";
import { type PagoEnBase, revisarCobro } from "./lector-cobro";
import { type Llamada, juntas } from "./varias";

/** Un pago para cobrar, como está en la base. */
export interface Cobro extends PagoEnBase {
  que: "compra" | "salida";
  id: string;
  duenos: string[];
  /** La cuenta todavía no existe: se abre en la misma transacción. */
  abrir: boolean;
  numero: string;
  firma: string;
}

/** La cuenta de una llave, en minúsculas, o null si no es una llave. */
export function cuentaDeLaLlave(llave: string): string | null {
  if (!/^(?:0x)?[0-9a-fA-F]{64}$/.test(llave)) return null;
  const b = deHex(llave);
  return secp256k1.utils.isValidSecretKey(b) ? aHex(resumen(secp256k1.getPublicKey(b, false).slice(1)).slice(12)) : null;
}

/** Las llamadas de un cobro: abrir la cuenta si hace falta, y mover lo autorizado. */
export function llamadasDe(cobros: readonly Cobro[]): { llamadas: Llamada[]; lugares: number[] } {
  const llamadas: Llamada[] = [];
  const abiertas = new Set<string>();
  const lugares = cobros.map((c) => {
    if (c.abrir && !abiertas.has(c.cuenta)) llamadas.push({ a: FABRICA, datos: llamadaDeAbrir(c.duenos) });
    abiertas.add(c.cuenta);
    return llamadas.push({ a: DOLAR, datos: llamadaDeCobrar(c, c.firma) }) - 1;
  });
  return { llamadas, lugares };
}

export class FirmanteDeCobros {
  readonly #llave: Uint8Array;
  readonly cuenta: string;

  constructor(
    llave: string,
    private readonly topeDeComision: bigint,
  ) {
    const cuenta = cuentaDeLaLlave(llave);
    if (!cuenta) throw new Error("no-se-firma:llave");
    this.cuenta = cuenta;
    this.#llave = deHex(llave);
  }

  /** `enBase` lee otra vez cada pago por su número: lo firmado se compara con eso, no con lo que se pasó. */
  firmar(cobros: readonly Cobro[], c: Comision, enBase: (numero: string) => PagoEnBase | null): { hash: string; cruda: string } {
    const datos = juntas(llamadasDe(cobros).llamadas);
    const firmado = secp256k1.Signature.fromBytes(secp256k1.sign(resumen(sobreSinFirma(RED, c, VARIAS, datos)), this.#llave, { prehash: false, format: "recovered" }), "recovered");
    const b = sobreConFirma(RED, c, VARIAS, datos, { paridad: firmado.recovery as number, r: firmado.r, s: firmado.s });
    const envio = { hash: numeroDe(b), cruda: aHex(b) };
    const mal = this.revisar(envio, c.nonce, cobros.length, enBase);
    if (mal) throw new Error(`no-se-firma:${mal}`);
    return envio;
  }

  /** Null si esa transacción hace exactamente lo que dice la base. Se corre también antes de cada envío. */
  revisar(envio: { hash: string; cruda: string }, turno: number, cuantos: number, enBase: (numero: string) => PagoEnBase | null): string | null {
    return revisarCobro(envio, { cuenta: this.cuenta, turno, cuantos, topeDeComision: this.topeDeComision, enBase });
  }
}
