/**
 * El lector independiente de lo que firma la cuenta que cobra: abre la transacción ya firmada y la compara, pago por pago, con lo que dice la
 * base. No usa nada de quien la arma (`firma-cobro.ts`, `varias.ts`): si los dos se equivocaran, tendrían que equivocarse igual.
 */
import { CAJA, DOLAR, FABRICA, RED, VARIAS } from "../../../../src/cuenta-para-pagar/red";
import { leerSobre } from "../../../puente/src/lector";

/** Un pago como está guardado. `destino` es la caja, o la cuenta a la que esa persona pidió mandar lo suyo. */
export interface PagoEnBase {
  cuenta: string;
  destino: string;
  monto: number;
  hasta: number;
  /** Solo lo que alguien se manda puede ir a otra cuenta que la caja. */
  que: "compra" | "salida";
}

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

/** Cada llamada de adentro: a quién, si puede fallar sola y sus datos. */
function llamadasDeAdentro(datos: Uint8Array): Array<{ a: string; suelta: boolean; datos: Uint8Array }> {
  if (hex(datos.subarray(0, 4)) !== "82ad56cb") throw new Error("llamada");
  const d = new Datos(datos.subarray(4));
  const lista = d.entero(0);
  const cuantas = d.entero(lista);
  if (cuantas > 40) throw new Error("muchas");
  return Array.from({ length: cuantas }, (_, i) => {
    const en = lista + 32 + d.entero(lista + 32 + 32 * i);
    return { a: d.direccion(en), suelta: d.entero(en + 32) === 1, datos: d.trozo(en + d.entero(en + 64)) };
  });
}

export interface LoQueDiceLaBase {
  /** La cuenta que cobra, en minúsculas. */
  cuenta: string;
  turno: number;
  cuantos: number;
  topeDeComision: bigint;
  enBase: (numero: string) => PagoEnBase | null;
}

/** Null si la transacción hace exactamente lo que dice la base. Si no, la palabra de lo primero que no cuadra. */
export function revisarCobro(envio: { hash: string; cruda: string }, p: LoQueDiceLaBase): string | null {
  try {
    const t = leerSobre(envio.cruda);
    if (t.numero !== envio.hash) return "numero";
    if (t.cadena !== BigInt(RED)) return "cadena";
    if (t.firmante !== p.cuenta) return "firmante";
    if (t.nonce !== BigInt(p.turno)) return "turno";
    if (sin0x(t.a) !== sin0x(VARIAS)) return "destino";
    if (t.valor !== 0n || t.accesos !== 0) return "valor";
    if (t.tope <= 0n || t.tope >= p.topeDeComision || t.propina > t.tope) return "comision";
    if (t.gas <= 0n || t.gas > GAS_POR_COBRO * BigInt(p.cuantos) + GAS_APARTE) return "gas";
    const vistos = new Set<string>();
    for (const c of llamadasDeAdentro(t.datos)) {
      if (!c.suelta) return "suelta";
      const que = hex(c.datos.subarray(0, 4));
      // Abrir una cuenta no mueve nada: alcanza con que sea la fábrica y su llamada.
      if (c.a === sin0x(FABRICA) && que === "3ffba36f") continue;
      if (c.a !== sin0x(DOLAR) || que !== "cf092995") return "llamada";
      const d = new Datos(c.datos.subarray(4));
      const numero = `0x${d.palabra(160)}`;
      const suyo = p.enBase(numero);
      if (!suyo || vistos.has(numero)) return "pago";
      vistos.add(numero);
      if (d.direccion(0) !== sin0x(suyo.cuenta)) return "cuenta";
      if (d.direccion(32) !== sin0x(suyo.destino)) return "a-quien";
      if (suyo.que === "compra" && d.direccion(32) !== sin0x(CAJA)) return "caja";
      if (d.entero(64) !== suyo.monto || suyo.monto <= 0) return "monto";
      if (d.entero(96) !== 0 || d.entero(128) !== suyo.hasta) return "fecha";
    }
    return vistos.size === p.cuantos && p.cuantos > 0 ? null : "cuantos";
  } catch {
    return "ilegible";
  }
}
