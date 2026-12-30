import { normalizar } from "../buscar";
import { t } from "../i18n";
import { nombreDePersona } from "../participaciones";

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

/** Cuántas personas de esa lista se llaman como quien ganó, si son varias. Una persona con varias participaciones es una sola. */
export const dudaDe = (lista: readonly string[], nombre: string): number => {
  const n = tocayos(lista.map(nombreDePersona), nombreDePersona(nombre));
  return n > 1 ? n : 0;
};
/** Lo que se le dice a quien ganó. Con alguna duda (`soy.ts`, `Recuerdo.duda`), a quién preguntarle. */
export const queHacer = (duda: number, frase: "vvTuyo" | "vvYaGanaste" | "jvSalisteB"): string => (duda > 1 ? t("vvDeCual").replace("{n}", String(duda)) : t(duda === 1 ? "vvYaSalio" : frase));
