import { Contract, xdr } from "@stellar/stellar-sdk";
import type { CloseArgs, DrawArgs, FirstSeal, OpenArgs, SealArgs } from "../../protocol/v3/evento";
import { escribir, escribirCampos } from "./codigo";
import { APERTURA, PRIMERA_TANDA, SELLO, type CamposDeApertura } from "./forma";

/**
 * Los argumentos de las cuatro llamadas del contrato v3, en su orden (docs/protocolo-v3.md §9). Reciben los mismos objetos
 * que la referencia (`EventV3`), sin la hora del bloque ni el número de sala, que los pone la red: así el plan que la
 * referencia aceptó es, campo por campo, el pedido que se manda.
 */

/** `open(organizer, key, setup, first, valid_until)`. */
export type Apertura = Pick<OpenArgs, "organizer" | "key" | "validUntil"> & CamposDeApertura & { readonly first?: FirstSeal | null };
export const argumentosDeOpen = (a: Apertura): xdr.ScVal[] => [
  escribir("cuenta", a.organizer),
  escribir("huella", a.key),
  escribirCampos(APERTURA, a),
  a.first ? escribirCampos(PRIMERA_TANDA, a.first) : xdr.ScVal.scvVoid(),
  escribir("u64", a.validUntil),
];

/** `seal(by, id, batch, args)`. */
export type Sello = Omit<SealArgs, "time">;
export const argumentosDeSeal = (id: string, a: Sello): xdr.ScVal[] => [
  escribir("cuenta", a.by),
  escribir("huella", id),
  escribir("u32", a.batch),
  escribirCampos(SELLO, a),
];

/** `draw(id, batch, signature)`. No pide permiso: la firma es la de la ronda, sin comprimir. */
export type Grabacion = Omit<DrawArgs, "time">;
export const argumentosDeDraw = (id: string, a: Grabacion): xdr.ScVal[] => [
  escribir("huella", id),
  escribir("u32", a.batch),
  escribir("firma", a.signature),
];

/** `close(by, id, opened_at, batches, absent)`. `openedAt` es la hora que dio el contrato al abrir, nunca una de este aparato. */
export type Cierre = Omit<CloseArgs, "time">;
export const argumentosDeClose = (id: string, a: Cierre): xdr.ScVal[] => [
  escribir("cuenta", a.by),
  escribir("huella", id),
  escribir("u64", a.openedAt),
  escribir("u32", a.batches),
  escribir("lineas", a.absent),
];

export type Llamada =
  | { readonly metodo: "open"; readonly args: Apertura }
  | { readonly metodo: "seal"; readonly id: string; readonly args: Sello }
  | { readonly metodo: "draw"; readonly id: string; readonly args: Grabacion }
  | { readonly metodo: "close"; readonly id: string; readonly args: Cierre };

export function argumentosDe(llamada: Llamada): xdr.ScVal[] {
  switch (llamada.metodo) {
    case "open":
      return argumentosDeOpen(llamada.args);
    case "seal":
      return argumentosDeSeal(llamada.id, llamada.args);
    case "draw":
      return argumentosDeDraw(llamada.id, llamada.args);
    case "close":
      return argumentosDeClose(llamada.id, llamada.args);
  }
}

/** La operación que llama al contrato. No arma la transacción, no simula y no firma. */
export const operacionV3 = (contractId: string, llamada: Llamada): xdr.Operation =>
  new Contract(contractId).call(llamada.metodo, ...argumentosDe(llamada));
