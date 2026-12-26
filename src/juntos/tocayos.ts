import { normalizar } from "../buscar";

/**
 * El nombre sin el número con que Tinkazo separa a dos personas que se llaman igual: "Ana Quispe (2)" es Ana Quispe. Un número suelto es
 * parte del nombre: "Boleto 7" y "Mesa 4" no son la misma persona que "Boleto 8" y "Mesa 5".
 */
export function sinNumero(nombre: string): string {
  const partes = normalizar(nombre).split(" ");
  if (partes.length > 1 && /^\([0-9]{1,3}\)$/.test(partes[partes.length - 1] ?? "")) partes.pop();
  return partes.join(" ");
}

/** Cuántos de la lista se llaman igual que `nombre`, contándolo: sin mirar tildes, mayúsculas ni el número que los separa. */
export function tocayos(nombres: readonly string[], nombre: string): number {
  const yo = sinNumero(nombre);
  return new Set(nombres.filter((n) => sinNumero(n) === yo)).size;
}
