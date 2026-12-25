import { etiquetasSonDePersonas, nombreDeLaLinea, ponerEtiquetas, type PalabraDeEtiquetas } from "../equipos/etiquetas";
import { sinGrabar } from "../ensayo-modo";
import { canonicalList } from "../protocol/canonical";
import { app } from "../state";
import { AVISO_SE_FUE } from "./noche-guardada";

/**
 * Las listas que se estaban armando cuando se retomó un sorteo empezado (#744). El retomado ocupa el cuadro: ellas esperan en la pestaña, y
 * cada vez que el cuadro queda libre se ofrece la última con Recuperar la lista anterior, hasta que se toca. Retomar otro sorteo suma la
 * suya sin pisar la que ya esperaba. No le quedan a quien entra después de salir de la cuenta.
 *
 * Una lista de equipos o de una campaña espera con sus nombres: el sorteo retomado pone los suyos en su lugar (`nombres-por-ver.ts`).
 */
const CLAVE = "tinkazo.lista-apartada";

export interface Apartada {
  texto: string;
  /** El nombre de cada línea que lo tenía, y de qué son. */
  nombres: [string, string][];
  de: PalabraDeEtiquetas;
}

/** La lista como está ahora, con los nombres que muestra. Se toma antes de que el sorteo que se retoma ponga los suyos. */
export const conSusNombres = (texto: string): Apartada => ({
  texto,
  nombres: canonicalList(texto).flatMap((l): [string, string][] => {
    const nombre = nombreDeLaLinea(l);
    return nombre === undefined ? [] : [[l, nombre]];
  }),
  de: etiquetasSonDePersonas() ? "personas" : "equipos",
});

function leer(): Apartada[] {
  try {
    const l = JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x: Partial<Apartada> | null): x is Apartada => typeof x?.texto === "string" && Array.isArray(x.nombres)) : [];
  } catch {
    return [];
  }
}
function escribir(l: readonly Apartada[]): void {
  try {
    if (l.length) sessionStorage.setItem(CLAVE, JSON.stringify(l));
    else sessionStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento no hay dónde dejarla */
  }
}

export const apartarLaLista = (a: Apartada): void => escribir([...leer().filter((x) => x.texto !== a.texto), a]);

/** Vuelve al cuadro: deja de esperar, y sus nombres también vuelven. Si ese texto no es de una apartada, no hace nada. */
export function sacarDeLasApartadas(texto: string): void {
  const l = leer(), esta = l.find((x) => x.texto === texto);
  if (!esta) return;
  escribir(l.filter((x) => x !== esta));
  ponerEtiquetas(new Map(esta.nombres), esta.de);
}

/** `ofrecer`: deja esa lista a un toque (`participants.ts`). El aviso de que se deja un sorteo sale antes de soltarlo: se espera a que la página termine. */
export function escucharLaApartada(cuadro: HTMLElement, ofrecer: (texto: string) => void): void {
  document.addEventListener("tinkazo:se-deja", () => queueMicrotask(() => {
    if (app.frozen || app.drawn || sinGrabar() || !cuadro.isConnected) return;
    const ultima = leer().pop();
    if (ultima) ofrecer(ultima.texto);
  }));
  document.addEventListener(AVISO_SE_FUE, () => escribir([]));
}
