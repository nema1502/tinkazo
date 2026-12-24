/**
 * La única puerta de la página al botón del video (#748). Pesa unas líneas: lo demás baja con `import()`, y solo si el armado trae el
 * video y la bandera no está apagada (`videoDescarga` en `flags.ts`). Con la variable en `0`, el armado borra el `import()` y no viaja nada.
 */

import { videoDescarga } from "../../flags";
import type { SorteosDe } from "./ver";

export type ModuloDelVideo = typeof import("./modulo");

const EN_EL_ARMADO = import.meta.env.VITE_VIDEO_DESCARGA !== "0";

/** Si la página ofrece el video. No dice si el aparato puede armarlo: eso lo contesta `sePuede`, en el módulo. */
export const hayVideo = (): boolean => EN_EL_ARMADO && videoDescarga();

/** Baja el botón y su pantalla, o `null` si el video no va. El video en sí baja después, cuando alguien lo pide. */
export function bajarElVideo(): Promise<ModuloDelVideo> | null {
  if (EN_EL_ARMADO && videoDescarga()) return import("./modulo");
  return null;
}

let ver: typeof import("./ver") | null = null, vigia: IntersectionObserver | null = null;

/**
 * Ver el video al lado de cada botón de compartir de `caja`, donde el aparato puede. Lo suyo baja recién con la caja a la vista: abrir la
 * página no pesa más. Una vez bajado sale en el mismo paso, y volver a pintar la lista no corre los botones.
 */
export function ponerVerElVideo(caja: Element, selector: string, sorteosDe: SorteosDe): void {
  if (!EN_EL_ARMADO || !videoDescarga()) return;
  if (ver) return ver.ponerAlLado(caja, selector, sorteosDe);
  vigia?.disconnect();
  if (typeof IntersectionObserver === "undefined") return;
  vigia = new IntersectionObserver((van) => {
    if (!van.some((v) => v.isIntersecting)) return;
    vigia?.disconnect();
    void import("./ver").then(async (m) => {
      if (!(await m.sePuede())) return;
      ver = m;
      m.ponerAlLado(caja, selector, sorteosDe);
    }).catch(() => undefined);
  });
  vigia.observe(caja);
}
