/**
 * El prendedor tejido, para pedirlo encima de un retrato (#849). Baja aparte y recién acá, y en un aparato sin 3D no se pide. Null si no llegó: ahí
 * queda la imagen, y nadie recibe un retrato sin él creyendo que lo tiene. Con `alReves`, para una imagen que se muestra dada vuelta.
 */
import type { Encima } from "../games/tres/gente/estudio";
import { hayRetratos } from "../personajes/retrato";

export const elPrendedor = async (alReves = false): Promise<Encima | null> =>
  hayRetratos() ? import("../games/tres/gente/prendedor-pieza").then((m) => m.prendedor(alReves)).catch(() => null) : null;
