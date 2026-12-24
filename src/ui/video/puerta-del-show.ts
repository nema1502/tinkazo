/**
 * Ver el video en la escena de quien ganó (#748), solo para la herramienta. Va aparte de `puerta.ts`, que también usan las páginas que abre
 * cualquiera: por acá se llega al sorteo entero.
 */

import { conTodosSusEstilos } from "../../carga-con-salida";
import { videoDescarga } from "../../flags";

const EN_EL_ARMADO = import.meta.env.VITE_VIDEO_DESCARGA !== "0";

/** Cuándo se prueba de nuevo: con el título del juego y al volver a la página. Con el resultado a la vista llegaría tarde para él. */
const OTRA_VEZ = ["entra", "fuera"];

/** Lo baja detrás de la pantalla del show. Si no bajó, se prueba de nuevo: sin esto, una señal floja al empezar lo sacaba de toda la noche. */
export function prepararElDelShow(): void {
  if (!EN_EL_ARMADO || !videoDescarga()) return;
  void conTodosSusEstilos(import("./en-el-show")).then((m) => m.ofrecerEnElShow()).catch(() => {
    const otraVez = (e: Event): void => {
      if (!OTRA_VEZ.includes((e as CustomEvent<{ momento: string }>).detail.momento)) return;
      document.removeEventListener("tinkazo:show", otraVez);
      prepararElDelShow();
    };
    document.addEventListener("tinkazo:show", otraVez);
  });
}
