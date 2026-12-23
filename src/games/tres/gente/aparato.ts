/**
 * ¿Van los retratos de los muñecos en este aparato (`src/personajes/retrato.ts`)? En todos los que juegan en 3D, también en los más
 * flojos: ahí se hacen de a menos y con menos detalle (`enLoMinimo`). No trae three.js.
 *
 * Con 3G también, porque el show baja lo mismo. Con menos que eso o con ahorro de datos se espera a que el juego en 3D baje, que hace falta
 * igual para el sorteo: desde ahí no queda nada que pese por bajar (`gente.ts` lo anota en la página). Nunca se guarda que no: se vuelve
 * a mirar cada vez.
 */
import { hasWebGL } from "../../webgl";
import { entornoDelEquipo3D, nivelInicial3D } from "../calidad";

let liviana = false, minimo: boolean | null = null;

/** ¿La conexión alcanza, sin que nadie haya pedido cuidarla? Un celular con datos dice 3G la mitad de las veces. */
function alcanza(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  let ahorra = c?.saveData === true;
  try {
    ahorra ||= matchMedia("(prefers-reduced-data: reduce)").matches;
  } catch {
    /* no lo dice */
  }
  return !ahorra && !/2g/.test(c?.effectiveType ?? "");
}

/** ¿Ya bajó el 3D, por un juego o por el sorteo que viene? */
const yaBajo = (): boolean => document.documentElement.dataset.tres !== undefined || document.getElementById("stadium")?.dataset.motor === "3d";

export function vanLosRetratos(): boolean {
  liviana ||= alcanza() || yaBajo();
  return liviana && hasWebGL();
}

/** Los juegos abrirían en la calidad mínima. */
export const enLoMinimo = (): boolean => (minimo ??= nivelInicial3D(entornoDelEquipo3D()).nivel === "minima");
