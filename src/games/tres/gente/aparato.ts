/**
 * ¿Van los retratos de los muñecos en este aparato (`src/personajes/retrato.ts`)? Con WebGL, sin ahorro de datos, con una conexión que
 * no sea lenta, y donde los juegos no abrirían en la calidad mínima. Es más exigente que los juegos, que son en 3D siempre: sin el
 * retrato queda la figura en color, que ya está a la vista. No trae three.js.
 */
import { hasWebGL } from "../../webgl";
import { entornoDelEquipo3D, nivelInicial3D } from "../calidad";

let van: boolean | null = null;
export function vanLosRetratos(): boolean {
  if (van !== null) return van;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  let ahorra = c?.saveData === true;
  try {
    ahorra ||= matchMedia("(prefers-reduced-data: reduce)").matches;
  } catch {
    /* no lo dice */
  }
  return (van = !ahorra && (c?.effectiveType ?? "4g") === "4g" && hasWebGL() && nivelInicial3D(entornoDelEquipo3D()).nivel !== "minima");
}
