/**
 * Un envío a Stellar por el puente de Circle que no armamos nosotros, o que quedó a la mitad: qué pide y dónde está el dinero.
 *
 * Cualquiera puede mandar un mensaje inventado por el transmisor de Circle, y Circle lo firma igual. Un comprobante dice que ese
 * mensaje se mandó, no que alguien quemó dólares. Por eso acá se mira quién lo mandó, quién lo atiende y quién lo entrega.
 *
 * Lo usa solo `scripts/puente.mjs`, a mano, y quien lo corre paga la llegada. Ninguna ruta del servicio llega hasta acá.
 */
import { bytesToHex } from "@noble/hashes/utils.js";
import { StrKey } from "@stellar/stellar-sdk/base";
import { cuentaDelAviso, nonceDelMensaje } from "./mensaje";
import { deHex, esHex } from "./octetos";
import type { Circle, LlegadaVista, Recibo } from "./puertos";
import { ORIGENES, type RedDeLlegada } from "./redes";

const CABECERA = 148;
const CUERPO = 228;

/** Lo que pide el mensaje de una quema que se puede entregar. */
export interface Quema {
  nonce: string;
  /** Lo que llega, en la unidad de la red de origen: lo quemado menos lo que cobró Circle. */
  monto: bigint;
  /** A quién: una cuenta (G o M) o un contrato (C). */
  cuenta: string;
  /** Hasta qué bloque de Stellar vale el comprobante. Con 0 no vence. */
  vence: number;
}

/** `otro`: no es una quema de dólares hecha por Circle. `mal`: es una quema, pero no se puede terminar en Stellar. */
export type Leido = { como: "quema"; quema: Quema } | { como: "otro" } | { como: "mal"; por: string };

const entero = (b: Uint8Array): bigint => BigInt(`0x${bytesToHex(b) || "0"}`);
const esContrato = (b: Uint8Array, contrato: string): boolean => StrKey.encodeContract(b as never) === contrato;

/** Una cuenta que Stellar entiende: común, con número adentro, o un contrato. */
const esCuenta = (x: string): boolean => StrKey.isValidEd25519PublicKey(x) || StrKey.isValidMed25519PublicKey(x) || StrKey.isValidContract(x);

/** La cuenta común de atrás de una con número adentro. Las demás son ellas mismas. */
export const cuentaBase = (x: string): string => (StrKey.isValidMed25519PublicKey(x) ? StrKey.encodeEd25519PublicKey(StrKey.decodeMed25519PublicKey(x).slice(0, 32) as never) : x);

/** El mensajero de Circle tiene la misma dirección en todas las redes de la familia de Ethereum de una misma etapa. */
const mensajeroDe = (red: RedDeLlegada): string | undefined => Object.values(ORIGENES).find((o) => o.etapa === red.etapa)?.mensajero;

export function leerAjeno(mensaje: string, dominio: number, red: RedDeLlegada): Leido {
  if (!esHex(mensaje)) return { como: "otro" };
  const b = deHex(mensaje);
  if (b.length < CABECERA + CUERPO) return { como: "otro" };
  const t = (desde: number, largo: number) => b.slice(desde, desde + largo);
  const c = (desde: number, largo: number) => t(CABECERA + desde, largo);
  const mensajero = mensajeroDe(red);
  if (!mensajero || bytesToHex(t(44, 32)) !== mensajero.slice(2).padStart(64, "0") || entero(t(0, 4)) !== 1n || entero(c(0, 4)) !== 1n) return { como: "otro" };
  if (entero(t(4, 4)) !== BigInt(dominio)) return { como: "mal", por: "salió de otra red" };
  if (entero(t(8, 4)) !== BigInt(red.dominio)) return { como: "mal", por: "no va a Stellar" };
  if (!esContrato(t(76, 32), red.acunador)) return { como: "mal", por: "no lo atiende el contrato de Circle en Stellar" };
  if (!esContrato(t(108, 32), red.reenviador) || !esContrato(c(36, 32), red.reenviador)) return { como: "mal", por: "no va al reenviador de Circle" };
  const cuenta = cuentaDelAviso(b.slice(CABECERA + CUERPO));
  if (!cuenta || !esCuenta(cuenta)) return { como: "mal", por: "no dice a qué cuenta va, o esa cuenta no existe en Stellar" };
  return { como: "quema", quema: { nonce: nonceDelMensaje(mensaje), monto: entero(c(68, 32)) - entero(c(164, 32)), cuenta, vence: Number(entero(c(196, 32))) } };
}

/** Dónde está el dinero de un envío. */
export type Situacion =
  | { como: "no-esta" }
  | { como: "deshecha" }
  | { como: "en-camino" }
  | { como: "frenado" }
  | { como: "otro" }
  | { como: "mal"; por: string }
  | { como: "lista" | "vencida"; quema: Quema; mensaje: string; comprobante: string }
  | { como: "llego"; quema: Quema; numero: string | null; monto: bigint | null };

/** Lo que hace falta para saberlo. Nada de esto pide una llave. */
export interface ParaMirar {
  dominio: number;
  red: RedDeLlegada;
  circle: Circle;
  /** Null si la red de salida no está en la tabla: alcanza con lo que dice Circle. */
  recibos: ((numero: string) => Promise<Array<Recibo | null>>) | null;
  usado(nonce: string): Promise<boolean>;
  ver(numero: string, cuenta: string): Promise<LlegadaVista>;
  ultimoBloque(): Promise<number>;
}

export async function mirarEnvio(numero: string, p: ParaMirar): Promise<Situacion> {
  const c = await p.circle.comprobante(numero);
  if (c.como === "frenado") return { como: "frenado" };
  if (c.como !== "listo") {
    const dichos = p.recibos ? await p.recibos(numero) : [];
    // Que se deshizo se dice solo si lo ve más de la mitad: un servidor solo puede equivocarse.
    if (c.como === "nada" && dichos.filter((r) => r && !r.bueno).length * 2 > dichos.length) return { como: "deshecha" };
    const buenos = dichos.filter((r) => r?.bueno);
    // Entró y no le habló al mensajero de Circle: es otra cosa, y su comprobante no va a llegar nunca.
    if (c.como === "nada" && buenos.length && !buenos.some((r) => r?.registros.some((x) => x.address.toLowerCase() === mensajeroDe(p.red)))) return { como: "otro" };
    return c.como === "pendiente" || buenos.length ? { como: "en-camino" } : { como: "no-esta" };
  }
  const l = leerAjeno(c.mensaje, p.dominio, p.red);
  if (l.como !== "quema") return l;
  const { quema } = l;
  if (await p.usado(quema.nonce)) {
    const v = c.llegada ? await p.ver(c.llegada, quema.cuenta) : null;
    return { como: "llego", quema, numero: c.llegada, monto: v?.como === "entro" ? v.monto : null };
  }
  const vencida = quema.vence > 0 && (await p.ultimoBloque()) >= quema.vence;
  return { como: vencida ? "vencida" : "lista", quema, mensaje: c.mensaje, comprobante: c.comprobante };
}
