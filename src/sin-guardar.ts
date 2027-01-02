import { HUELLAS_DE_EJEMPLO } from "./ejemplo";
import { listHash } from "./protocol/canonical";
import type { Revision } from "./protocol/verificacion";
import { bytesToHex, roundTime } from "./protocol/quicknet";

/**
 * Un sorteo que no dice estar guardado en Stellar (docs/ux.md, principio 12). Sus
 * enlaces se siguen abriendo, y lo primero que dicen es que no se pueden comprobar. Quién ganó no se nombra hasta que la persona elige verlo
 * igual, y desde ahí el aviso va puesto todo el tiempo.
 *
 * Todo lo que muestra un sorteo de un enlace pregunta acá: Comprobar, la página de un evento, el show y lo que se comparte.
 */

/**
 * Desde cuándo un sorteo sin guardar ya no es de Tinkazo. Mientras la herramienta deje sortear sin guardar queda lejos (1 de enero de 2028, a las
 * 0:00 de Bolivia): con una fecha cercana, uno hecho de verdad acá saldría como ajeno. El cambio que saque esa salida pone la fecha de ese día, y
 * `sin-guardar.test.ts` lo exige.
 */
export const CORTE_SIN_GUARDAR = 1_830_312_000;

/** `ejemplo`: la lista de ejemplo del sitio, que no es un sorteo. `viejo`: uno de antes del corte. `no-es-nuestro`: uno de después. */
export type SinGuardar = "ejemplo" | "viejo" | "no-es-nuestro";

/** Si el comprobante no nombra ningún registro: es lo mismo que `anclaDe` llama libre, y vale para un sorteo de un evento. */
export const noDiceEstarGuardado = (p: { net?: unknown; contract?: unknown; id?: unknown }): boolean => p.net === undefined && p.contract === undefined && p.id === undefined;

/** Va por la hora de su número, que es pública, y no por la fecha que trae escrita el enlace. Ante la duda, no es nuestro. */
const porSuHuella = (huella: string, ronda: unknown): SinGuardar =>
  HUELLAS_DE_EJEMPLO.has(huella) ? "ejemplo" : typeof ronda === "number" && roundTime(ronda) < CORTE_SIN_GUARDAR ? "viejo" : "no-es-nuestro";

/** Qué es un sorteo sin guardar, con lo que trae su enlace. */
export const queEsSinGuardar = ({ names, round }: { names?: unknown; round?: unknown }): SinGuardar =>
  porSuHuella(Array.isArray(names) && names.every((n) => typeof n === "string") ? bytesToHex(listHash(names)) : "", round);

/** Lo que un show tiene que decir de su sorteo todo el tiempo, del primer cuadro al último. `null`: uno de Oficial, que no lleva nada. */
export type QueEs = "sin-guardar" | "ejemplo" | "prueba" | null;

/** El rótulo fijo de un sorteo ya revisado, o `undefined` si no se muestra nunca: no está guardado y es de después del corte. */
export function queEsEsteSorteo({ ancla, huella, ronda }: Pick<Revision, "ancla" | "huella" | "ronda">): QueEs | undefined {
  if (ancla.tipo !== "libre") return ancla.tipo === "oficial" && ancla.contrato.red === "testnet" ? "prueba" : null;
  const cual = porSuHuella(huella, ronda);
  return cual === "ejemplo" ? "ejemplo" : cual === "viejo" ? "sin-guardar" : undefined;
}
