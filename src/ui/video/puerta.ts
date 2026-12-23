/**
 * La única puerta de la página al botón del video (#748). Pesa unas líneas: lo demás baja con `import()`, y solo si el armado trae el
 * video y la bandera está prendida (`videoDescarga` en `flags.ts`). Sin la variable, el armado borra el `import()` y no viaja nada.
 */

import { videoDescarga } from "../../flags";

export type ModuloDelVideo = typeof import("./modulo");

const EN_EL_ARMADO = import.meta.env.VITE_VIDEO_DESCARGA === "1" || import.meta.env.VITE_VIDEO_DESCARGA === "enlace";

/** Si la página ofrece el video. No dice si el aparato puede armarlo: eso lo contesta `sePuede`, en el módulo. */
export const hayVideo = (): boolean => EN_EL_ARMADO && videoDescarga();

/** Baja el botón y su pantalla, o `null` si el video no va. El video en sí baja después, cuando alguien lo pide. */
export function bajarElVideo(): Promise<ModuloDelVideo> | null {
  if (EN_EL_ARMADO && videoDescarga()) return import("./modulo");
  return null;
}
