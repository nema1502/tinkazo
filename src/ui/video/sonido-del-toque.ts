/**
 * El sonido del video, abierto en el toque de quien lo pide (#748).
 *
 * Safari de la 16.4 a la 18 arma el video grabándolo en vivo, y prende el sonido solo adentro de un toque. Entre el toque y la grabación
 * pasan el enlace, el motor que baja y el QR: para entonces el permiso ya venció. Por eso se abre acá, en el mismo toque, y queda
 * esperando a que el video lo tome. En los demás navegadores no hace nada.
 */

import { abrirElSonido, cerrarElSonido } from "../../video/codificar";

let graba = false, abierto: AudioContext | null = null;

/** Si en este aparato el video se graba en vivo. Se sabe al preguntar con qué se arma (`modulo.ts`), antes del primer toque. */
export const seGrabaEnVivo = (si: boolean): void => void (graba = si);

/** Va adentro del toque, sin esperar nada antes. */
export function abrirEnElToque(): void {
  if (!graba) return;
  if (!abierto || abierto.state === "closed") abierto = abrirElSonido();
  void abierto?.resume().catch(() => undefined);
}

/** Se lo lleva el video que se empieza a armar, que lo cierra al terminar. */
export function tomarElSonido(): AudioContext | null {
  const suyo = abierto;
  abierto = null;
  return suyo;
}

/** Nadie lo tomó: se cierra. */
export const soltarElSonido = (): void => cerrarElSonido(tomarElSonido());
