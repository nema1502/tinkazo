/**
 * Lo que se enchufa con la fila de los juegos, que vive en su propio paquete (#849). `main.ts` une las dos partes y ninguna importa a la
 * otra. Mientras nadie diga cómo se abre un juego, ningún botón lo promete.
 */
let abre: ((id: string) => void) | null = null, ahora = (): boolean => true;

/** Cómo se abre uno de los juegos que se ganan, por su nombre corto (`juegos.ts`). `sePuede`: si con lo que hay a la vista lleva a algún lado. */
export function ponerComoSeAbre(f: ((id: string) => void) | null, sePuede = (): boolean => true): void {
  abre = f;
  ahora = sePuede;
}
export const hayComoAbrirlo = (): boolean => abre !== null;
/** Null también si ahora no llevaría a ningún lado: ahí el juego se nombra, y ningún botón lo ofrece. */
export const alAbrirElJuego = (): ((id: string) => void) | null => (ahora() ? abre : null);
