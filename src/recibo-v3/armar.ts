import { bytesToHex } from "@noble/hashes/utils.js";
import type { EventoV3, Transaccion } from "../evento-v3/estado";
import { commitmentsOf } from "../protocol/v3/lista";
import type { Recibo, TransaccionDelRecibo } from "./recibo";

/** El recibo de un evento guardado en este aparato, con las tandas que lleva hasta ahora. Sin red ni pantalla. */

export interface ParaArmar {
  /**
   * La sal de quienes llegaron en una tanda, desde la 2: la misma función con que se armó su sello. Es lo único que sale del secreto
   * del evento. El secreto no va nunca: con él se sabrían las sales de las tandas que todavía no se compartieron.
   */
  readonly salDe: (tanda: number) => string;
  /** El sha256 del `.wasm` del contrato. */
  readonly wasm?: string;
  /** Los bytes del resultado de cada transacción que se pudo leer, por su hash (`resultadoDeLaRed`). */
  readonly resultados?: ReadonlyMap<string, string>;
}

export type ReciboArmado =
  | { readonly ok: true; readonly recibo: Recibo }
  /**
   * `sin-sellar`: todavía no hay nada que comprobar. `sal-distinta`: con esa sal no da la huella que se selló en esa tanda, y el
   * recibo daría rojo. No se comparte.
   */
  | { readonly ok: false; readonly porque: "sin-sellar" }
  | { readonly ok: false; readonly porque: "sal-distinta"; readonly tanda: number };

export function armarRecibo(e: EventoV3, con: ParaArmar): ReciboArmado {
  const { apertura, tandas, cierre } = e;
  if (apertura === null || tandas.length === 0) return { ok: false, porque: "sin-sellar" };
  const lista = e.lista.map((l) => l.nombre);
  const sales = new Map<number, string>();
  tandas.forEach((t, i) => {
    if (t.cantidad > (tandas[i - 1]?.cantidad ?? t.cantidad)) sales.set(t.tanda, con.salDe(t.tanda));
  });
  const cantidades = tandas.map((t) => t.cantidad);
  const mala = commitmentsOf(lista, cantidades, sales).findIndex((huella, i) => bytesToHex(huella) !== tandas[i]?.huella);
  if (mala >= 0) return { ok: false, porque: "sal-distinta", tanda: mala + 1 };

  const transaccion = (t: Transaccion, hora = t.hora === undefined ? undefined : BigInt(t.hora)): TransaccionDelRecibo => {
    const resultado = con.resultados?.get(t.hash);
    return {
      hash: t.hash,
      ...(t.sobre === undefined ? {} : { sobre: t.sobre }),
      ...(t.bloque === undefined ? {} : { bloque: t.bloque }),
      ...(hora === undefined ? {} : { hora }),
      ...(resultado === undefined ? {} : { resultado }),
    };
  };
  return {
    ok: true,
    recibo: {
      red: e.red,
      contrato: e.contrato,
      ...(con.wasm === undefined ? {} : { wasm: con.wasm }),
      organiza: e.cuenta,
      clave: e.clave,
      ...(apertura.sala === undefined ? {} : { sala: BigInt(apertura.sala) }),
      lista,
      // La hora de la apertura es la que dio el contrato, si se leyó.
      apertura: transaccion(apertura, apertura.abiertoA === undefined ? undefined : BigInt(apertura.abiertoA)),
      tandas: tandas.map((t) => ({
        // La tanda 1 se selló en la misma llamada que abrió el evento.
        sello: t.sello.hash === apertura.hash ? null : transaccion(t.sello),
        firma: t.firma ?? null,
        etiquetas: [...t.etiquetas],
        sal: sales.get(t.tanda) ?? null,
      })),
      cierre: cierre === null ? null : transaccion(cierre),
    },
  };
}
