/**
 * Qué renglón de la lista es el de quien se sumó con su celular. Quien atiende pudo corregirlo a mano (una tilde, una mayúscula, el
 * apellido que faltaba): buscándolo tal cual, esa persona quedaba como si no estuviera, y su celular se lo decía mientras jugaba.
 */

/** El nombre sin tildes, mayúsculas, espacios ni signos. */
const llano = (s: string): string => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLocaleLowerCase("es");

/** El que está igual, o el único que solo cambia en una tilde, una mayúscula o un signo. */
function elMismo(nombre: string, renglones: readonly string[], deOtros: ReadonlySet<string>): number {
  const igual = renglones.findIndex((r) => r.trim() === nombre);
  if (igual >= 0) return igual;
  const suyo = llano(nombre), van = renglones.flatMap((r, i) => (suyo && llano(r) === suyo && !deOtros.has(r.trim()) ? [i] : []));
  return van.length === 1 ? (van[0] ?? -1) : -1;
}

/**
 * Dónde está su renglón, o -1. `deOtros` son los nombres que mandaron los demás: el renglón de otra persona nunca es el suyo.
 *
 * El que quedó con el apellido que faltaba o con una letra corregida también es suyo, si es el único así y no se parece al de nadie más
 * que haya quedado sin renglón. Con dos posibles no se elige.
 */
export function renglonDe(nombre: string, renglones: readonly string[], deOtros: ReadonlySet<string>): number {
  const seguro = elMismo(nombre, renglones, deOtros);
  if (seguro >= 0) return seguro;
  const van = renglones.flatMap((r, i) => (!deOtros.has(r.trim()) && corregido(nombre, r) ? [i] : [])), suyo = van[0] ?? -1;
  if (van.length !== 1) return -1;
  const deQuien = [...deOtros].some((otro) => otro !== nombre && puedeSerSuyo(otro, renglones[suyo] ?? "") && elMismo(otro, renglones, deOtros) < 0);
  return deQuien ? -1 : suyo;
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

const palabras = (s: string): string[] => s.split(/\s+/u).map(llano).filter((p) => p.length > 2);

/** Si ese renglón es su nombre corregido: el mismo con una palabra más o menos (el apellido que faltaba), o con una letra cambiada, de más, de menos o de lugar. */
function corregido(nombre: string, renglon: string): boolean {
  const a = palabras(nombre), b = palabras(renglon), x = llano(nombre), y = llano(renglon);
  const [pocas, muchas] = a.length < b.length ? [a, b] : [b, a];
  if (pocas.length > 0 && pocas[0] === muchas[0] && pocas.every((p) => muchas.includes(p))) return true;
  const deLugar = x.length === y.length && [...x].sort().join("") === [...y].sort().join("");
  return Math.max(x.length, y.length) > 3 && distancia(x, y) <= (deLugar ? 2 : 1);
}

/** Si ese renglón puede ser su nombre corregido: comparten una palabra, o cambian una o dos letras. No alcanza para decir que es suyo. */
export function puedeSerSuyo(nombre: string, renglon: string): boolean {
  const suyas = palabras(nombre), a = llano(nombre), b = llano(renglon);
  return palabras(renglon).some((p) => suyas.includes(p)) || (Math.max(a.length, b.length) > 3 && distancia(a, b) <= 2);
}
