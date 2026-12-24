/**
 * Los papeles de la cuenta de quien gana, para quien los arma: abrir, mandar, sacar todo y cerrar, y los de la ayuda. Cada uno sale sin
 * firmas, y se firma con `firmarPapel`. Sin red y sin reloj: la hora y lo que dice la red de la cuenta entran como dato.
 */
import { Account, Asset, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { bytesToHex } from "@noble/hashes/utils.js";
import { leerCasa, type Casa } from "./casa";
import {
  COMISION_DECLARADA,
  conDecimales,
  enSuRango,
  ErrorDePapel,
  exigirDestino,
  formaDeAbrir,
  formaDeAbrirLinea,
  formaDeCerrar,
  formaDeEmpezarAyuda,
  formaDeMandar,
  formaDeMandarPorAyuda,
  formaDeQuitarAyuda,
  formaDeSumarAyuda,
  INT64_MAX,
  memoDe,
  type Nota,
  SALTO_DE_LA_AYUDA,
} from "./formas";

/** Cuánto vale un papel que se manda en el momento, en segundos: lo mismo que los pagos del sitio. */
export const VALE_S = 240;

export interface PapelArmado {
  /** El sobre en base 64. */
  sobre: string;
  /** El hash que se firma, en hexadecimal. */
  hash: string;
}

const listo = (t: Transaction): PapelArmado => ({ sobre: t.toXDR(), hash: bytesToHex(t.hash()) });

/** El número de orden que dice la red de una cuenta, en decimal. */
function numeroDe(secuencia: string): bigint {
  if (typeof secuencia !== "string" || !/^\d{1,19}$/.test(secuencia)) throw new ErrorDePapel("numero");
  return BigInt(secuencia);
}

function vence(ahoraS: number): number {
  if (!Number.isSafeInteger(ahoraS) || ahoraS <= 0) throw new ErrorDePapel("hora");
  return ahoraS + VALE_S;
}

/**
 * El de abrir. `secuencia` es la de la cuenta de reservas, que es la que lo empieza. Dos armados con la misma secuencia chocan y entra uno solo:
 * para abrir varias a la vez, quien reparte la secuencia da una distinta a cada una y las manda en orden.
 *
 * `yaExiste` lo dice la red, y cambia el papel: a una cuenta que ya existe (alguien le mandó XLM) solo se le pone la línea del dólar.
 */
export function armarAbrir(casa: Casa, d: { cuenta: string; secuencia: string; ahoraS: number; yaExiste: boolean }): PapelArmado {
  const forma = d.yaExiste ? formaDeAbrirLinea : formaDeAbrir;
  return listo(forma(leerCasa(casa), { cuenta: d.cuenta, numero: numeroDe(d.secuencia) + 1n, venceS: vence(d.ahoraS) }));
}

export interface Envio {
  cuenta: string;
  /** La secuencia que dice la red de la cuenta. */
  secuencia: string;
  destino: string;
  nota?: Nota;
  ahoraS: number;
}

/** El de mandar: `monto` es lo que llega, en diezmillonésimas, y el costo sale aparte de la misma cuenta. */
export function armarMandar(casa: Casa, d: Envio & { monto: bigint }): PapelArmado {
  const { cuenta, destino, monto, nota = null } = d;
  return listo(formaDeMandar(leerCasa(casa), { cuenta, destino, monto, nota, numero: numeroDe(d.secuencia) + 1n, venceS: vence(d.ahoraS) }));
}

/**
 * El de mandar, para quien ayuda y ya tiene su firma en la cuenta. `secuencia` es la de la cuenta de reservas, que es la que lo empieza, igual que
 * en `armarAbrir`. Lo firman quien ayuda y las reservas, y sin una de las dos no sale nada.
 */
export function armarMandarPorAyuda(casa: Casa, d: Envio & { ayudante: string; monto: bigint }): PapelArmado {
  const { cuenta, ayudante, destino, monto, nota = null } = d;
  return listo(formaDeMandarPorAyuda(leerCasa(casa), { cuenta, ayudante, destino, monto, nota, numero: numeroDe(d.secuencia) + 1n, venceS: vence(d.ahoraS) }));
}

/** Lo que dice la red de una cuenta, para saber si se puede cerrar. Los montos, en diezmillonésimas. */
export interface EstadoDeLaCuenta {
  cuenta: string;
  secuencia: string;
  /** Cuánto tiene del dólar digital. Null si no tiene la línea del dólar: se le pone con `armarAbrir`. */
  dolares: bigint | null;
  /** Cuánto tiene de XLM. */
  xlm: bigint;
  /** Los XLM que la red le pide tener quietos a ella misma, de `reservaPropia`. En una cuenta que abrió Tinkazo es cero. */
  reserva: bigint;
  /** Cuántas líneas tiene que no son la del dólar digital. */
  otrasMonedas: number;
  /** Las direcciones que pueden firmar por ella, con la suya. */
  firmantes: readonly string[];
  /** Cuántas cosas tiene anotadas en total (`subentry_count`). La línea del dólar es una, y cada firma de más es otra. */
  anotadas: number;
  /** Cuántas reservas paga por otras cuentas (`num_sponsoring`). Mientras pague una, la red no la deja cerrar. */
  pagaPorOtras: number;
  /** Si tiene la marca que hace que no se cierre nunca (`flags.auth_immutable`). La red no deja sacarla. */
  inmutable: boolean;
}

/**
 * Los XLM que una cuenta no puede mandar, porque la red le pide tenerlos quietos: dos reservas por existir y una por cada cosa anotada, más las
 * que paga por otras cuentas y menos las que otra paga por ella. Todo sale de lo que dice la red (`subentry_count`, `num_sponsoring`,
 * `num_sponsored` y la reserva base del ledger). Una que creó otra persona se paga las dos primeras.
 */
export function reservaPropia(d: { anotadas: number; pagaPorOtras: number; lePagan: number; reservaBase: bigint }): bigint {
  const cuantas = 2 + d.anotadas + d.pagaPorOtras - d.lePagan;
  if (!Number.isSafeInteger(cuantas) || cuantas < 0 || d.reservaBase <= 0n) throw new ErrorDePapel("monto");
  return BigInt(cuantas) * d.reservaBase;
}

/**
 * Por qué no se cierra. `nunca`: tiene una marca que la red no deja sacar, así que se manda todo y la cuenta queda abierta. `sin-linea`: no tiene la
 * del dólar, y se le pone antes. `no-alcanza`: tiene algo, pero no llega a pagar el costo.
 */
export type MotivoDeNoCerrar = "nunca" | "sin-linea" | "otra-moneda" | "xlm" | "otra-firma" | "otra-cosa" | "no-alcanza";

/** Lo que más vale un resto de XLM que no se puede mandar solo, porque no paga ni su comisión. Al cerrar le llega a la persona. */
const RESTO_DE_XLM = BigInt(COMISION_DECLARADA);

/** Todo lo que hoy no deja cerrar la cuenta. Vacío: se puede. */
export function motivosDeNoCerrar(casa: Casa, e: EstadoDeLaCuenta): MotivoDeNoCerrar[] {
  const { costo } = leerCasa(casa);
  const deMas = e.firmantes.filter((f) => f !== e.cuenta).length;
  const motivos: MotivoDeNoCerrar[] = [];
  if (e.inmutable) motivos.push("nunca");
  if (e.dolares === null) motivos.push("sin-linea");
  if (e.otrasMonedas !== 0) motivos.push("otra-moneda");
  if (e.xlm > e.reserva + RESTO_DE_XLM) motivos.push("xlm");
  if (deMas !== 0) motivos.push("otra-firma");
  if (e.pagaPorOtras !== 0 || e.anotadas !== (e.dolares === null ? 0 : 1) + e.otrasMonedas + deMas) motivos.push("otra-cosa");
  if (e.dolares !== null && e.dolares > 0n && e.dolares <= costo) motivos.push("no-alcanza");
  return motivos;
}

/**
 * El de sacar todo y cerrar: a destino llega todo menos el costo. Si la cuenta tiene algo más, no arma nada y dice qué. Los XLM se mandan antes
 * con `armarMandarXlm`, y otra firma se saca con `armarQuitarAyuda`.
 *
 * `llegaXlm` son los XLM que recién se sueltan al cerrar: la reserva de una cuenta que creó otra persona, y el resto que no paga una comisión.
 * Van al mismo destino. Conviene decirlo antes, porque algunas casas de cambio no toman lo que llega de una cuenta que se cierra.
 */
export function armarCerrar(
  casa: Casa,
  d: { estado: EstadoDeLaCuenta; destino: string; nota?: Nota; ahoraS: number },
): { ok: true; papel: PapelArmado; llega: bigint; llegaXlm: bigint } | { ok: false; motivos: MotivoDeNoCerrar[] } {
  const { estado, destino, nota = null } = d;
  const motivos = motivosDeNoCerrar(casa, estado);
  if (motivos.length > 0 || estado.dolares === null) return { ok: false, motivos };
  const c = leerCasa(casa);
  const llega = estado.dolares === 0n ? 0n : estado.dolares - c.costo;
  const numero = numeroDe(estado.secuencia) + 1n;
  return { ok: true, llega, llegaXlm: estado.xlm, papel: listo(formaDeCerrar(c, { cuenta: estado.cuenta, destino, monto: llega, nota, numero, venceS: vence(d.ahoraS) })) };
}

/**
 * Manda a la persona los XLM que alguien le dejó en la cuenta, antes de cerrarla: todos menos la comisión y la `reserva` que la red no deja mover
 * (`reservaPropia`), que le llega al cerrar. No es uno de los papeles del servicio: no lo recibe ni lo paga, y `leerPapel` lo rechaza. La comisión
 * sale de esos mismos XLM, y va directo a la red.
 */
export function armarMandarXlm(casa: Casa, d: Envio & { xlm: bigint; reserva: bigint; comision?: bigint }): PapelArmado {
  const c = leerCasa(casa);
  const comision = d.comision ?? RESTO_DE_XLM;
  const secuencia = numeroDe(d.secuencia);
  exigirDestino(c, d.cuenta, d.destino);
  if (secuencia >= INT64_MAX) throw new ErrorDePapel("numero");
  if (comision < RESTO_DE_XLM || d.reserva < 0n || d.xlm <= comision + d.reserva) throw new ErrorDePapel("monto");
  const b = new TransactionBuilder(new Account(d.cuenta, secuencia.toString()), {
    fee: comision.toString(),
    networkPassphrase: c.passphrase,
    timebounds: { minTime: 0, maxTime: vence(d.ahoraS) },
    memo: memoDe(d.nota ?? null),
  });
  b.addOperation(Operation.payment({ destination: d.destino, asset: Asset.native(), amount: conDecimales(d.xlm - comision - d.reserva) }));
  return listo(b.build());
}

/**
 * Los dos papeles de la ayuda, para que la dueña los firme juntos. `secuencia` y `firmantes` son los que dice la red de su cuenta en ese momento.
 *
 * `anterior` es el número del primer papel de la última ayuda que se firmó para esta cuenta, sea para quien sea y se haya usado o no (`numero`, de
 * `leerPapel`). Null, solo si nunca se firmó una. Mientras esa ayuda pueda valer, no arma nada y dice `quitar`: si no, el papel de quien ya no
 * ayuda llevaría los mismos números que el de quien ayuda ahora, y entraría en su lugar. Primero se manda `armarQuitarAyuda`, y recién con la
 * secuencia que diga la red después se arman estos dos.
 *
 * Sirven para una sola vez: si se usó el primero y la dueña lo frenó, hay que firmar otros dos. Tampoco valen más si la cuenta se cierra, aunque
 * después se abra de nuevo. Llevan escrita la cuenta de reservas: si Tinkazo la cambia, también hay que firmarlos de nuevo. Y si la ayuda ya entró,
 * los envíos por ayuda siguen pidiendo la firma de la de antes.
 */
export function armarAyuda(
  casa: Casa,
  d: { cuenta: string; ayudante: string; secuencia: string; anterior: string | null; firmantes: readonly string[] },
): { empezar: PapelArmado; sumar: PapelArmado } {
  const c = leerCasa(casa);
  const hoy = numeroDe(d.secuencia);
  const numero = hoy + SALTO_DE_LA_AYUDA;
  if (hoy <= 0n || !enSuRango(hoy, numero + 1n)) throw new ErrorDePapel("numero");
  const { cuenta, ayudante } = d;
  // Con la cuenta justo en el número del primero, el segundo todavía puede entrar: tiene que haberlo pasado.
  if (d.anterior !== null && hoy <= numeroDe(d.anterior)) throw new ErrorDePapel("quitar");
  if (d.firmantes.some((f) => f !== cuenta)) throw new ErrorDePapel("quitar");
  return {
    empezar: listo(formaDeEmpezarAyuda(c, { cuenta, ayudante, numero })),
    sumar: listo(formaDeSumarAyuda(c, { cuenta, ayudante, numero: numero + 1n })),
  };
}

/**
 * El de quitar a quien ayuda, o de cambiarlo por otro: lo firma solo la dueña. Deja sin valor todos los papeles de ayuda firmados hasta ahora, y
 * saca su firma y la de las reservas si ya habían entrado. Vale para cualquiera de los que se firmaron: no hace falta quitarlos de a uno.
 */
export function armarQuitarAyuda(casa: Casa, d: { cuenta: string; ayudante: string; secuencia: string; ahoraS: number }): PapelArmado {
  const { cuenta, ayudante } = d;
  return listo(formaDeQuitarAyuda(leerCasa(casa), { cuenta, ayudante, numero: numeroDe(d.secuencia) + 1n, venceS: vence(d.ahoraS) }));
}

/** Quien firma: una `Llave`, u otra cosa que sepa firmar 32 bytes. */
export interface QuienFirma {
  readonly direccion: string;
  firmar(hash: Uint8Array): Uint8Array;
}

/** Le suma una firma a un sobre. Lanza si la firma no es de esa dirección. */
export function firmarPapel(casa: Casa, sobre: string, quien: QuienFirma): string {
  const t = new Transaction(sobre, leerCasa(casa).passphrase);
  t.addSignature(quien.direccion, btoa(String.fromCharCode(...quien.firmar(t.hash()))));
  return t.toXDR();
}
