/**
 * El botón Comprobar yo: baja la ventana recién con el toque y la abre. Es lo único de esto que está en la página antes de
 * tocar, así que va corto. Lo usan la campaña y el evento que se sigue en vivo desde el celular.
 */

import "../metodos-que-faltan";
import type { ParaComprobar } from "./comprobar-panel";

type Panel = Pick<typeof import("./comprobar-panel"), "abrirPanel">;
/** Lo que se espera a que baje la ventana, que son pocos kilobytes. */
export const BAJAR_MS = 15_000;

let cerrar: (() => void) | null = null;
let turno = 0;

/** Cierra la ventana si está abierta, y la que estuviera bajando ya no se abre: empieza un sorteo o la persona se fue. */
export function cerrarLaComprobacion(): void {
  turno += 1;
  cerrar?.();
  cerrar = null;
}

/** Abre la ventana. Contesta false si no se pudo bajar: quien llama lo dice y deja probar de nuevo. */
export async function abrirLaComprobacion(
  boton: HTMLElement,
  para: ParaComprobar,
  bajar: () => Promise<Panel> = () => import("./comprobar-panel"),
): Promise<boolean> {
  // El segundo toque de un doble toque.
  if (boton.getAttribute("aria-busy") === "true") return true;
  cerrarLaComprobacion();
  const este = turno;
  boton.setAttribute("aria-busy", "true");
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const panel = await Promise.race([
    bajar().catch(() => null),
    new Promise<null>((listo) => {
      reloj = setTimeout(() => listo(null), BAJAR_MS);
    }),
  ]);
  clearTimeout(reloj);
  boton.removeAttribute("aria-busy");
  if (este !== turno) return true;
  if (!panel) return false;
  cerrar = panel.abrirPanel(para, boton);
  return true;
}
