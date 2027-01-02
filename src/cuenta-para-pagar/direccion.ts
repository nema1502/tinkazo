/**
 * La dirección de la cuenta para pagar, que sale de las huellas de la persona y de nada más. Se calcula sin preguntarle a nadie, y es la
 * misma que da la fábrica cuando la abre. El orden de las huellas importa: con otro orden es otra cuenta.
 */
import { aHex, bytes, deHex, juntar, lista, palabra, resumen } from "./abi";
import { CUENTA, DUENO, FABRICA, INICIO, LLAMADAS } from "./red";

/** La llave pública de una huella (65 bytes, con el 04 adelante) como dueña de la cuenta. */
export function duenoDe(llave: Uint8Array): string {
  if (llave.length !== 65 || llave[0] !== 4) throw new Error("forma");
  return aHex(llave.slice(1));
}

/** Las dueñas como las recibe la fábrica, con el cero de la primera cuenta. */
function losDuenos(duenos: readonly string[]): Uint8Array {
  if (!duenos.length || !duenos.every((d) => DUENO.test(d))) throw new Error("forma");
  return juntar(palabra(64), palabra(0), lista(duenos.map((d) => bytes(deHex(d)))));
}

/** La cuenta de esas huellas, en minúsculas. */
export function cuentaDe(duenos: readonly string[]): string {
  return aHex(resumen(juntar(Uint8Array.of(0xff), deHex(FABRICA), resumen(losDuenos(duenos)), deHex(INICIO))).slice(12));
}

/** La llamada a la fábrica que abre esa cuenta. Con la cuenta ya abierta no cambia nada. */
export const llamadaDeAbrir = (duenos: readonly string[]): Uint8Array => juntar(deHex(LLAMADAS.abrir), losDuenos(duenos));

/** Una dirección con las mayúsculas que le tocan, que son su control (EIP-55). */
export function conMayusculas(cuenta: string): string {
  const minuscula = cuenta.slice(2).toLowerCase();
  const control = resumen(minuscula);
  return `0x${[...minuscula].map((c, i) => ((((control[i >> 1] as number) >> (i % 2 ? 0 : 4)) & 15) >= 8 ? c.toUpperCase() : c)).join("")}`;
}

/**
 * Si una dirección está bien escrita: sus mayúsculas dicen si cambió alguna letra. Toda en minúsculas no trae ese control, y no se acepta: con
 * una letra mal, lo que se manda se pierde para siempre.
 */
export const direccionBienEscrita = (x: unknown): x is string => typeof x === "string" && CUENTA.test(x) && conMayusculas(x) === x;

/** La misma cuenta, con o sin mayúsculas. */
export const mismaCuenta = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
