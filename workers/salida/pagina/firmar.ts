/**
 * Lo que firma la huella: una de las cuatro llamadas de `src/dolares/armar.ts`, leída entera antes de pedirla y comprobada entera después.
 */
import { xdr } from "@stellar/stellar-sdk/base";
import { autorizacionDe, numeroAlAzar, type Llamada } from "../../../src/dolares/armar";
import type { BloqueLeido, Rastro } from "../../../src/dolares/leer";
import { esLaMisma, leerAutorizacion, revisarAntesDeFirmar } from "../../../src/dolares/revisar";
import { bytesDelFirmante, comprobarAsercion, derA64, entradaFirmada, firmaDeLaEntrada, firmanteExterno, resumenDeEntrada } from "../../../src/llave/firma";
import type { Abierta } from "./encontrar";
import type { Toque } from "./huella";
import type { Lugar } from "./lugar";

/** Cuánto vale lo firmado, en segundos. */
export const VALE = {
  /** Lo que se manda en el momento. */
  ahora: 300,
  /** El permiso del puente, y lo que se firma para que lo mande otro por el puente: nunca más de quince minutos, aunque los bloques se demoren. */
  permiso: 750,
  /** Un envío que va a mandar otra persona: dos horas. Alcanza para pasarlo y que lo abran, y si la persona cambia de idea no queda vivo un día. */
  otro: 7_200,
} as const;

/** El bloque de ahora, calculado desde el que se leyó: así el toque no tiene que esperar a nadie antes de pedir la huella. */
export const bloqueDeAhora = (b: BloqueLeido, ahoraMs: number): number => b.bloque + Math.max(0, Math.floor((ahoraMs - b.leidoEn) / 1000 / b.cadaS));
/** El último bloque en que vale algo que dura esos segundos desde ahora. */
export const venceEn = (b: BloqueLeido, ahoraMs: number, segundos: number): number => bloqueDeAhora(b, ahoraMs) + Math.ceil(segundos / b.cadaS);

/** Una llamada ya firmada: no se puede cambiar, sale una sola vez y vale hasta `vence`. Con su rastro se sabe si salió, la mande quien la mande. */
export interface Firmada extends Rastro {
  entrada: xdr.SorobanAuthorizationEntry;
}

/** Una llamada lista para que la firme la huella. `desafio` es lo que se le pide firmar. */
export interface PorFirmar extends Firmada {
  desafio: Uint8Array;
}

export class NoSeFirma extends Error {
  constructor(motivo: string) {
    super(`no-se-firma-${motivo}`);
    this.name = "NoSeFirma";
  }
}

/** Arma lo que se va a firmar y lo lee de vuelta. Todo en el momento, sin esperar nada. `desde`: un bloque que ya pasó. */
export function prepararFirma(l: Lugar, quien: Abierta, llamada: Llamada, { desde, vence }: Pick<Rastro, "desde" | "vence">, numero = numeroAlAzar()): PorFirmar {
  if (llamada.cuenta !== quien.cuenta) throw new NoSeFirma("otra-cuenta");
  const entrada = autorizacionDe(l.dolares, llamada, numero);
  const mal = revisarAntesDeFirmar(l.dolares, entrada, llamada, numero);
  if (mal) throw new NoSeFirma(mal);
  return { llamada, numero, entrada, desde, vence, desafio: resumenDeEntrada(entrada, vence, l.dolares.passphrase, [quien.regla]).resumen };
}

/** Pone la firma que dio la huella. Si es de otra cosa, de otra llave o de otro lugar, no sale de la página. */
export async function ponerFirma(l: Lugar, quien: Abierta, p: PorFirmar, t: Toque, origen: string): Promise<Firmada> {
  const partes = { authenticatorData: t.authenticatorData, clientDataJSON: t.clientDataJSON, firma: derA64(t.der) };
  const bien = await comprobarAsercion(partes, { desafio: p.desafio, rpId: l.rpId, origenes: [origen], llave: quien.llave });
  if (!bien.ok) throw new NoSeFirma(bien.motivo);
  const reglas = [quien.regla];
  const firma = firmaDeLaEntrada(firmanteExterno(l.cuenta.verificador, quien.llave, quien.credencial), bytesDelFirmante(partes), reglas);
  const entrada = entradaFirmada(p.entrada, p.vence, firma);
  const dice = leerAutorizacion(l.dolares, entrada);
  if (!dice?.firmada || dice.numero !== p.numero || dice.hasta !== p.vence || !esLaMisma(l.dolares, dice.llamada, p.llamada)) throw new NoSeFirma("quedo-otra-cosa");
  return { llamada: p.llamada, numero: p.numero, desde: p.desde, vence: p.vence, entrada };
}
