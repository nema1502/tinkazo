import { acortar, motivoDe, proponer } from "../nombre/reglas";

/**
 * La dirección de un nombre escrito. Uno muy corto, o que empieza con un número, lleva la palabra adelante. De uno sin letras que se puedan
 * escribir en una dirección, como solo dibujos, es la palabra con un número.
 */
export function direccionPara(nombre: string): string {
  const dir = proponer(nombre);
  if (!dir) return nombre.trim() && direccionPuesta(nombre.trim());
  return ["corta", "letra"].includes(motivoDe(dir) ?? "") ? proponer(`evento ${dir}`) : dir;
}
/** Con un número al final. El nombre que viene puesto es el mismo para todos los que organizan ese día: así cada uno tiene la suya, y no se adivina. */
export function conNumero(nombre: string): string {
  // Una sola palabra larga no se acorta entre palabras: se corta, o con el número pasa del largo que abre.
  const base = acortar(proponer(nombre) || "evento", 25).slice(0, 25);
  let dir = "";
  // Del 2 al 9: el cero y el uno se leen como letras.
  for (let n = 0; n < 5 && (!dir || motivoDe(dir) !== null); n++) dir = `${base}-${Array.from(crypto.getRandomValues(new Uint8Array(4)), (x) => 2 + (x % 8)).join("")}`;
  return dir;
}
const puestas = new Map<string, string>();
/** La dirección del nombre que viene puesto: la misma que se muestra antes de aceptarlo. */
export function direccionPuesta(nombre: string): string {
  const dir = puestas.get(nombre) ?? conNumero(nombre);
  puestas.set(nombre, dir);
  return dir;
}
