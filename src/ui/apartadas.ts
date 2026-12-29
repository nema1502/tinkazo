import { etiquetasSonDePersonas, nombreDeLaLinea, type PalabraDeEtiquetas } from "../equipos/etiquetas";
import { canonicalList } from "../protocol/canonical";

/** Dónde esperan las listas apartadas (`lista-apartada.ts`): en la pestaña. Aparte, sin la página: lo mira también `lista-un-dia.ts`. */
const CLAVE = "tinkazo.lista-apartada";

export interface Apartada {
  texto: string;
  /** El nombre de cada línea que lo tenía, y de qué son. */
  nombres: [string, string][];
  de: PalabraDeEtiquetas;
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
