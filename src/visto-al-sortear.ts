import { claveDelShow } from "./shows-vistos";
import type { Entry } from "./ui/history";
import { faltanLugaresDe } from "./ui/lugares-por-ver";

/**
 * Quien organiza ya vio el show en su pantalla, y a esa persona no se le esconde nada (docs/ux.md, Un enlace para todo el evento). Lo dice Mis
 * sorteos de este aparato, también de los que se hicieron antes de que se anotaran los shows (`shows-vistos.ts`).
 *
 * El enlace del comprobante se anota recién con el resultado a la vista: una fila sin él no alcanza. Si la sala va mostrando los premios de
 * a uno, cuenta cuando vio el último, y `vistos` lo dice también después de recargar a la mitad. Los de antes no lo traen: se vieron enteros. Solo se lee: acá no se cambia ni se manda nada.
 */
const seVioEntero = (e: Entry): boolean => !!e.proof && !e.noCoincide && (e.vistos ?? e.numWinners) >= e.numWinners && !faltanLugaresDe(e);

function leer(red: string): string[] {
  try {
    const filas: unknown = JSON.parse(localStorage.getItem(`tinkazo.history.${red}`) ?? "[]");
    return Array.isArray(filas) ? (filas as (Entry | null)[]).flatMap((e) => (e && seVioEntero(e) ? [claveDelShow({ ronda: e.round, huella: e.listHash, k: e.numWinners })] : [])) : [];
  } catch {
    return [];
  }
}

/** Mis sorteos se lee una vez: la página pregunta muchas veces, y las listas de una noche entera pesan. */
let suyos: ReadonlySet<string> | null = null;
export const loVioAlSortear = (clave: string): boolean => (suyos ??= new Set([...leer("testnet"), ...leer("mainnet")])).has(clave);
