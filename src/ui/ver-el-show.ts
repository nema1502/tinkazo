import { app } from "../state";
import { newDraw, quedanSinMostrar } from "./draw";
import { lugaresPorSortear } from "./quien-no-esta";
import { sorteoEnMarcha } from "./sorteo-en-marcha";

/**
 * Ver el show, en Mis sorteos (#955): el sorteo vuelve a la pantalla (`resumeFrozen`) y arranca en el mismo toque. Un resultado que ya se
 * vio entero le deja el lugar, y sigue en Mis sorteos. Devuelve si quedó libre: con premios por salir, o por sortear de nuevo, primero se
 * terminan esos.
 */
export function dejarLugar(): boolean {
  if (app.drawn && !quedanSinMostrar() && !lugaresPorSortear().length) newDraw("otraLista");
  return !app.drawn;
}

/** Lo que se espera a que llegue el número público. Si tarda más, la tecla de la página lo ofrece y no arranca nada sin que se lo pidan. */
export const TOPE_MS = 15_000;

/** Aprieta la tecla de sortear apenas se enciende. */
export function arrancarElShow(): void {
  const { frozen } = app, boton = document.getElementById("btn-draw") as HTMLButtonElement | null, hasta = Date.now() + TOPE_MS;
  const mirar = (): void => {
    if (!boton || !frozen || app.frozen !== frozen || app.drawn || sorteoEnMarcha()) return;
    if (!boton.disabled) boton.click();
    else if (Date.now() < hasta) setTimeout(mirar, 100);
  };
  mirar();
}
