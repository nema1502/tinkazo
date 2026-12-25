/**
 * Qué renglón de la lista es el de quien se sumó con su celular. Quien atiende pudo corregirlo a mano (una tilde, una mayúscula, el
 * apellido que faltaba): buscándolo tal cual, esa persona quedaba como si no estuviera, y su celular se lo decía mientras jugaba.
 */

/** El nombre sin tildes, mayúsculas, espacios ni signos. */
const llano = (s: string): string => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLocaleLowerCase("es");

/** Dónde está su renglón, o -1. `deOtros` son los nombres que mandaron los demás: el renglón de otra persona nunca es el suyo. */
export function renglonDe(nombre: string, renglones: readonly string[], deOtros: ReadonlySet<string>): number {
  const igual = renglones.findIndex((r) => r.trim() === nombre);
  if (igual >= 0) return igual;
  const suyo = llano(nombre), van = renglones.flatMap((r, i) => (suyo && llano(r) === suyo && !deOtros.has(r.trim()) ? [i] : []));
  return van.length === 1 ? (van[0] ?? -1) : -1;
}

/** Cuántas letras hay que cambiar para pasar de uno a otro. */
function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva.push(Math.min((fila[j] ?? 0) + 1, (nueva[j - 1] ?? 0) + 1, (fila[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    fila = nueva;
  }
  return fila[b.length] ?? 0;
}

/** Si ese renglón puede ser su nombre corregido: comparten una palabra, o cambian una o dos letras. No alcanza para decir que es suyo. */
export function puedeSerSuyo(nombre: string, renglon: string): boolean {
  const palabras = (s: string): string[] => s.split(/\s+/u).map(llano).filter((p) => p.length > 2);
  const suyas = palabras(nombre), a = llano(nombre), b = llano(renglon);
  return palabras(renglon).some((p) => suyas.includes(p)) || (Math.max(a.length, b.length) > 3 && distancia(a, b) <= 2);
}
