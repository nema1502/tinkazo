/**
 * Varias llamadas en una sola pregunta o en una sola transacción (Multicall3, `aggregate3`). Cada una puede fallar sin tirar a las otras, menos con
 * `sueltas` en falso. Cualquiera puede pedir lo mismo por este camino: lo que saca dinero nuestro va por otro (`fondo.ts`).
 */
import { bytes, deHex, juntar, lista, palabra } from "../../../../src/cuenta-para-pagar/abi";
import { LLAMADAS } from "../../../../src/cuenta-para-pagar/red";

export interface Llamada {
  a: string;
  datos: Uint8Array;
}

export const juntas = (llamadas: readonly Llamada[], sueltas = true): Uint8Array =>
  juntar(deHex(LLAMADAS.juntas), palabra(32), lista(llamadas.map((l) => juntar(palabra(l.a), palabra(sueltas ? 1 : 0), palabra(96), bytes(l.datos)))));

const numero = (b: Uint8Array): number => b.reduce((n, x) => n * 256 + x, 0);

/** Lo que contestó cada llamada, en orden, o null si la respuesta no tiene esa forma o no son `cuantas`. */
export function leerJuntas(hex: unknown, cuantas: number): Array<{ bien: boolean; datos: Uint8Array }> | null {
  if (typeof hex !== "string" || !/^0x(?:[0-9a-fA-F]{2})+$/.test(hex)) return null;
  const b = deHex(hex);
  const en = (i: number): number => {
    if (i < 0 || i + 32 > b.length) throw new Error("corto");
    return numero(b.subarray(i, i + 32));
  };
  try {
    if (en(0) !== 32 || en(32) !== cuantas) return null;
    return Array.from({ length: cuantas }, (_, i) => {
      const inicio = 64 + en(64 + 32 * i);
      const donde = inicio + en(inicio + 32);
      const largo = en(donde);
      if (donde + 32 + largo > b.length) throw new Error("corto");
      return { bien: en(inicio) === 1, datos: b.slice(donde + 32, donde + 32 + largo) };
    });
  } catch {
    return null;
  }
}
