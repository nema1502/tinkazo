/**
 * La lista cerrada del sorteo de ahora, como la lee la sala. La dice quien sortea y la usa quien dibuja personas (`quien-es-quien.ts`).
 * Va aparte y sin nada más para que la página no baje los dibujos solo por decirla.
 */
let cual: () => readonly string[] | null = () => null;

/** Quien sortea dice cuál es. Sin sorteo, `null`. */
export function contarLaListaCerrada(la: () => readonly string[] | null): void {
  cual = la;
}

export const laListaCerrada = (): readonly string[] | null => cual();

/** Las listas de los sorteos de un evento, en el orden de sus tarjetas. */
let suyas: readonly (readonly string[])[] = [];
export function contarLasListasDelEvento(listas: readonly (readonly string[])[]): void {
  suyas = listas;
}
export const listaDelSorteo = (lugar: number): readonly string[] | null => suyas[lugar] ?? null;
