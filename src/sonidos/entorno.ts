/**
 * Lo que el navegador dice de sí mismo y que decide si se baja música de archivo: en qué sitio está y si pide ahorrar
 * datos. Lo lee `pistas-enganche.ts`: con ahorro de datos no se baja ninguna pista y suena la música de siempre.
 *
 * Se pasa a mano en las pruebas, así ninguna depende del navegador de la máquina que las corre.
 */

/** Lo que cambia entre un navegador y otro. */
export interface Entorno {
  hostname: string;
  ahorraDatos: boolean;
}

/** Lee el navegador. Sin `location` (pruebas, otro motor) devuelve un host vacío y sin ahorro de datos. */
export function leerEntorno(): Entorno {
  let hostname = "";
  let ahorraDatos = false;
  try {
    hostname = location.hostname;
  } catch {
    /* sin dirección */
  }
  try {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    ahorraDatos = nav.connection?.saveData === true || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-data: reduce)").matches);
  } catch {
    /* sin datos de conexión: se asume que no hay ahorro */
  }
  return { hostname, ahorraDatos };
}
