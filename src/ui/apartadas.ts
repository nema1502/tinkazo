import { etiquetasSonDePersonas, nombreDeLaLinea, type PalabraDeEtiquetas } from "../equipos/etiquetas";
import { canonicalList } from "../protocol/canonical";

/** Dónde esperan las listas apartadas (`lista-apartada.ts`): en la pestaña. Aparte, sin la página: lo mira también `lista-un-dia.ts`. */
const CLAVE = "tinkazo.lista-apartada";
/** Lo que la pestaña guarda aparte del borrador de la lista: el juego de cada premio y cómo salen. */
const CON_ELLA = ["tinkazo.juego-por-premio", "tinkazo.como-salen"];

export interface Apartada {
  texto: string;
  /** El nombre de cada línea que lo tenía, y de qué son. */
  nombres: [string, string][];
  de: PalabraDeEtiquetas;
  /** Lo que se sella con ella: el borrador de la pestaña, con su premio, cuántos ganan, el modo y el juego, y lo que va aparte de él. */
  borrador?: string;
  con?: Record<string, string>;
}

export const loQueVaConElla = (): Record<string, string> =>
  Object.fromEntries(CON_ELLA.flatMap((k): [string, string][] => {
    const v = sessionStorage.getItem(k);
    return v === null ? [] : [[k, v]];
  }));
/** Vuelve a la pestaña. `pisa`: también en lugar de lo que ya se eligió en ella. */
export function reponerLoQueVaConElla(con: Record<string, string>, pisa = false): void {
  for (const k of CON_ELLA) {
    if (pisa) sessionStorage.removeItem(k);
    if (typeof con[k] === "string" && sessionStorage.getItem(k) === null) sessionStorage.setItem(k, con[k]);
  }
}

export function leer(): Apartada[] {
  try {
    const l = JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x: Partial<Apartada> | null): x is Apartada => typeof x?.texto === "string" && Array.isArray(x.nombres)) : [];
  } catch {
    return [];
  }
}
export function escribir(l: readonly Apartada[]): void {
  try {
    if (l.length) sessionStorage.setItem(CLAVE, JSON.stringify(l));
    else sessionStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento no hay dónde dejarla */
  }
}

export const hayApartadas = (): boolean => leer().length > 0;
export const estaApartada = (texto: string): boolean => leer().some((x) => x.texto === texto);

/** La lista como está ahora, con los nombres que muestra. Se toma antes de que el sorteo que se retoma ponga los suyos. */
export const conSusNombres = (texto: string): Apartada => ({
  texto,
  nombres: canonicalList(texto).flatMap((l): [string, string][] => {
    const nombre = nombreDeLaLinea(l);
    return nombre === undefined ? [] : [[l, nombre]];
  }),
  de: etiquetasSonDePersonas() ? "personas" : "equipos",
});
