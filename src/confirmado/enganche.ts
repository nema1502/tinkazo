/**
 * Lo que se enchufa con la fila de los juegos, que vive en su propio paquete (#849). `main.ts` une las dos partes y ninguna importa a la
 * otra. Mientras nadie diga cómo se abre un juego, ningún botón lo promete.
 */
let abre: ((id: string) => void) | null = null;

/** Cómo se abre uno de los juegos que se ganan, por su nombre corto (`juegos.ts`). */
export function ponerComoSeAbre(f: ((id: string) => void) | null): void {
  abre = f;
}
export const alAbrirElJuego = (): ((id: string) => void) | null => abre;
