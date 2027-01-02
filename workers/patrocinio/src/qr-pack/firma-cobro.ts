/**
 * La única firma de la cuenta que cobra. Firma una cosa y nada más: cobrar pagos que alguien ya autorizó con su huella, varios juntos. Cuando a uno
 * le falta lo que descontó la app de quien pagó, lo pone el fondo (`fondo.ts`) en esa misma transacción, que va sola y se deshace entera si algo falla.
 *
 * No recibe direcciones ni montos sueltos: recibe lo que está guardado en la base (`Cobro`), y antes de soltar lo firmado lo vuelve a abrir
 * `lector-cobro.ts`, que no usa nada de acá. Si roban esta llave, se llevan la comisión y el
 * fondo para completar: cada pago dice a dónde va, y va firmado por su dueña.
 */
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { aHex, deHex, resumen } from "../../../../src/cuenta-para-pagar/abi";
import { llamadaDeCobrar } from "../../../../src/cuenta-para-pagar/autorizacion";
import { llamadaDeAbrir } from "../../../../src/cuenta-para-pagar/direccion";
import { FABRICA, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { type ClaveDeRed, redDe } from "../../../../src/cuenta-para-pagar/redes";
import { type Comision, numeroDe, sobreConFirma, sobreSinFirma } from "../../../puente/src/sobre";
import { cuentaDelFondo, juntasONada, llamadaDeAbrirElFondo, llamadaDeMandar } from "./fondo";
import { type PagoEnBase, TECHO_QUE_SE_PONE, revisarCobro } from "./lector-cobro";
import { type Llamada, juntas } from "./varias";

/** Un pago para cobrar, como está en la base. */
export interface Cobro extends PagoEnBase {
  que: "compra" | "salida";
  id: string;
  duenos: string[];
  /** Cuál de las cuentas de esa huella es. */
  cual: number;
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

/** Las llamadas de un cobro: abrir la cuenta si hace falta, poner lo que falta y mover lo autorizado. `lugares`: dónde quedó cada pago. */
export function llamadasDe(cobros: readonly Cobro[]): { llamadas: Llamada[]; lugares: number[] } {
  const llamadas: Llamada[] = [];
  const abiertas = new Set<string>();
  const lugares = cobros.map((c) => {
    const { dolar } = redDe(c.red);
    if (c.abrir && !abiertas.has(c.cuenta)) llamadas.push({ a: FABRICA, datos: llamadaDeAbrir(c.duenos, c.cual) });
    abiertas.add(c.cuenta);
    if (c.pone !== null) llamadas.push({ a: dolar, datos: llamadaDeMandar(c.cuenta, c.pone) });
    return llamadas.push({ a: dolar, datos: llamadaDeCobrar(c, c.firma) }) - 1;
  });
  return { llamadas, lugares };
}

export class FirmanteDeCobros {
  readonly #llave: Uint8Array;
  readonly cuenta: string;
  /** La cuenta nuestra que pone lo que falta. */
  readonly fondo: string;

  constructor(
    llave: string,
    private readonly topeDeComision: bigint,
    readonly red: ClaveDeRed = "polygon",
    /** Lo más que se pone en una compra, en millonésimas. */
    readonly perdona = 0,
  ) {
    const cuenta = cuentaDeLaLlave(llave);
    if (!cuenta) throw new Error("no-se-firma:llave");
    this.cuenta = cuenta;
    this.fondo = cuentaDelFondo(cuenta);
    this.#llave = deHex(llave);
  }

  /**
   * A quién se le manda y con qué. Varios pagos van juntos y cada uno puede fallar solo. Uno que completamos lo hace el fondo, todo o nada. Sin
   * ninguno, es abrir el fondo.
   */
  envio(cobros: readonly Cobro[]): ReturnType<typeof llamadasDe> & { a: string; datos: Uint8Array } {
    const l = llamadasDe(cobros);
    if (!cobros.length) return { ...l, a: FABRICA, datos: llamadaDeAbrirElFondo(this.cuenta) };
    return cobros.some((c) => c.pone !== null) ? { ...l, a: this.fondo, datos: juntasONada(l.llamadas) } : { ...l, a: VARIAS, datos: juntas(l.llamadas) };
  }

  /**
   * `enBase` lee otra vez cada pago por su número: lo firmado se compara con eso, no con lo que se pasó. `otraVez`: repite una que ya salió, con
   * lo mismo adentro, aunque desde entonces se ponga menos.
   */
  firmar(cobros: readonly Cobro[], c: Comision, enBase: (numero: string) => PagoEnBase | null, otraVez = false): { hash: string; cruda: string } {
    const { a, datos } = this.envio(cobros);
    const { numero } = redDe(this.red);
    const firmado = secp256k1.Signature.fromBytes(secp256k1.sign(resumen(sobreSinFirma(numero, c, a, datos)), this.#llave, { prehash: false, format: "recovered" }), "recovered");
    const b = sobreConFirma(numero, c, a, datos, { paridad: firmado.recovery as number, r: firmado.r, s: firmado.s });
    const envio = { hash: numeroDe(b), cruda: aHex(b) };
    const mal = this.revisar(envio, c.nonce, cobros.length, enBase, otraVez ? TECHO_QUE_SE_PONE : this.perdona);
    if (mal) throw new Error(`no-se-firma:${mal}`);
    return envio;
  }

  /** Null si esa transacción hace exactamente lo que dice la base. Se corre también antes de cada envío. `perdona`: lo más que se pone. */
  revisar(envio: { hash: string; cruda: string }, turno: number, cuantos: number, enBase: (numero: string) => PagoEnBase | null, perdona = this.perdona): string | null {
    return revisarCobro(envio, { cuenta: this.cuenta, fondo: this.fondo, turno, cuantos, topeDeComision: this.topeDeComision, red: this.red, perdona, enBase });
  }
}
