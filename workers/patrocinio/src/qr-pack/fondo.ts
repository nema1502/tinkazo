/**
 * De dónde sale lo que ponemos cuando la app de quien paga descuenta su comisión: una cuenta nuestra de la misma fábrica que las de la gente, cuya
 * única dueña es la cuenta que cobra. Está en la misma dirección en todas las redes.
 *
 * Así nada de lo nuestro viaja firmado aparte. Una autorización del dólar la puede mandar cualquiera que la vea, también suelta y también si nuestra
 * transacción se deshizo. Esto no: esa cuenta hace varias cosas juntas solo si se lo pide su dueña, y si una falla no pasa ninguna.
 */
import { aHex, bytes, deHex, juntar, lista, palabra, resumen } from "../../../../src/cuenta-para-pagar/abi";
import { FABRICA, INICIO, LLAMADAS } from "../../../../src/cuenta-para-pagar/red";
import type { Llamada } from "./varias";

/** executeBatch((address,uint256,bytes)[]) */
export const JUNTAS_O_NADA = "34fcd5be";
/** transfer(address,uint256) */
export const MANDAR = "a9059cbb";
/** isOwnerAddress(address) */
export const ES_DUENA = "a2e1a8d8";

/** La cuenta que cobra como dueña: su dirección en una palabra, y el número 0 de sus cuentas. */
const conSuDuena = (cobro: string): Uint8Array => juntar(palabra(64), palabra(0), lista([bytes(palabra(cobro))]));

/** La cuenta del fondo de esa cuenta que cobra, en minúsculas. */
export const cuentaDelFondo = (cobro: string): string => aHex(resumen(juntar(Uint8Array.of(0xff), deHex(FABRICA), resumen(conSuDuena(cobro)), deHex(INICIO))).slice(12));

/** La llamada a la fábrica que la abre. Hace falta una sola vez por red, y con la cuenta ya abierta no cambia nada. */
export const llamadaDeAbrirElFondo = (cobro: string): Uint8Array => juntar(deHex(LLAMADAS.abrir), conSuDuena(cobro));

/** Mandar dólares desde el fondo. Solo sirve adentro de `juntasONada`. */
export const llamadaDeMandar = (destino: string, monto: number): Uint8Array => juntar(deHex(MANDAR), palabra(destino), palabra(monto));

/** Varias llamadas hechas por el fondo, en orden. Si una falla, no pasa ninguna. */
export const juntasONada = (llamadas: readonly Llamada[]): Uint8Array => juntar(deHex(JUNTAS_O_NADA), palabra(32), lista(llamadas.map((l) => juntar(palabra(l.a), palabra(0), palabra(96), bytes(l.datos)))));

/** La pregunta al fondo: si esa cuenta es su dueña. Sin abrir todavía, no contesta nada. */
export const llamadaDeEsDuena = (cobro: string): Uint8Array => juntar(deHex(ES_DUENA), palabra(cobro));
