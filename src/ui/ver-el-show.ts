import { app } from "../state";
import { newDraw, quedanSinMostrar } from "./draw";
import type { Entry } from "./history";
import { quedaAlgoDeEste } from "./lo-que-sigue";
import { lugaresPorSortear } from "./quien-no-esta";
import { enPlenoSorteo } from "./show/en-pleno-sorteo";
import { sorteoEnMarcha } from "./sorteo-en-marcha";
import { vaAparte } from "./tapa-la-sala";

/**
 * Ver el show, en Mis sorteos (#955): el sorteo vuelve a la pantalla (`resumeFrozen`) y arranca en el mismo toque. Un resultado que ya se
 * vio entero le deja el lugar, y sigue en Mis sorteos. Devuelve si quedó libre: con premios por salir, por sortear de nuevo o por pagar, o
 * si guardarlo espera un toque, primero se termina eso. Un show que sigue aparte tampoco se pisa: su resultado ya está puesto y nadie lo vio, y la tecla ofrece Volver al show.
 */
export function dejarLugar(): boolean {
  if (vaAparte() || enPlenoSorteo(false)) return false;
  if (app.drawn && !quedanSinMostrar() && !lugaresPorSortear().length && !quedaAlgoDeEste()) newDraw("otraLista");
  return !app.drawn;
}

/** No se pudo porque el sorteo de la pantalla quedó a medias: se lo dice, que si no la persona ve otro sorteo que el que tocó. Con un show en marcha lo dice su tecla. */
export const porElDeLaPantalla = (): boolean => app.drawn !== null && !vaAparte() && !enPlenoSorteo(false);

/** Lo que se espera a que llegue el número público. Si tarda más, la tecla de la página lo ofrece y no arranca nada sin que se lo pidan. */
export const TOPE_MS = 15_000;

/** Con lo que la fila ya sabe del sorteo (`Frozen.deAntes`), aprieta la tecla de sortear apenas se enciende. */
export function arrancarElShow({ vistos = 0, ausentes, porGrabar, drawTx, winnerIdx }: Entry): void {
  if (app.frozen) app.frozen.deAntes = {
    vistos,
    ...(ausentes ? { ausentes } : {}),
    ...(drawTx || winnerIdx || porGrabar === false ? { grabado: { ...(drawTx ? { drawTx } : {}), ...(winnerIdx ? { winnerIdx } : {}) } } : {}),
  };
  const { frozen } = app, boton = document.getElementById("btn-draw") as HTMLButtonElement | null, hasta = Date.now() + TOPE_MS;
  const mirar = (): void => {
    if (!boton || !frozen || app.frozen !== frozen || app.drawn || sorteoEnMarcha()) return;
    if (!boton.disabled) boton.click();
    else if (Date.now() < hasta) setTimeout(mirar, 100);
  };
  mirar();
}
