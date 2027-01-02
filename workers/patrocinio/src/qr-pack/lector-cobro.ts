/**
 * El lector independiente de lo que firma la cuenta que cobra: abre la transacción ya firmada y la compara, pago por pago, con lo que dice la
 * base. No usa nada de quien la arma (`firma-cobro.ts`, `varias.ts`, `fondo.ts`): si los dos se equivocaran, tendrían que equivocarse igual.
 *
 * Hay una sola transacción que puede sacar dinero nuestro: la que completa lo que descontó la app de quien pagó. Se acepta solo si la hace el fondo,
 * que si una parte falla no hace ninguna, y nadie más que la cuenta que cobra se la puede pedir. Además va a la cuenta de **esa** compra, no pasa del
 * tope, y en la misma transacción esa persona paga el precio entero. Con una mal, no se firma.
 */
import { CAJA, FABRICA, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { type ClaveDeRed, redDe } from "../../../../src/cuenta-para-pagar/redes";
import { leerSobre } from "../../../puente/src/lector";

/** Un pago como está guardado. `destino` es la caja, o la cuenta a la que esa persona pidió mandar lo suyo. */
export interface PagoEnBase {
  cuenta: string;
  destino: string;
  monto: number;
  hasta: number;
  /** Solo lo que alguien se manda puede ir a otra cuenta que la caja. */
  que: "compra" | "salida";
  red: ClaveDeRed;
  /** El precio entero de lo que se compra, y lo que ponemos nosotros para llegar, en millonésimas. En una salida no hay ninguno de los dos. */
  precio: number | null;
  pone: number | null;
}

/** Lo más que se pone en una compra, diga lo que diga la configuración. En millonésimas de dólar. */
export const TECHO_QUE_SE_PONE = 500_000;

/** Lo más que se firma de gas por cada pago, y aparte. */
export const GAS_POR_COBRO = 700_000n;
export const GAS_APARTE = 200_000n;

const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const sin0x = (x: string): string => x.slice(2).toLowerCase();

/** Un pedazo de datos que se lee de a palabras de 32 bytes. Lanza si falta algo. */
class Datos {
  constructor(private readonly b: Uint8Array) {}
  palabra(i: number): string {
    if (!Number.isSafeInteger(i) || i < 0 || i + 32 > this.b.length) throw new Error("corto");
    return hex(this.b.subarray(i, i + 32));
  }
  entero(i: number): number {
    const p = this.palabra(i);
    if (!/^0{48}/.test(p)) throw new Error("grande");
    const n = Number.parseInt(p.slice(48), 16);
    if (!Number.isSafeInteger(n)) throw new Error("grande");
    return n;
  }
  direccion(i: number): string {
    const p = this.palabra(i);
    if (!/^0{24}/.test(p)) throw new Error("direccion");
    return p.slice(24);
  }
  /** Los bytes que empiezan con su largo en `i`. */
  trozo(i: number): Uint8Array {
    const largo = this.entero(i);
    if (i + 32 + largo > this.b.length) throw new Error("corto");
    return this.b.subarray(i + 32, i + 32 + largo);
  }
}

/** Las dos formas de hacer varias cosas juntas: cada una suelta, o todas o ninguna. Y abrir una cuenta. */
const SUELTAS = "82ad56cb";
const TODO_O_NADA = "34fcd5be";
const ABRIR = "3ffba36f";

/** Cada llamada de adentro: a quién, lo que va en el medio (en las sueltas, si puede fallar sola; en las otras, cuánto de la moneda de la red) y sus datos. */
function llamadasDeAdentro(datos: Uint8Array, que: string): Array<{ a: string; medio: number; datos: Uint8Array }> {
  if (hex(datos.subarray(0, 4)) !== que) throw new Error("llamada");
  const d = new Datos(datos.subarray(4));
  const lista = d.entero(0);
  const cuantas = d.entero(lista);
  if (cuantas > 40) throw new Error("muchas");
  return Array.from({ length: cuantas }, (_, i) => {
    const en = lista + 32 + d.entero(lista + 32 + 32 * i);
    return { a: d.direccion(en), medio: d.entero(en + 32), datos: d.trozo(en + d.entero(en + 64)) };
  });
}

export interface LoQueDiceLaBase {
  /** La cuenta que cobra y la del fondo, en minúsculas. */
  cuenta: string;
  fondo: string;
  turno: number;
  cuantos: number;
  topeDeComision: bigint;
  red: ClaveDeRed;
  /** Lo más que se pone en una compra, en millonésimas. */
  perdona: number;
  enBase: (numero: string) => PagoEnBase | null;
}

/** Null si la transacción hace exactamente lo que dice la base. Si no, la palabra de lo primero que no cuadra. */
export function revisarCobro(envio: { hash: string; cruda: string }, p: LoQueDiceLaBase): string | null {
  const red = redDe(p.red);
  try {
    const t = leerSobre(envio.cruda);
    if (t.numero !== envio.hash) return "numero";
    if (t.cadena !== BigInt(red.numero)) return "cadena";
    if (t.firmante !== p.cuenta) return "firmante";
    if (t.nonce !== BigInt(p.turno)) return "turno";
    const nuestra = sin0x(t.a) === sin0x(p.fondo);
    if (t.valor !== 0n || t.accesos !== 0) return "valor";
    if (t.tope <= 0n || t.tope >= p.topeDeComision || t.propina > t.tope) return "comision";
    if (t.gas <= 0n || t.gas > GAS_POR_COBRO * BigInt(Math.max(1, p.cuantos)) + GAS_APARTE) return "gas";
    // Abrir una cuenta no mueve nada: alcanza con que sea la fábrica y su llamada.
    if (sin0x(t.a) === sin0x(FABRICA)) return p.cuantos === 0 && hex(t.datos.subarray(0, 4)) === ABRIR ? null : "cuantos";
    if (!nuestra && sin0x(t.a) !== sin0x(VARIAS)) return "destino";
    const vistos = new Set<string>();
    const adentro = llamadasDeAdentro(t.datos, nuestra ? TODO_O_NADA : SUELTAS);
    /** Lo que sale del fondo, y la única compra que puede ir con eso. */
    let pone: { a: string; monto: number } | null = null;
    let completa: PagoEnBase | null = null;
    for (const c of adentro) {
      const que = hex(c.datos.subarray(0, 4));
      if (c.medio !== (nuestra ? 0 : 1)) return nuestra ? "valor" : "suelta";
      if (c.a === sin0x(FABRICA) && que === ABRIR) continue;
      const d = new Datos(c.datos.subarray(4));
      if (nuestra && c.a === sin0x(red.dolar) && que === "a9059cbb") {
        // Uno solo, y antes del pago que completa.
        if (pone !== null || vistos.size > 0) return "completa";
        pone = { a: d.direccion(0), monto: d.entero(32) };
        continue;
      }
      if (c.a !== sin0x(red.dolar) || que !== "cf092995") return "llamada";
      const numero = `0x${d.palabra(160)}`;
      const suyo = p.enBase(numero);
      if (!suyo || vistos.has(numero)) return "pago";
      vistos.add(numero);
      if (suyo.red !== p.red) return "red";
      if (d.direccion(0) !== sin0x(suyo.cuenta)) return "cuenta";
      if (d.direccion(32) !== sin0x(suyo.destino)) return "a-quien";
      if (suyo.que === "compra" && d.direccion(32) !== sin0x(CAJA)) return "caja";
      if (d.entero(64) !== suyo.monto || suyo.monto <= 0) return "monto";
      if (d.entero(96) !== 0 || d.entero(128) !== suyo.hasta) return "fecha";
      if (suyo.pone !== null) completa = suyo;
    }
    if (vistos.size !== p.cuantos || p.cuantos <= 0) return "cuantos";
    if (!nuestra) return completa === null ? null : "completa";
    // Con dinero nuestro va una compra sola.
    if (pone === null || completa === null || completa.pone === null || vistos.size !== 1) return "completa";
    if (completa.que !== "compra" || pone.a !== sin0x(completa.cuenta) || pone.monto !== completa.pone) return "completa";
    if (pone.monto <= 0 || pone.monto > Math.min(p.perdona, TECHO_QUE_SE_PONE)) return "pone-de-mas";
    return completa.precio !== null && completa.monto === completa.precio ? null : "precio";
  } catch {
    return "ilegible";
  }
}
