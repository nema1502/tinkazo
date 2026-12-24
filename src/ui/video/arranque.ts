/**
 * El arranque de otro sorteo, visto desde el video (#748): lo que se estaba armando se deja y la burbuja se va, porque en ese momento
 * no queda nada encima y la placa de video es del juego.
 *
 * Se va en el mismo toque de Sellar, antes de la llave y de la red, y no cuando el sello ya terminó. Sortear avisa solo, y la escena
 * nueva cuenta sus momentos. Siguiente premio y Ver de nuevo no pasan por ninguno de los
 * dos en la página de siempre: por eso cada juego que arranca lo dice acá, sea cual sea la pantalla (`playGame`, en `draw.ts`). Un
 * sorteo sellado que se retoma desde Mis sorteos también (`resumeFrozen`, en `freeze.ts`).
 *
 * Quien lo oye es `oir-el-arranque.ts`.
 */

import { alCambiarElToqueDeSellar, seTocoSellar } from "../logo-a-tiempo";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "../toque-que-espera";
import { EMPIEZA } from "./oir-el-arranque";

/** Un juego va a empezar, en la pantalla que sea, o vuelve la espera de uno ya sellado. */
export const avisarQueEmpiezaElJuego = (): void => void document.dispatchEvent(new Event(EMPIEZA));

// El toque de Sellar, también si todavía espera lo de la llave para seguir solo.
if (import.meta.env.VITE_VIDEO_DESCARGA !== "0") {
  const alTocarSellar = (): void => {
    if (seTocoSellar() || hayToqueQueEspera()) avisarQueEmpiezaElJuego();
  };
  alCambiarElToqueDeSellar(alTocarSellar);
  alCambiarLaEsperaDelToque(alTocarSellar);
}
