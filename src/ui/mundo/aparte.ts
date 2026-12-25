import { cargaOpcional } from "../../carga-opcional";
import { app } from "../../state";
import { sorteoEnMarcha } from "../sorteo-en-marcha";

/** Lo que no hace falta para abrir la herramienta baja aparte (`./como.ts`), con su propio tope de peso (#773). */
export const bajarComo = (): Promise<typeof import("./como")> => import("./como");

/** La ventana del logo es solo de quien ya puso su marca: baja sola, con su toque. */
export const bajarLaMarca = (): Promise<typeof import("./como-marca")> => import("./como-marca");

let pedido = false;

/** Baja en un rato libre, antes de que alguien lo toque. Con un sorteo en marcha no se pide nada. */
export function adelantarComo(): void {
  if (pedido) return;
  pedido = true;
  const ya = (): void => {
    if (app.frozen || sorteoEnMarcha()) pedido = false;
    else void cargaOpcional(bajarComo());
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(ya, { timeout: 3000 });
  else setTimeout(ya, 1500);
}
