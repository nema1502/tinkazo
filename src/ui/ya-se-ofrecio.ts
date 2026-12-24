/**
 * Si ya se ofreció lo que va al entrar o al abrir la herramienta: el cupón del enlace, renovar la sesión, preparar el aparato. Lo anota
 * el ingreso (`ingreso/entrada.ts`) y lo mira quien llegó a sumar eventos (`sumar-desde-un-enlace.ts`), que puede empezar a mirar
 * después de que terminó. Vive aparte porque ninguno de los dos viaja siempre con el otro.
 */
let ultimo: Promise<unknown> | null = null, termino = false;

/** Lo que se está ofreciendo. Si vuelve a empezar, cuenta lo último. */
export function mientrasSeOfrece(esto: Promise<unknown>): void {
  ultimo = esto;
  termino = false;
  const alTerminar = (): void => {
    if (ultimo === esto) termino = true;
  };
  esto.then(alTerminar, alTerminar);
}

export const yaSeOfrecio = (): boolean => termino;
