/**
 * El arranque de otro sorteo, visto desde el video (#748): lo que se estaba armando se deja y la burbuja se va, porque en ese momento
 * no queda nada encima y la placa de video es del juego.
 *
 * Se va en el mismo toque de Sellar, antes de la llave y de la red, y no cuando el sello ya terminó. Sortear avisa solo, y la escena
 * nueva cuenta sus momentos. Siguiente premio y Ver de nuevo no pasan por ninguno de los
 * dos en la página de siempre: por eso cada juego que arranca lo dice acá, sea cual sea la pantalla (`playGame`, en `draw.ts`). Un
 * sorteo sellado que se retoma desde Mis sorteos también (`resumeFrozen`, en `freeze.ts`).
 */

import { alCambiarElToqueDeSellar, seTocoSellar } from "../logo-a-tiempo";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "../toque-que-espera";

const EMPIEZA = "tinkazo:juego-empieza";
const SIEMPRE = [EMPIEZA, "tinkazo:en-marcha", "tinkazo:sellado"] as const;
/** Los momentos de la escena en que ya hay otro sorteo andando. */
const MOMENTOS: readonly string[] = ["entra", "corre", "sigue"];

/** Un juego va a empezar, en la pantalla que sea, o vuelve la espera de uno ya sellado. */
export const avisarQueEmpiezaElJuego = (): void => void document.dispatchEvent(new Event(EMPIEZA));

/** Llama a `fn` cada vez que arranca otro sorteo. Devuelve con qué dejar de oír. */
export function alArrancarOtroSorteo(fn: () => void): () => void {
  const alShow = (e: Event): void => {
    if (MOMENTOS.includes((e as CustomEvent<{ momento: string }>).detail.momento)) fn();
  };
  // El toque de Sellar, también si todavía espera lo de la llave para seguir solo.
  const alTocarSellar = (): void => {
    if (seTocoSellar() || hayToqueQueEspera()) fn();
  };
  const dejar = [alCambiarElToqueDeSellar(alTocarSellar), alCambiarLaEsperaDelToque(alTocarSellar)];
  for (const aviso of SIEMPRE) document.addEventListener(aviso, fn);
  document.addEventListener("tinkazo:show", alShow);
  return () => {
    for (const x of dejar) x();
    for (const aviso of SIEMPRE) document.removeEventListener(aviso, fn);
    document.removeEventListener("tinkazo:show", alShow);
  };
}
