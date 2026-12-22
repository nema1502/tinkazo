import type { Game } from "../state";

/**
 * Si este aparato puede volver a jugar el juego para el video. El show va en 3D en todo aparato con WebGL, y donde no alcanza abre en la
 * calidad mínima (`games/tres/calidad.ts`): con menos puntos y saltando cuadros, que en vivo se ve bien. El video pide todos los
 * cuadros, nítidos, y se guarda para siempre: ahí va el micro. Lo que se baja acá el show ya lo bajó.
 */
export async function elAparatoPuede(juego: Game): Promise<boolean> {
  const [{ usa3D }, { entornoDelEquipo3D, nivelInicial3D }] = await Promise.all([import("../games/engine"), import("../games/tres/calidad")]);
  return usa3D(juego) && nivelInicial3D(entornoDelEquipo3D()).nivel !== "minima";
}
