import { roundTime } from "../protocol/quicknet-hora";
import { temporadaForzada } from "./temporada-vista";

// Ventanas inclusivas en formato MMDD. La primera coincidencia tiene prioridad.
const temporadas = [
  { nombre: "navidad", desde: 1201, hasta: 1231 },
] as const;

/** Solo para escenas automáticas. Una repetición mantiene el día boliviano de la ronda. */
export function temporadaDe(ronda?: number, busqueda?: string) {
  const vista = temporadaForzada(busqueda);
  if (vista !== undefined) return vista === "ninguna" ? null : vista;
  if (ronda === undefined || !Number.isSafeInteger(ronda) || ronda < 1) return null;

  // Bolivia (UTC−4), independientemente del reloj y huso de quien mira.
  const fecha = new Date((roundTime(ronda) - 4 * 3600) * 1000);
  const dia = (fecha.getUTCMonth() + 1) * 100 + fecha.getUTCDate();
  return temporadas.find(({ desde, hasta }) =>
    desde <= hasta ? dia >= desde && dia <= hasta : dia >= desde || dia <= hasta
  )?.nombre ?? null;
}
