/**
 * ¿Van los retratos de los muñecos en este aparato (`src/personajes/retrato.ts`)? Con WebGL, sin ahorro de datos, con una conexión que
 * no sea lenta, y donde los juegos no abrirían en la calidad mínima. Es más exigente que los juegos, que son en 3D siempre: sin el
 * retrato queda la figura en color, que ya está a la vista. No trae three.js.
 *
 * Si en esta página ya corrió un juego en 3D, la conexión no cuenta más: todo lo que pesa ya bajó, y quien vio jugar a su muñeco lo
 * ve también en el final y en la foto.
 */
import { hasWebGL } from "../../webgl";
import { entornoDelEquipo3D, nivelInicial3D } from "../calidad";

let puede: boolean | null = null, liviana: boolean | null = null;

/** ¿La conexión alcanza, sin que nadie haya pedido cuidarla? */
function alcanza(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  let ahorra = c?.saveData === true;
  try {
    ahorra ||= matchMedia("(prefers-reduced-data: reduce)").matches;
  } catch {
    /* no lo dice */
  }
  return !ahorra && (c?.effectiveType ?? "4g") === "4g";
}

export function vanLosRetratos(): boolean {
  liviana ??= alcanza();
  if (!liviana && document.getElementById("stadium")?.dataset.motor === "3d") liviana = true;
  return liviana && (puede ??= hasWebGL() && nivelInicial3D(entornoDelEquipo3D()).nivel !== "minima");
}
