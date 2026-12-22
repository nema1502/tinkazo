/**
 * Los ganadores que la mesa por momentos (#626) recortó porque la lista se achicó: cuántos eran (`pedidos`) y cuántos quedaron
 * (`puestos`). Si la lista vuelve a tener gente y nadie tocó los premios, vuelven solos (`premios-filas.ts`).
 *
 * Vive en su propio archivo porque también va en el borrador de la pestaña (`../participants.ts`): recargar, o pasar de Oficial a
 * Prueba, con la lista achicada no pierde los premios que estaban esperando. No decide nada: lo que se sella es lo que se ve.
 */
export interface Recorte {
  pedidos: number;
  puestos: number;
}

let recorte: Recorte | null = null;

export const loRecortado = (): Recorte | null => recorte;

export function anotarRecorte(r: Recorte | null): void {
  recorte = r;
}

/** Cuántos ganaban antes del recorte, para el borrador: solo si los que ganan ahora son los que dejó ese recorte. */
export const ganabanAntes = (ganan: number): number | null => (recorte !== null && recorte.puestos === ganan && recorte.pedidos > ganan ? recorte.pedidos : null);
