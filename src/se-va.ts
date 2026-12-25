/**
 * La página ya pidió irse a otra: lo que queda por acomodar en el historial espera (`ui/lo-de-encima.ts`). Volver un paso con la navegación
 * todavía en camino la cancela, y la persona se queda donde estaba.
 *
 * Lo llama quien cierra una ventana y navega en el mismo toque. En la compu y en Android el navegador lo avisa solo (`beforeunload`), pero
 * en el iPhone no.
 */
export const SE_VA = "tinkazo:se-va";
export const seVaDeLaPagina = (): void => void document.dispatchEvent(new Event(SE_VA));
