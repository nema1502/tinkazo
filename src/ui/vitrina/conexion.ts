/**
 * Lo que el navegador dice de la conexión, para la vitrina. El show no lo mira: baja su 3D antes, con la página quieta, en
 * cualquier conexión (`games/engine.ts`). La vitrina es un gusto y no le gasta los datos a nadie (`cuando.ts`).
 */
export function lineaDelAparato(): { ahorroDeDatos: boolean; conexion: string | null } {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
  let pide = false;
  try {
    pide = matchMedia("(prefers-reduced-data: reduce)").matches;
  } catch {
    pide = false;
  }
  return { ahorroDeDatos: pide || nav.connection?.saveData === true, conexion: nav.connection?.effectiveType ?? null };
}
